export type KoreanParticleType = '을/를' | '이/가' | '은/는' | '과/와' | '으로/로' | '이의/의';

const HANGUL_START = 0xac00;
const HANGUL_END = 0xd7a3;

// 숫자 발음 기준 받침 여부 (0:영, 1:일[ㄹ], 3:삼, 6:육, 7:칠[ㄹ], 8:팔[ㄹ])
const DIGIT_HAS_BATCHIM = new Set(['0', '1', '3', '6', '7', '8']);
const DIGIT_IS_RIEUL = new Set(['1', '7', '8']);

// 영문 알파벳 끝글자 근사 받침 (l, r은 ㄹ 받침 취급)
const LATIN_HAS_BATCHIM = new Set(['l', 'm', 'n', 'r']);
const LATIN_IS_RIEUL = new Set(['l', 'r']);

function extractLastMeaningfulChar(word: string): string {
  const trimmed = (word || '').trim();
  if (!trimmed) return '';
  // 끝부분의 닫는 괄호, 문장부호, 공백, 이모지 등을 건너뛰고 마지막 한글/숫자/영문자를 찾음
  for (let i = trimmed.length - 1; i >= 0; i -= 1) {
    const ch = trimmed[i];
    const code = ch.charCodeAt(0);
    if (
      (code >= HANGUL_START && code <= HANGUL_END) ||
      (ch >= '0' && ch <= '9') ||
      (ch >= 'a' && ch <= 'z') ||
      (ch >= 'A' && ch <= 'Z')
    ) {
      return ch;
    }
  }
  return '';
}

function inspectEnding(word: string): { hasBatchim: boolean; isRieul: boolean } {
  const lastChar = extractLastMeaningfulChar(word);
  if (!lastChar) {
    return { hasBatchim: false, isRieul: false };
  }

  const code = lastChar.charCodeAt(0);
  if (code >= HANGUL_START && code <= HANGUL_END) {
    const jong = (code - HANGUL_START) % 28;
    return { hasBatchim: jong !== 0, isRieul: jong === 8 };
  }

  if (lastChar >= '0' && lastChar <= '9') {
    return {
      hasBatchim: DIGIT_HAS_BATCHIM.has(lastChar),
      isRieul: DIGIT_IS_RIEUL.has(lastChar),
    };
  }

  const lower = lastChar.toLowerCase();
  if (lower >= 'a' && lower <= 'z') {
    return {
      hasBatchim: LATIN_HAS_BATCHIM.has(lower),
      isRieul: LATIN_IS_RIEUL.has(lower),
    };
  }

  return { hasBatchim: false, isRieul: false };
}

/**
 * 단어의 받침 유무에 맞는 자연스러운 한국어 조사를 반환합니다.
 */
export function getKoreanParticle(word: string, type: KoreanParticleType): string {
  const { hasBatchim, isRieul } = inspectEnding(word);
  switch (type) {
    case '을/를':
      return hasBatchim ? '을' : '를';
    case '이/가':
      return hasBatchim ? '이' : '가';
    case '은/는':
      return hasBatchim ? '은' : '는';
    case '과/와':
      return hasBatchim ? '과' : '와';
    case '으로/로':
      return hasBatchim && !isRieul ? '으로' : '로';
    case '이의/의':
      return hasBatchim ? '이의' : '의';
    default:
      return '';
  }
}

/**
 * 단어 뒤에 받침 유무에 맞는 자연스러운 한국어 조사를 붙여 반환합니다.
 */
export function withKoreanParticle(word: string, type: KoreanParticleType): string {
  const safeWord = word || '';
  return `${safeWord}${getKoreanParticle(safeWord, type)}`;
}
