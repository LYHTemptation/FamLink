/**
 * FamLink 버블 머지 (60fps Canvas2D 서바이벌) 공통 설정, 티어 스펙 및 브릿지 타입
 */

export interface BubbleTier {
  level: number;
  name: string;
  radius: number;
  color: string;
  stroke: string;
  highlight: string;
  points: number;
  emoji: string;
}

export interface BubbleGameStats {
  score: number;
  mergeCount: number;
  highestLevel: number;
  maxCombo: number;
  currentCombo: number;
  survivedSec: number;
  cleanliness: number;
  rescueUsed: boolean;
  dangerRatio: number; // 0 ~ 1 (위험선 카운트다운 진행률)
  nextLevel: number;
  bubbleCount: number;
}

export type BubbleBridgeEvent =
  | { type: 'ready' }
  | { type: 'hud'; payload: BubbleGameStats }
  | { type: 'haptic'; event: 'drop' | 'merge' | 'bigMerge' | 'combo' | 'danger' | 'record'; tier?: number }
  | { type: 'rescueUsed'; poppedCount: number; bonusScore: number }
  | { type: 'gameOver'; payload: BubbleGameStats };

export type BubbleBridgeCommand =
  | { type: 'start'; muted: boolean }
  | { type: 'setMuted'; muted: boolean }
  | { type: 'useRescue' }
  | { type: 'pause' }
  | { type: 'resume' };

/**
 * 9단계 버블 진화 계층 (가상 월드 너비 324px 기준 수박게임 황금 비율)
 */
export const BUBBLE_TIERS: BubbleTier[] = [
  { level: 1, name: '미니 방울', radius: 16, color: '#38BDF8', stroke: '#0284C7', highlight: '#E0F2FE', points: 4, emoji: '💧' },
  { level: 2, name: '아기 거품', radius: 22, color: '#34D399', stroke: '#059669', highlight: '#D1FAE5', points: 10, emoji: '🫧' },
  { level: 3, name: '향기 비누', radius: 28, color: '#FACC15', stroke: '#CA8A04', highlight: '#FEF9C3', points: 20, emoji: '🧼' },
  { level: 4, name: '꽃잎 스파', radius: 35, color: '#FB7185', stroke: '#E11D48', highlight: '#FFE4E6', points: 40, emoji: '🌸' },
  { level: 5, name: '레몬 버블', radius: 43, color: '#FB923C', stroke: '#EA580C', highlight: '#FFEDD5', points: 80, emoji: '🍋' },
  { level: 6, name: '라벤더 팝', radius: 52, color: '#A78BFA', stroke: '#7C3AED', highlight: '#EDE9FE', points: 160, emoji: '🍇' },
  { level: 7, name: '골든 크라운', radius: 62, color: '#F59E0B', stroke: '#B45309', highlight: '#FEF3C7', points: 320, emoji: '👑' },
  { level: 8, name: '크리스탈 젬', radius: 73, color: '#2DD4BF', stroke: '#0F766E', highlight: '#CCFBF1', points: 640, emoji: '💎' },
  { level: 9, name: '대왕 무지개', radius: 86, color: '#EC4899', stroke: '#BE185D', highlight: '#FCE7F3', points: 1200, emoji: '🌈' },
];

export const INITIAL_BUBBLE_STATS: BubbleGameStats = {
  score: 0,
  mergeCount: 0,
  highestLevel: 1,
  maxCombo: 0,
  currentCombo: 0,
  survivedSec: 0,
  cleanliness: 0,
  rescueUsed: false,
  dangerRatio: 0,
  nextLevel: 2,
  bubbleCount: 0,
};

/**
 * 서바이벌 점수·최고 티어·최대 콤보 기반 반려몽 경험치 보상 계산 (15~50 EXP)
 */
export function calculateBubbleRewardExp(
  score: number,
  highestLevel: number,
  maxCombo: number,
  canEarnReward: boolean
): number {
  if (!canEarnReward) return 0;
  const scoreExp = Math.round(score / 45);
  const tierBonus = Math.max(0, (highestLevel - 1) * 3);
  const comboBonus = Math.min(10, maxCombo * 2);
  return Math.max(15, Math.min(50, 12 + scoreExp + tierBonus + comboBonus));
}

/**
 * 최종 등급 판정
 */
export function getBubbleGrade(score: number, highestLevel: number) {
  if (highestLevel >= 8 || score >= 2000) {
    return { grade: 'S', color: '#F59E0B', title: '무지개 버블 마스터!' };
  }
  if (highestLevel >= 6 || score >= 1000) {
    return { grade: 'A', color: '#10B981', title: '향기 가득 스파 장인' };
  }
  if (highestLevel >= 4 || score >= 400) {
    return { grade: 'B', color: '#FF6B47', title: '쫀득한 비누 거품' };
  }
  return { grade: 'C', color: '#78716C', title: '비누방울 입문자' };
}

/**
 * 생존 시간 포맷 (MM:SS)
 */
export function formatElapsedTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
