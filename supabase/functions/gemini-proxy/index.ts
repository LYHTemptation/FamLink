// Supabase Edge Function: gemini-proxy
// 클라이언트 앱에 Gemini API 키를 노출하지 않고 서버 측 환경변수(GEMINI_API_KEY)로 안전하게 프록시 호출합니다.
// 배포 명령어:
//   npx supabase secrets set GEMINI_API_KEY="AIzaSy..."
//   npx supabase functions deploy gemini-proxy

// @ts-ignore: Deno runtime environment on Supabase Edge Functions
declare const Deno: any;

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const ALLOWED_MODELS = new Set([
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-image',
  'gemini-3.1-flash-image',
]);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const jsonResponse = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      return jsonResponse({ error: 'Server GEMINI_API_KEY secret is not configured.' }, 500);
    }

    // 1. 사용자 JWT 인증 검증 (비인증 anon 호출 및 무제한 API 남용 차단)
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const authHeader = req.headers.get('Authorization') || '';

    if (supabaseUrl && supabaseAnonKey) {
      if (!authHeader.startsWith('Bearer ')) {
        return jsonResponse({ error: 'Authentication required.' }, 401);
      }

      const authResp = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          Authorization: authHeader,
          apikey: supabaseAnonKey,
        },
      });
      if (!authResp.ok) {
        return jsonResponse({ error: 'Invalid or expired authentication token.' }, 401);
      }

      // 2. 원격 관리자 AI 생성 킬스위치(app_system_config.ai_generation_enabled) 서버 측 검증
      try {
        const cfgResp = await fetch(
          `${supabaseUrl}/rest/v1/app_system_config?id=eq.global&select=ai_generation_enabled`,
          {
            headers: {
              Authorization: authHeader,
              apikey: supabaseAnonKey,
            },
          }
        );
        if (cfgResp.ok) {
          const cfgRows = await cfgResp.json();
          if (Array.isArray(cfgRows) && cfgRows[0]?.ai_generation_enabled === false) {
            return jsonResponse(
              { error: 'AI generation is temporarily disabled by administrator.' },
              503
            );
          }
        }
      } catch (_) {
        // 설정 테이블 조회 실패 시 가용성 우선 진행
      }
    }

    const body = await req.json();
    const model = typeof body?.model === 'string' && body.model.trim() ? body.model.trim() : 'gemini-3.5-flash-lite';
    const payload = body?.payload;

    // 3. 모델 화이트리스트 검증 (임의 경로 주입 및 고가 모델 악용 차단)
    if (!ALLOWED_MODELS.has(model)) {
      return jsonResponse({ error: `Unsupported or disallowed Gemini model: ${model}` }, 400);
    }

    if (!payload || typeof payload !== 'object') {
      return jsonResponse({ error: 'Invalid Gemini payload.' }, 400);
    }

    const upstreamResp = await fetch(
      `${GEMINI_API_BASE}/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );

    // 4. 업스트림 비-JSON 응답(502/504 HTML 등) 안전 파싱
    const rawText = await upstreamResp.text();
    let parsedData: unknown;
    try {
      parsedData = JSON.parse(rawText);
    } catch (_) {
      return jsonResponse(
        {
          error: 'Upstream Gemini API returned non-JSON response.',
          upstreamStatus: upstreamResp.status,
          preview: rawText.slice(0, 300),
        },
        upstreamResp.ok ? 502 : upstreamResp.status
      );
    }

    return jsonResponse(parsedData, upstreamResp.status);
  } catch (err: any) {
    return jsonResponse({ error: err?.message || 'Internal proxy error' }, 500);
  }
});
