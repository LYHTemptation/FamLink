/**
 * FamLink 과일 슬라이스 (60fps Canvas2D 서바이벌) 공통 설정, 과일 스펙 및 브릿지 타입
 */

export type FruitKind =
  | 'watermelon'
  | 'orange'
  | 'kiwi'
  | 'apple'
  | 'strawberry'
  | 'peach'
  | 'golden'
  | 'ice'
  | 'bomb';

export interface FruitSpec {
  type: FruitKind;
  name: string;
  radius: number;
  points: number;
  rind: string;
  rindAccent: string;
  pith: string;
  flesh: string;
  juice: string;
  seed: string;
  special?: 'golden' | 'ice';
  isBomb?: boolean;
}

export interface FruitSliceStats {
  score: number;
  slicedCount: number;
  lives: number;
  maxLives: number;
  maxCombo: number;
  currentCombo: number;
  survivedSec: number;
  waveLevel: number;
  feverRemaining: number; // 0 ~ 5.0초 (황금 과일 피버 2배 점수)
  freezeRemaining: number; // 0 ~ 4.0초 (얼음 과일 슬로우모션)
  goldenCount: number;
  iceCount: number;
  missedCount: number;
  bombHits: number;
}

export type FruitSliceHapticEvent =
  | 'drop'
  | 'merge'
  | 'bigMerge'
  | 'combo'
  | 'danger'
  | 'record';

export type FruitSliceBridgeEvent =
  | { type: 'ready' }
  | { type: 'hud'; payload: FruitSliceStats }
  | { type: 'haptic'; event: FruitSliceHapticEvent }
  | { type: 'gameOver'; payload: FruitSliceStats };

export type FruitSliceBridgeCommand =
  | { type: 'start'; muted: boolean }
  | { type: 'setMuted'; muted: boolean }
  | { type: 'pause' }
  | { type: 'resume' };

export const NORMAL_FRUITS: FruitSpec[] = [
  {
    type: 'watermelon',
    name: '수박',
    radius: 34,
    points: 20,
    rind: '#15803D',
    rindAccent: '#14532D',
    pith: '#ECFDF5',
    flesh: '#EF4444',
    juice: '#DC2626',
    seed: '#1C1917',
  },
  {
    type: 'orange',
    name: '오렌지',
    radius: 28,
    points: 15,
    rind: '#EA580C',
    rindAccent: '#C2410C',
    pith: '#FFF7ED',
    flesh: '#FB923C',
    juice: '#F97316',
    seed: '#FEF3C7',
  },
  {
    type: 'kiwi',
    name: '키위',
    radius: 25,
    points: 20,
    rind: '#92400E',
    rindAccent: '#78350F',
    pith: '#ECFCCB',
    flesh: '#84CC16',
    juice: '#65A30D',
    seed: '#1C1917',
  },
  {
    type: 'apple',
    name: '사과',
    radius: 27,
    points: 15,
    rind: '#DC2626',
    rindAccent: '#991B1B',
    pith: '#FEF9C3',
    flesh: '#FEF3C7',
    juice: '#EF4444',
    seed: '#78350F',
  },
  {
    type: 'strawberry',
    name: '딸기',
    radius: 23,
    points: 25,
    rind: '#E11D48',
    rindAccent: '#9F1239',
    pith: '#FFE4E6',
    flesh: '#FB7185',
    juice: '#E11D48',
    seed: '#FEF08A',
  },
  {
    type: 'peach',
    name: '복숭아',
    radius: 29,
    points: 20,
    rind: '#FB7185',
    rindAccent: '#F43F5E',
    pith: '#FFF1F2',
    flesh: '#FDBA74',
    juice: '#FB923C',
    seed: '#92400E',
  },
];

export const SPECIAL_FRUITS: Record<'golden' | 'ice', FruitSpec> = {
  golden: {
    type: 'golden',
    name: '황금 과일',
    radius: 31,
    points: 50,
    rind: '#F59E0B',
    rindAccent: '#B45309',
    pith: '#FEF9C3',
    flesh: '#FDE047',
    juice: '#F59E0B',
    seed: '#D97706',
    special: 'golden',
  },
  ice: {
    type: 'ice',
    name: '얼음 과일',
    radius: 29,
    points: 30,
    rind: '#0284C7',
    rindAccent: '#0369A1',
    pith: '#E0F2FE',
    flesh: '#38BDF8',
    juice: '#0EA5E9',
    seed: '#F0F9FF',
    special: 'ice',
  },
};

export const BOMB_SPEC: FruitSpec = {
  type: 'bomb',
  name: '폭탄',
  radius: 27,
  points: 0,
  rind: '#1E293B',
  rindAccent: '#0F172A',
  pith: '#334155',
  flesh: '#EF4444',
  juice: '#EF4444',
  seed: '#F59E0B',
  isBomb: true,
};

export const FRUIT_SPECS_MAP: Record<FruitKind, FruitSpec> = {
  watermelon: NORMAL_FRUITS[0],
  orange: NORMAL_FRUITS[1],
  kiwi: NORMAL_FRUITS[2],
  apple: NORMAL_FRUITS[3],
  strawberry: NORMAL_FRUITS[4],
  peach: NORMAL_FRUITS[5],
  golden: SPECIAL_FRUITS.golden,
  ice: SPECIAL_FRUITS.ice,
  bomb: BOMB_SPEC,
};

export const INITIAL_FRUIT_SLICE_STATS: FruitSliceStats = {
  score: 0,
  slicedCount: 0,
  lives: 3,
  maxLives: 3,
  maxCombo: 0,
  currentCombo: 0,
  survivedSec: 0,
  waveLevel: 1,
  feverRemaining: 0,
  freezeRemaining: 0,
  goldenCount: 0,
  iceCount: 0,
  missedCount: 0,
  bombHits: 0,
};

/**
 * 서바이벌 점수·최대 멀티콤보·슬라이스 수 기반 반려몽 경험치 보상 계산 (15~50 EXP)
 */
export function calculateFruitSliceRewardExp(
  score: number,
  maxCombo: number,
  slicedCount: number,
  canEarnReward: boolean
): number {
  if (!canEarnReward) return 0;
  const scoreExp = Math.round(Math.max(0, score) / 35);
  const comboBonus = Math.min(10, Math.max(0, maxCombo) * 2);
  const sliceBonus = Math.min(8, Math.floor(Math.max(0, slicedCount) / 10));
  return Math.max(15, Math.min(50, 12 + scoreExp + comboBonus + sliceBonus));
}

/**
 * 최종 등급 판정
 */
export function getFruitSliceGrade(score: number, maxCombo: number) {
  if (score >= 1200 || maxCombo >= 6) {
    return { grade: 'S', color: '#F59E0B', title: '전설의 과일 닌자!' };
  }
  if (score >= 650 || maxCombo >= 4) {
    return { grade: 'A', color: '#10B981', title: '번개 같은 칼솜씨' };
  }
  if (score >= 280 || maxCombo >= 3) {
    return { grade: 'B', color: '#FF6B47', title: '상큼한 과즙 마스터' };
  }
  return { grade: 'C', color: '#78716C', title: '새싹 슬라이서' };
}

/**
 * 생존 시간 포맷 (MM:SS)
 */
export function formatSliceTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
