/**
 * 가족방 초대 링크 생성 및 웹 쿼리(?invite / ?code) · 네이티브 딥링크 파싱 유틸리티
 */

export const DEFAULT_INVITE_WEB_ORIGIN = 'https://famlink.app';

const VALID_FAMILY_CODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,24}$/;

export const normalizeFamilyInviteCode = (raw?: string | null): string | null => {
  if (typeof raw !== 'string') return null;
  let decoded = raw.trim();
  if (!decoded) return null;

  try {
    decoded = decodeURIComponent(decoded).trim();
  } catch (_) {
    // keep raw trimmed value if malformed percent-encoding
  }

  const upper = decoded.toUpperCase();
  if (upper === 'FAM-NONE' || !VALID_FAMILY_CODE_RE.test(upper)) {
    return null;
  }
  return upper;
};

const extractParamFromQueryString = (queryString: string): string | null => {
  const cleaned = queryString.replace(/^\?/, '').split('#')[0];
  if (!cleaned) return null;

  const pairs = cleaned.split('&');
  let inviteCandidate: string | null = null;
  let codeCandidate: string | null = null;

  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i];
    if (!pair) continue;
    const eqIndex = pair.indexOf('=');
    if (eqIndex < 0) continue;

    const rawKey = pair.slice(0, eqIndex).trim().toLowerCase();
    const rawVal = pair.slice(eqIndex + 1).replace(/\+/g, ' ');

    if (rawKey === 'invite' && !inviteCandidate) {
      inviteCandidate = normalizeFamilyInviteCode(rawVal);
    } else if (rawKey === 'code' && !codeCandidate) {
      codeCandidate = normalizeFamilyInviteCode(rawVal);
    }
  }

  return inviteCandidate || codeCandidate || null;
};

/**
 * 웹 URL, 쿼리 문자열(?invite=FAM-XXXX, ?code=FAM-XXXX), 해시 쿼리(#/?invite=...),
 * 네이티브 딥링크(famlink://join?invite=FAM-XXXX, exp://.../--/?invite=FAM-XXXX)에서
 * 유효한 가족 초대 코드를 추출합니다.
 */
export const extractInviteCodeFromUrl = (urlOrSearch?: string | null): string | null => {
  if (typeof urlOrSearch !== 'string') return null;
  const trimmed = urlOrSearch.trim();
  if (!trimmed) return null;

  // 1. 순수 쿼리 문자열 (?invite=... 또는 invite=...)
  if (trimmed.startsWith('?') || (!trimmed.includes('://') && !trimmed.includes('?') && trimmed.includes('='))) {
    const fromPureQuery = extractParamFromQueryString(trimmed);
    if (fromPureQuery) return fromPureQuery;
  }

  // 2. 일반 URL 및 커스텀 스킴 딥링크의 쿼리 영역(?...) 추출
  const questionIdx = trimmed.indexOf('?');
  if (questionIdx >= 0) {
    const fromQuery = extractParamFromQueryString(trimmed.slice(questionIdx + 1));
    if (fromQuery) return fromQuery;
  }

  // 3. 해시 기반 라우트 내 쿼리(#/?invite=...) 폴백
  const hashIdx = trimmed.indexOf('#');
  if (hashIdx >= 0) {
    const hashPart = trimmed.slice(hashIdx + 1);
    const hashQuestionIdx = hashPart.indexOf('?');
    if (hashQuestionIdx >= 0) {
      const fromHashQuery = extractParamFromQueryString(hashPart.slice(hashQuestionIdx + 1));
      if (fromHashQuery) return fromHashQuery;
    }
  }

  return null;
};

export const resolveInviteWebOrigin = (webOrigin?: string | null): string => {
  if (typeof webOrigin === 'string') {
    const trimmed = webOrigin.trim().replace(/\/+$/, '');
    if (/^https?:\/\/[^/\s]+$/i.test(trimmed)) {
      return trimmed;
    }
  }

  const envUrl =
    typeof process !== 'undefined' && process?.env?.EXPO_PUBLIC_WEB_URL
      ? String(process.env.EXPO_PUBLIC_WEB_URL).trim().replace(/\/+$/, '')
      : '';
  if (/^https?:\/\/[^/\s]+$/i.test(envUrl)) {
    return envUrl;
  }

  return DEFAULT_INVITE_WEB_ORIGIN;
};

export const buildFamilyInviteUrl = (
  familyCode?: string | null,
  webOrigin?: string | null
): string => {
  const normalizedCode = normalizeFamilyInviteCode(familyCode);
  if (!normalizedCode) return '';
  const origin = resolveInviteWebOrigin(webOrigin);
  return `${origin}/?invite=${encodeURIComponent(normalizedCode)}`;
};

export const buildFamilyInviteMessage = (
  familyCode?: string | null,
  webOrigin?: string | null
): { inviteUrl: string; message: string } => {
  const normalizedCode = normalizeFamilyInviteCode(familyCode) || String(familyCode || '').trim().toUpperCase();
  const inviteUrl = buildFamilyInviteUrl(normalizedCode, webOrigin);

  const lines = [
    '[FamLink] 우리 가족만의 소통 공간에 당신을 초대합니다! ❤️',
    '',
    inviteUrl
      ? '아래 초대 링크를 누르면 회원가입 시 가족 코드가 자동으로 입력돼요.'
      : '앱을 설치하고 가입하실 때 아래 가족 코드를 입력하시면 같이 채팅과 일정을 공유할 수 있어요.',
    '',
  ];

  if (inviteUrl) {
    lines.push(`초대 링크: ${inviteUrl}`);
  }
  lines.push(`가족 코드: ${normalizedCode}`);

  return {
    inviteUrl,
    message: lines.join('\n'),
  };
};
