/**
 * FamLink Unified Gemini AI Service (TypeScript)
 *
 * 프로젝트 전역의 Gemini 텍스트/비전/이미지 생성 REST 호출을 단일 서비스 계층으로 캡슐화합니다.
 * - API 키 참조 일원화 (Zero Hardcoded Secrets)
 * - 최신 모델 고정 (gemini-3.5-flash-lite, gemini-2.5-flash-image, gemini-3.1-flash-image)
 * - 카멜케이스 REST 페이로드 준수 (inlineData, mimeType)
 */

import {
  AI_SYSTEM_PROMPTS,
  buildGeminiPayload,
  GeminiContentPart,
  GeminiGenerationConfig,
} from '../lib/aiSystemPrompts';
import { supabase, isSupabaseReady } from '../lib/supabase';
import {
  reportError,
  getErrorLoggerContext,
  getSystemConfig,
} from '../utils/errorHandler';
import { PetmongStylePreset } from '../types/domain';
import { detectArchetype, PetmongArchetype } from '../lib/petmongEvolution';

export const GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_TEXT_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
] as const;
export const GEMINI_IMAGE_MODELS = [
  'gemini-3.1-flash-image',
  'gemini-2.5-flash-image',
] as const;

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const dailyImageQuotaMap = new Map<string, number>();

function isValidUuidStr(val?: string | null): boolean {
  if (!val || typeof val !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
}

/**
 * AI 호출량 및 비용 감사 로그 적재 (public.ai_usage_logs)
 */
function logAiUsage(params: {
  featureType: string;
  model: string;
  status: 'success' | 'fallback' | 'error' | 'rate_limited';
  latencyMs?: number;
  errorMessage?: string | null;
  metadata?: Record<string, any>;
}): void {
  if (!isSupabaseReady) return;
  try {
    const ctx = getErrorLoggerContext();
    const familyId = isValidUuidStr(ctx.familyId) ? ctx.familyId : null;
    const userId = isValidUuidStr(ctx.userId) ? ctx.userId : null;
    Promise.resolve(
      supabase.from('ai_usage_logs').insert({
        family_id: familyId,
        user_id: userId,
        user_name: ctx.userName || null,
        feature_type: params.featureType,
        model: params.model,
        status: params.status,
        latency_ms: params.latencyMs || 0,
        error_message: params.errorMessage ? String(params.errorMessage).slice(0, 500) : null,
        metadata: params.metadata || {},
      })
    ).catch(() => {});
  } catch (_) {}
}

export function getGeminiApiKey(): string {
  if (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_GEMINI_API_KEY) {
    return process.env.EXPO_PUBLIC_GEMINI_API_KEY;
  }
  return '';
}

export function isGeminiConfigured(): boolean {
  if (!getSystemConfig().ai_generation_enabled) {
    return false;
  }
  // 로컬 API 키가 있거나 Supabase 서버(gemini-proxy Edge Function)가 연결된 경우 활성화
  return Boolean(getGeminiApiKey()) || Boolean(isSupabaseReady);
}

/**
 * 보안 일원화 호출기:
 * 1순위: Supabase Edge Function('gemini-proxy')을 통해 서버 측 비밀키(GEMINI_API_KEY Secret)로 안전하게 프록시 호출
 * 2순위: 로컬 오프라인/프록시 미연결 시 로컬 환경변수(EXPO_PUBLIC_GEMINI_API_KEY)가 있을 때만 Fallback 호출
 */
async function callGeminiModel(
  model: string,
  payload: Record<string, any>,
  featureType: string = 'general'
): Promise<any | null> {
  const startMs = Date.now();

  if (!getSystemConfig().ai_generation_enabled) {
    logAiUsage({
      featureType,
      model,
      status: 'rate_limited',
      latencyMs: 0,
      errorMessage: '관리자 원격 설정에 의해 AI 생성이 일시 비활성화됨',
    });
    return null;
  }

  // 1. Supabase Edge Function ('gemini-proxy') 최우선 호출 — 모바일 앱 바이너리에 API 키 비노출 보장
  if (isSupabaseReady) {
    try {
      const { data, error } = await supabase.functions.invoke('gemini-proxy', {
        body: { model, payload },
      });
      if (!error && data && !data.error) {
        logAiUsage({
          featureType,
          model,
          status: 'success',
          latencyMs: Date.now() - startMs,
          metadata: { channel: 'edge_proxy' },
        });
        return data;
      }

      let proxyStatus: number | undefined = (error as any)?.context?.status;
      let proxyErrMsg =
        (typeof data?.error === 'string'
          ? data.error
          : data?.error?.message) ||
        error?.message ||
        'Edge Function proxy returned an error';

      if (error && (error as any)?.context && typeof (error as any).context.text === 'function') {
        try {
          const errBodyText = await (error as any).context.text();
          if (errBodyText) {
            proxyErrMsg = `${proxyErrMsg} | ${errBodyText.slice(0, 300)}`;
          }
        } catch (_) {}
      }

      console.warn(`[geminiService] gemini-proxy failed (${model}, status=${proxyStatus ?? 'unknown'}):`, proxyErrMsg);
      logAiUsage({
        featureType,
        model,
        status: 'error',
        latencyMs: Date.now() - startMs,
        errorMessage: proxyErrMsg,
        metadata: { channel: 'edge_proxy', status: proxyStatus ?? null },
      });
    } catch (proxyErr: any) {
      const proxyErrMsg = proxyErr?.message || String(proxyErr);
      console.warn(`[geminiService] Edge Function proxy exception (${model}):`, proxyErrMsg);
      logAiUsage({
        featureType,
        model,
        status: 'error',
        latencyMs: Date.now() - startMs,
        errorMessage: proxyErrMsg,
        metadata: { channel: 'edge_proxy', exception: true },
      });
    }
  }

  // 2. 프록시 미작동 또는 로컬 단독 테스트 환경에서 로컬 키가 있는 경우에만 Fallback 호출
  const localApiKey = getGeminiApiKey();
  if (localApiKey) {
    try {
      const resp = await fetch(
        `${GEMINI_API_BASE}/${model}:generateContent?key=${localApiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const latencyMs = Date.now() - startMs;
      if (!resp.ok) {
        logAiUsage({
          featureType,
          model,
          status: 'error',
          latencyMs,
          errorMessage: `HTTP ${resp.status}`,
          metadata: { channel: 'direct_fetch', status: resp.status },
        });
        reportError(new Error(`Gemini HTTP ${resp.status} (${model})`), {
          severity: 'warn',
          source: 'gemini_api',
          metadata: { model, status: resp.status },
        });
      } else {
        const json = await resp.json();
        logAiUsage({
          featureType,
          model,
          status: 'success',
          latencyMs,
          metadata: { channel: 'direct_fetch' },
        });
        return json;
      }
    } catch (err: any) {
      console.warn('[geminiService] Direct fetch fallback error:', err);
      logAiUsage({
        featureType,
        model,
        status: 'error',
        latencyMs: Date.now() - startMs,
        errorMessage: err?.message || String(err),
        metadata: { channel: 'direct_fetch' },
      });
      reportError(err, {
        severity: 'warn',
        source: 'gemini_api',
        metadata: { model },
      });
    }
  }

  return null;
}

/**
 * 1. 범용 Gemini 텍스트 생성 (systemInstruction 지원)
 */
export async function generateGeminiText(
  userPrompt: string,
  options: {
    systemInstruction?: string;
    generationConfig?: GeminiGenerationConfig;
    model?: string;
  } = {}
): Promise<string | null> {
  if (!isGeminiConfigured()) return null;

  const candidateModels = options.model
    ? [options.model]
    : [...GEMINI_TEXT_FALLBACK_MODELS];
  const payload = buildGeminiPayload(
    options.systemInstruction,
    userPrompt,
    { generationConfig: options.generationConfig }
  );

  for (const model of candidateModels) {
    const data = await callGeminiModel(model, payload, 'text_generation');
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (text) return text;
  }

  return null;
}

/**
 * 2. Gemini 2.5 Flash 멀티모달 비전 분석 (이미지 -> 텍스트 특징 추출)
 */
export async function analyzeImageWithGeminiVision(
  base64Data: string,
  mimeType: string = 'image/jpeg',
  promptText: string
): Promise<string> {
  if (!isGeminiConfigured() || !base64Data) return '';

  const normalizedMime = mimeType === 'image/svg+xml' ? 'image/png' : mimeType;

  for (const model of GEMINI_TEXT_FALLBACK_MODELS) {
    try {
      const vData = await callGeminiModel(
        model,
        {
          contents: [
            {
              parts: [
                { text: promptText },
                { inlineData: { mimeType: normalizedMime, data: base64Data } },
              ],
            },
          ],
        },
        'vision_analysis'
      );
      if (vData?.candidates?.[0]?.content?.parts?.[0]?.text) {
        return vData.candidates[0].content.parts[0].text.trim();
      }
    } catch (err) {
      console.warn(`[geminiService] Vision analysis attempt on ${model} failed, trying next:`, err);
    }
  }
  return '';
}

/**
 * 3. Gemini Flash Image 멀티모달 Image-to-Image 생성
 */
export async function generateImageWithGeminiModels(
  parts: GeminiContentPart[],
  models: readonly string[] = GEMINI_IMAGE_MODELS
): Promise<string | null> {
  if (!isGeminiConfigured()) return null;

  // 일일 가족별 AI 이미지 생성 한도 체크 (원격 app_system_config.daily_ai_image_limit 기준)
  const ctx = getErrorLoggerContext();
  const todayStr = new Date().toISOString().slice(0, 10);
  const quotaKey = `${todayStr}:${ctx.familyId || 'anon'}`;
  const usedCount = dailyImageQuotaMap.get(quotaKey) || 0;
  const maxDailyLimit = getSystemConfig().daily_ai_image_limit || 15;

  if (usedCount >= maxDailyLimit) {
    logAiUsage({
      featureType: 'image_generation',
      model: models[0] || 'gemini-3.1-flash-image',
      status: 'rate_limited',
      errorMessage: `일일 AI 이미지 생성 한도 초과 (${usedCount}/${maxDailyLimit})`,
      metadata: { usedCount, maxDailyLimit },
    });
    return null;
  }

  for (const model of models) {
    try {
      const imgData = await callGeminiModel(
        model,
        { contents: [{ parts }] },
        'image_generation'
      );
      if (imgData) {
        const respParts = imgData?.candidates?.[0]?.content?.parts || [];
        const imgPart = respParts.find((p: any) => p?.inlineData?.data);
        if (imgPart?.inlineData?.data) {
          dailyImageQuotaMap.set(quotaKey, usedCount + 1);
          const outMime = imgPart.inlineData.mimeType || 'image/jpeg';
          return `data:${outMime};base64,${imgPart.inlineData.data}`;
        }
      }
    } catch (err) {
      console.warn(`[geminiService] Image generation attempt on ${model} failed:`, err);
    }
  }

  return null;
}

/**
 * 4. 포토북 프롤로그(P.1) / 에필로그(P.16) AI 문학 에세이 집필 서비스
 */
export async function generatePhotobookEssay(params: {
  type: 'prologue' | 'epilogue' | string;
  memberNames: string;
  topicSnippets: string[];
  style?: 'essay' | 'storybook';
}): Promise<string> {
  const { type, memberNames, topicSnippets, style = 'essay' } = params;
  const isPrologue = type === 'prologue';
  const isStorybook = style === 'storybook';

  if (isGeminiConfigured()) {
    try {
      const userPrompt = isStorybook
        ? isPrologue
          ? `[레트로 그림책(배움책) 스타일 프롤로그 집필 요청]
가족 구성원: ${memberNames}
가족들의 실제 스몰톡 기록:
${topicSnippets.join('\n')}

1960년대 클래식 어린이 배움책/그림책처럼 아주 담백하고 다정한 존댓말("~합니다.", "~말해요.")로 이 책의 여는 글(프롤로그)을 써주세요.
- 분량: 짧은 3~4문장 (약 80~130자 내외, 줄바꿈으로 여백 있게 구성)
- 예시 어조: "우리 가족은 오늘도 함께 이야기를 나눕니다. 엄마가 웃고, 아빠가 고개를 끄덕입니다. 사소한 하루가 모여 한 권의 책이 됩니다."
- 제목이나 인사말 없이 본문만 출력하세요.`
          : `[레트로 그림책(배움책) 스타일 에필로그 집필 요청]
가족 구성원: ${memberNames}
가족들의 실제 스몰톡 기록:
${topicSnippets.join('\n')}

1960년대 클래식 어린이 배움책/그림책처럼 담백하고 따뜻한 존댓말("~합니다.", "~기다립니다.")로 이 책의 맺음말(에필로그)을 써주세요.
- 분량: 짧은 3~4문장 (약 80~130자 내외, 줄바꿈으로 여백 있게 구성)
- 제목이나 인사말 없이 본문만 출력하세요.`
        : isPrologue
        ? `[가족 도서 첫 페이지 '프롤로그(여는 글)' 집필 요청]
가족 구성원: ${memberNames}
가족들이 지난 6개월간 책에 실어둔 스몰톡 문답 기록:
${topicSnippets.join('\n')}

위 가족들의 실제 대화와 답변에 담긴 따스한 추억(음식, 일상, 감사, 소망 등)을 자연스럽게 녹여내어, 포토북 첫 장(P.1)에 수록될 감동적인 서문(프롤로그)을 작성해주세요.
- 분량: 2개 단락 (약 150~220자 내외)
- 어조: 다정하고 서정적인 문학 에세이 톤
- 제목이나 군더더기 인사말 없이, 책 본문에 바로 인쇄될 수 있는 에세이 본문 문장만 출력하세요.`
        : `[가족 도서 마지막 페이지 '에필로그(맺음말 & 가족 헌사)' 집필 요청]
가족 구성원: ${memberNames}
가족들이 지난 6개월간 책에 실어둔 스몰톡 문답 기록:
${topicSnippets.join('\n')}

위 가족들의 180일간의 여정을 마무리하며, 서로를 향한 고마움과 앞으로 다가올 계절(Vol. 2)에 대한 기대를 담은 감동적인 맺음말(에필로그)을 작성해주세요.
- 분량: 2개 단락 (약 150~220자 내외)
- 어조: 뭉클하고 깊은 울림을 주는 가족 헌정 에세이 톤
- 제목이나 군더더기 인사말 없이, 책 본문에 바로 인쇄될 수 있는 에세이 본문 문장만 출력하세요.`;

      const generated = await generateGeminiText(userPrompt, {
        systemInstruction: AI_SYSTEM_PROMPTS.FAMILY_STORY_AUTHOR,
        generationConfig: { temperature: 0.85, maxOutputTokens: 300 },
      });

      if (generated) {
        const cleaned = generated
          .replace(/^["'“”]/g, '')
          .replace(/["'“”]$/g, '');
        if (cleaned) return cleaned;
      }
    } catch (err) {
      console.warn('[geminiService] Essay generation error:', err);
    }
  }

  // Fallback 프리셋 에세이 (구성원 이름에 '가족'이 포함될 때 '가족 가족이' 단어 중복 방지)
  const trimmedNames = (memberNames || '').trim();
  const isGenericFamilyLabel =
    !trimmedNames || trimmedNames === '가족' || trimmedNames === '우리 가족';
  const endsWithFamilyWord = trimmedNames.endsWith('가족');
  const storybookPrologueSubject = isGenericFamilyLabel
    ? '우리 가족이'
    : endsWithFamilyWord
    ? `${trimmedNames}이`
    : `${trimmedNames} 가족이`;
  const essayMemberPrefix = isGenericFamilyLabel ? '' : `${trimmedNames} `;
  const essayPrologueSubject = isGenericFamilyLabel
    ? '우리 가족의'
    : endsWithFamilyWord
    ? `${trimmedNames}의`
    : `${trimmedNames} 우리 가족의`;

  if (isStorybook) {
    if (isPrologue) {
      return `${storybookPrologueSubject} 함께 모여 이야기를 나눕니다.\n작은 웃음과 다정한 안부가 차곡차곡 쌓입니다.\n오늘의 평범한 하루가\n우리 가족의 소중한 그림책이 됩니다.`;
    }
    return `함께 걸어온 계절의 페이지가 모두 채워졌습니다.\n${essayMemberPrefix}서로의 곁을 지켜준 모든 날에 감사합니다.\n우리 가족은 다음 권의 첫 장을\n설레는 마음으로 다시 엽니다.`;
  }
  if (isPrologue) {
    return `가장 눈부신 순간은 언제나 멀리 있지 않았습니다. 함께 밥을 먹고, 사소한 농담을 주고받고, 문득 전해진 다정한 안부 속에 ${essayPrologueSubject} 가장 따뜻한 계절이 깃들어 있었습니다.\n\n지난 6개월간 매일 주고받은 스몰톡 문답과 카메라에 담긴 온기를 엮어, 우리들의 찬란했던 시간들을 이 한 권의 책에 고이 남깁니다.`;
  }
  return `계절은 바뀌어도 우리가 함께 나눈 사랑의 온도는 변하지 않습니다. ${essayMemberPrefix}함께여서 눈부셨던 180일간의 발자취는 이제 우리 마음속 가장 깊은 보물이 되었습니다.\n\n다음 6개월 뒤에도 더 풍성하고 다정한 추억으로 이 자리를 채워나가길 소망하며, 서로의 든든한 버팀목이 되어준 온 가족에게 이 책을 바칩니다.`;
}

/**
 * 5. 사용자 업로드 사진 기반 반려몽 마스코트 생성 파이프라인 (Vision + Image-to-Image)
 */
export async function generatePetmongMascotFromPhoto(params: {
  base64Photo: string;
  personality: string;
  targetStageNum: number;
  stylePreset?: PetmongStylePreset;
}): Promise<{
  generatedImageUrl: string | null;
  detectedSpecies: string;
  detectedColor: string;
  detailedError: string | null;
}> {
  const { base64Photo, personality, targetStageNum, stylePreset = 'cozy_creature' } = params;
  let generatedImageUrl: string | null = null;
  let detailedError: string | null = null;
  const detectedColor = '#FFAAA6';
  let detectedSpecies = 'fantasy';

  if (!isGeminiConfigured()) {
    return { generatedImageUrl: null, detectedSpecies, detectedColor, detailedError: null };
  }

  try {
    const cleanBase64 = base64Photo.replace(/^data:image\/\w+;base64,/, '');

    // Step 1: Vision 분석 - 피사체(인물, 아기, 반려동물, 소품)의 매력과 본질, 12대 종족 원형을 객관적·생생하게 추출
    const visualFeatureDescription = await analyzeImageWithGeminiVision(
      cleanBase64,
      'image/jpeg',
      "Analyze this photo in depth. 1) Identify the subject's biological/visual lineage (e.g. canine, feline, rodent, large_beast, avian, aquatic, dinosaur, dragon_mythical, fairy_insect, plant_nature, human, or mecha_object). 2) Describe their signature colors, facial features, eyes, smile/expression, coat/skin/texture, and distinctive accessories in 2-3 vivid sentences so they can be faithfully transformed into a stylized character."
    );

    if (visualFeatureDescription) {
      detectedSpecies = detectArchetype('', '', visualFeatureDescription);
    }

    // Step 2: 멀티모달 Image-to-Image 캐릭터 생성 (스타일 프리셋 분기)
    const personalityTraitMap: Record<string, string> = {
      '다정한': 'affectionate, gentle and warm smiling expression with loving eyes',
      '장난꾸러기': 'playful, mischievous expression with a cheeky grin and lively sparkle',
      '잠꾸러기': 'sleepy, cozy expression with eyelids drooping comfortably',
      '애교쟁이': 'super cute, charming and loving sparkling eyes with blushy cheeks',
      '호기심많은': 'curious, wide-eyed inquisitive expression tilted with wonder',
    };
    const trait = personalityTraitMap[personality] || `${personality} expression`;

    // 4대 스타일 프리셋별 아트 디렉션 정의
    const STYLE_PROMPTS: Record<PetmongStylePreset, { title: string; prompt: string }> = {
      cozy_creature: {
        title: '포근한 동물 요정',
        prompt: `Art Style: Charming 'Sumone' app aesthetic, minimalist 2D flat kawaii vector creature mascot. Clean bold outlines, soft gentle pastel tones, rounded cuddly silhouette, iconic proportions, zero photorealism.`,
      },
      chibi_family: {
        title: '귀여운 웹툰 인물',
        prompt: `Art Style: Adorable 2.5-head chibi family webtoon illustration. Faithfully preserve the human subject's signature hairstyle, glasses, outfit, and facial expressions in a clean, heartwarming Korean webtoon aesthetic with smooth linework and cozy coloring.`,
      },
      warm_watercolor: {
        title: '따뜻한 그림책 수채화',
        prompt: `Art Style: Warm classic storybook illustration with soft watercolor wash and colored pencil outlines. Gentle pastel palette, hand-drawn warmth, nostalgic and heartwarming bedtime story aesthetic.`,
      },
      comic_caricature: {
        title: '유쾌한 코미디 카툰',
        prompt: `Art Style: Hilarious, witty and charming cartoon caricature (playful comic strip style). Expressive exaggerated cute expressions, dynamic humorous cartoon energy, bold lively linework, vibrant playful colors, heartwarming family comedy vibe that brings an instant laugh.`,
      },
    };

    const styleInfo = STYLE_PROMPTS[stylePreset] || STYLE_PROMPTS.cozy_creature;

    const isStage1Baby = targetStageNum === 1;
    const stage1BabyRequirement = isStage1Baby
      ? `\n6. NEWBORN BABY INFANT REQUIREMENT (Stage 1 아기몽 시절):
Regardless of whether the input photo shows an adult animal, person, or object, you MUST transform them into a TRUE NEWBORN INFANT BABY VERSION of that subject!
- Chubby baby cheeks, huge watery innocent baby eyes, 1.0 to 1.2 head-to-body newborn baby proportions.
- If animal/feline/canine/beast: Newborn baby kitten/puppy, lying on its round tummy or crawling on floor with tiny paws, soft fluffy downy baby fur, tiny folded ears.
- If avian/dino/dragon: Newly hatched fluffy chick or baby hatchling crawling out with stubby limbs.
- If human: Cute crawling baby infant in onesie/diaper kicking tiny feet.
- If mecha/object: Adorable palm-sized nano-baby sprite with round casing and blinking LED eyes.`
      : '';

    const finalPrompt = `IMAGE-TO-IMAGE CHARACTER MASCOT GENERATION:
Transform the uploaded photo into an irresistibly charming, lovable family character (Stage ${targetStageNum}).

Visual Analysis of the Photo:
${visualFeatureDescription || 'Faithfully capture the cheerful facial expression, sweet eyes, and lovely aura from the provided photo.'}

Core Design Instructions:
1. Reinterpret the Subject: Seamlessly translate the subject's distinct facial expression, eye characteristics, lovely smile, and unique charm from the photo into an endearing character.
2. Personality & Mood: Radiate an adorable ${trait}.
3. Aesthetics: ${styleInfo.prompt}
4. Framing & Composition: Prominent close-up full-body framing. The character must fill 85% to 90% of the canvas frame with minimal padding, beautifully centered and clearly visible without excessive empty margins.
5. Plain solid pure white background (#FFFFFF) only: Zero background elements, no scenery, no borders, NEVER draw checkerboard grid, NEVER draw checkered tiles or fake transparency squares. Centered standalone character on clean pure white canvas.${stage1BabyRequirement}`;

    generatedImageUrl = await generateImageWithGeminiModels([
      { text: finalPrompt },
      { inlineData: { mimeType: 'image/jpeg', data: cleanBase64 } },
    ]);
  } catch (clientErr: any) {
    console.error('[geminiService] Client direct generation failed:', clientErr);
    detailedError = clientErr?.message || String(clientErr);
  }

  return {
    generatedImageUrl,
    detectedSpecies,
    detectedColor,
    detailedError,
  };
}
