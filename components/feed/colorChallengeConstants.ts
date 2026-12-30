/**
 * FamLink 가족 피드 & 주간 컬러 챌린지 상수 · ISO 주차 계산 · 메시지 직렬화/파싱 순수 유틸
 *
 * DB 마이그레이션 없이 기존 public.messages 테이블(text, image_url, room_id, profile_id, created_at)과
 * Realtime · 포토북(chatPhotos) · 반려몽 온기(todayMessagesCount) 연동을 그대로 재활용합니다.
 */

export interface WeeklyColorSpec {
  id: string;
  name: string;
  shortTag: string;
  hex: string;
  accentTextHex: string;
  softBg: string;
  borderHex: string;
  hint: string;
}

export interface IsoWeekInfo {
  isoYear: number;
  isoWeek: number;
  weekKey: string; // e.g. '2026-W52'
  weekIndex: number; // Mon-based sequential index from 2024-W01
}

export interface WeeklyColorChallengeInfo extends IsoWeekInfo {
  color: WeeklyColorSpec;
  weekLabel: string; // e.g. '2026년 52주차'
}

export interface ParsedColorMission {
  weekKey: string;
  colorId: string;
  colorSpec: WeeklyColorSpec | null;
  bodyText: string;
}

export interface ParsedFeedComment {
  parentId: string;
  commentText: string;
}

export interface ParsedFeedMessage {
  kind: 'post' | 'comment' | 'system' | 'deleted';
  cleanText: string;
  bodyText: string;
  reactions: Record<string, string[]>;
  hearts: string[];
  isEdited: boolean;
  colorMission: ParsedColorMission | null;
  comment: ParsedFeedComment | null;
}

export interface FeedCommentItem {
  id: string;
  parentId: string;
  text: string;
  senderKey: string;
  profileId?: string;
  sender?: string;
  senderObj?: any;
  senderName?: string | null;
  createdAt?: string;
  timestamp?: string;
  rawMessage: any;
}

export interface FeedPostItem {
  id: string;
  rawText: string;
  bodyText: string;
  image: string | null;
  colorMission: ParsedColorMission | null;
  reactions: Record<string, string[]>;
  hearts: string[];
  comments: FeedCommentItem[];
  senderKey: string;
  profileId?: string;
  sender?: string;
  senderObj?: any;
  senderName?: string | null;
  createdAt?: string;
  timestamp?: string;
  isEdited?: boolean;
  isSending?: boolean;
  rawMessage: any;
}

export interface WeeklyCollagePhotoItem {
  postId: string;
  uri: string;
  senderKey: string;
  senderName?: string | null;
  createdAt?: string;
}

export interface WeeklyChallengeStats {
  weekKey: string;
  participantKeys: string[];
  participantCount: number;
  totalMembers: number;
  isAllParticipated: boolean;
  missionPostsCount: number;
  collagePhotos: WeeklyCollagePhotoItem[];
}

export type WeeklyColorArchiveStatus = 'in_progress' | 'completed' | 'archived';

export interface WeeklyArchiveMemoItem {
  postId: string;
  senderKey: string;
  profileId?: string;
  sender?: string;
  senderObj?: any;
  senderName?: string | null;
  text: string;
  image: string | null;
  createdAt?: string;
  timestamp?: string;
}

export interface WeeklyColorArchiveEntry {
  weekKey: string;
  weekLabel: string;
  colorId: string;
  colorSpec: WeeklyColorSpec | null;
  status: WeeklyColorArchiveStatus;
  isCurrentWeek: boolean;
  isAllParticipated: boolean;
  participantKeys: string[];
  participantCount: number;
  totalMembers: number;
  missionPostsCount: number;
  collagePhotos: WeeklyCollagePhotoItem[];
  memos: WeeklyArchiveMemoItem[];
  latestCreatedAt?: string;
}

export interface WeeklyColorArchiveSummary {
  collectedColorIds: string[];
  collectedCount: number;
  totalPaletteCount: number;
  collectedWeekByColorId: Record<string, string>;
  collectedCountByColorId: Record<string, number>;
  completedRounds: number;
  currentRound: number;
  currentRoundCollectedCount: number;
  entries: WeeklyColorArchiveEntry[];
}

export interface BuildWeeklyColorArchiveOptions {
  currentWeekKey?: string;
  totalMembers?: number;
}

export type FeedFilterType = 'all' | 'weekly_color' | 'photos';

export const COLOR_CHALLENGE_ALL_PARTICIPATED_POINTS = 30;
export const FEED_HEART_EMOJI = '❤️';
export const MAX_COLOR_COLLAGE_PHOTOS = 10;

export interface AdaptiveCollageCellRect {
  index: number;
  row: number;
  col: number;
  colsInRow: number;
  rowCount: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 1~10장 사진 개수에 따라 빈 칸이 0개인 벤토 그리드(Bento Grid) 행별 셀 개수 배열을 반환합니다.
 * - 0장: [2, 2] (빈 플레이스홀더 4칸)
 * - 1장: [1] / 2장: [2] / 3장: [1, 2] / 4장: [2, 2]
 * - 5장: [2, 3] / 6장: [3, 3] / 7장: [2, 2, 3] / 8장: [2, 3, 3]
 * - 9장: [3, 3, 3] / 10장+: [3, 4, 3]
 */
export function getAdaptiveCollageRowCounts(photoCount: number): number[] {
  const count = Math.floor(Number(photoCount) || 0);
  if (count <= 0) return [2, 2];
  if (count === 1) return [1];
  if (count === 2) return [2];
  if (count === 3) return [1, 2];
  if (count === 4) return [2, 2];
  if (count === 5) return [2, 3];
  if (count === 6) return [3, 3];
  if (count === 7) return [2, 2, 3];
  if (count === 8) return [2, 3, 3];
  if (count === 9) return [3, 3, 3];
  return [3, 4, 3];
}

/**
 * 정사각형 콜라주 영역(collageSize × collageSize) 내 각 셀의 픽셀 좌표를 계산합니다.
 */
export function computeAdaptiveCollageRects(
  photoCount: number,
  collageSize: number,
  gap: number
): AdaptiveCollageCellRect[] {
  const rowCounts = getAdaptiveCollageRowCounts(photoCount);
  const rowCount = rowCounts.length;
  const safeSize = Math.max(1, collageSize);
  const safeGap = Math.max(0, gap);
  const rowHeight = (safeSize - safeGap * (rowCount - 1)) / rowCount;

  const rects: AdaptiveCollageCellRect[] = [];
  let index = 0;
  for (let row = 0; row < rowCount; row++) {
    const colsInRow = rowCounts[row];
    const cellWidth = (safeSize - safeGap * (colsInRow - 1)) / colsInRow;
    const y = row * (rowHeight + safeGap);
    for (let col = 0; col < colsInRow; col++) {
      rects.push({
        index,
        row,
        col,
        colsInRow,
        rowCount,
        x: col * (cellWidth + safeGap),
        y,
        width: cellWidth,
        height: rowHeight,
      });
      index += 1;
    }
  }
  return rects;
}

/**
 * 가족 규모(1~10인)에 맞는 주간 컬러 콜라주 최대 사진 장수를 계산합니다.
 * - 1~4인 가족은 기본 4장까지 수용해 기존 동작과 호환
 * - 5~10인 대가족은 전원 사진이 빠지지 않도록 최대 10장까지 확장
 */
export function computeWeeklyCollageLimit(
  totalMembers: number,
  participantCount: number
): number {
  const familyScale = Math.max(
    Math.floor(Number(totalMembers) || 0),
    Math.floor(Number(participantCount) || 0)
  );
  return Math.max(4, Math.min(MAX_COLOR_COLLAGE_PHOTOS, familyScale));
}

/**
 * 12색 주간 컬러 챌린지 팔레트
 * - accentTextHex는 #FFFFFF 및 softBg 위에서 WCAG AA(4.5:1+) 대비를 충족하도록 설계됨
 */
export const WEEKLY_COLOR_PALETTE: readonly WeeklyColorSpec[] = [
  {
    id: 'sunshine_yellow',
    name: '노랑',
    shortTag: '#노랑',
    hex: '#F59E0B',
    accentTextHex: '#92400E',
    softBg: '#FFFBEB',
    borderHex: '#FDE68A',
    hint: '노란 꽃, 계란후라이, 햇살 비치는 창가, 노란 머그컵 등 주변의 노랑을 찍어보세요',
  },
  {
    id: 'forest_green',
    name: '초록',
    shortTag: '#초록',
    hex: '#10B981',
    accentTextHex: '#065F46',
    softBg: '#ECFDF5',
    borderHex: '#A7F3D0',
    hint: '화분 잎사귀, 공원 산책길, 신선한 샐러드, 초록빛 소품을 찾아 기록해 보세요',
  },
  {
    id: 'sky_blue',
    name: '파랑',
    shortTag: '#파랑',
    hex: '#3B82F6',
    accentTextHex: '#1E40AF',
    softBg: '#EFF6FF',
    borderHex: '#BFDBFE',
    hint: '오늘 올려다본 맑은 하늘, 시원한 물컵, 파란 간판이나 옷을 담아보세요',
  },
  {
    id: 'sunset_coral',
    name: '코랄',
    shortTag: '#코랄',
    hex: '#FF6B47',
    accentTextHex: '#C2410C',
    softBg: '#FFF5F2',
    borderHex: '#FED7AA',
    hint: '저녁 노을, 귤이나 자몽, 따뜻한 조명, 코랄빛 소품을 함께 나눠보세요',
  },
  {
    id: 'lavender_purple',
    name: '보라',
    shortTag: '#보라',
    hex: '#8B5CF6',
    accentTextHex: '#5B21B6',
    softBg: '#F5F3FF',
    borderHex: '#DDD6FE',
    hint: '보라색 꽃, 포도나 블루베리, 아기자기한 보랏빛 문구나 쿠션을 찾아보세요',
  },
  {
    id: 'cherry_red',
    name: '빨강',
    shortTag: '#빨강',
    hex: '#EF4444',
    accentTextHex: '#B91C1C',
    softBg: '#FEF2F2',
    borderHex: '#FECACA',
    hint: '딸기·토마토·사과, 빨간 우체통, 포인트가 되는 붉은 소품을 찍어보세요',
  },
  {
    id: 'mint_teal',
    name: '민트',
    shortTag: '#민트',
    hex: '#14B8A6',
    accentTextHex: '#115E59',
    softBg: '#F0FDFA',
    borderHex: '#99F6E4',
    hint: '민트색 텀블러, 카페 소품, 청량한 민트빛 순간을 기록해 보세요',
  },
  {
    id: 'warm_amber',
    name: '주황',
    shortTag: '#주황',
    hex: '#D97706',
    accentTextHex: '#9A3412',
    softBg: '#FFF7ED',
    borderHex: '#FDBA74',
    hint: '갓 구운 빵, 오렌지 주스, 오후 햇빛, 주황빛 일상 장면을 담아보세요',
  },
  {
    id: 'berry_rose',
    name: '분홍',
    shortTag: '#분홍',
    hex: '#EC4899',
    accentTextHex: '#9D174D',
    softBg: '#FDF2F8',
    borderHex: '#FBCFE8',
    hint: '분홍빛 꽃잎, 디저트, 분홍 소품이나 노을빛 구름을 나눠보세요',
  },
  {
    id: 'indigo_night',
    name: '남색',
    shortTag: '#남색',
    hex: '#4F46E5',
    accentTextHex: '#3730A3',
    softBg: '#EEF2FF',
    borderHex: '#C7D2FE',
    hint: '해 질 녘 깊은 하늘, 데님 청바지, 남색 책이나 머그를 찾아보세요',
  },
  {
    id: 'olive_sage',
    name: '연두',
    shortTag: '#연두',
    hex: '#65A30D',
    accentTextHex: '#3F6212',
    softBg: '#F7FEE7',
    borderHex: '#D9F99D',
    hint: '말차 라떼, 아보카도, 연두빛 자연 풍경을 기록해 보세요',
  },
  {
    id: 'coffee_brown',
    name: '갈색',
    shortTag: '#갈색',
    hex: '#A16207',
    accentTextHex: '#713F12',
    softBg: '#FEFCE8',
    borderHex: '#FDE68A',
    hint: '커피 한 잔, 원목 테이블, 초콜릿이나 쿠키 같은 갈색을 담아보세요',
  },
] as const;

const COLOR_MAP: Record<string, WeeklyColorSpec> = WEEKLY_COLOR_PALETTE.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<string, WeeklyColorSpec>
);

const MS_PER_DAY = 86_400_000;
const MS_PER_WEEK = 7 * MS_PER_DAY;
// 2024-01-01은 ISO 2024-W01 월요일
const EPOCH_MONDAY_UTC_MS = Date.UTC(2024, 0, 1);

export function getColorSpecById(colorId?: string | null): WeeklyColorSpec | null {
  if (!colorId || typeof colorId !== 'string') return null;
  return COLOR_MAP[colorId.trim().toLowerCase()] || null;
}

/**
 * ISO 8601 주차 정보 계산 (월요일 시작, 목요일 기준 연도)
 * 로컬 달력 날짜(YYYY-MM-DD)를 UTC 자정으로 변환해 서머타임(DST) 오차를 방지합니다.
 */
export function getIsoWeekInfo(inputDate?: Date | string | number): IsoWeekInfo {
  let d: Date;
  if (inputDate instanceof Date) {
    d = isNaN(inputDate.getTime()) ? new Date() : inputDate;
  } else if (inputDate !== undefined && inputDate !== null) {
    const parsed = new Date(inputDate);
    d = isNaN(parsed.getTime()) ? new Date() : parsed;
  } else {
    d = new Date();
  }

  const utcMidnight = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const utcDate = new Date(utcMidnight);
  const dayNum = utcDate.getUTCDay() || 7; // Mon=1 .. Sun=7

  // ISO 주차 연도·번호 계산 (해당 주의 목요일 기준)
  const thursdayUtcMs = utcMidnight + (4 - dayNum) * MS_PER_DAY;
  const thursday = new Date(thursdayUtcMs);
  const isoYear = thursday.getUTCFullYear();
  const yearStartUtcMs = Date.UTC(isoYear, 0, 1);
  const isoWeek = Math.ceil(((thursdayUtcMs - yearStartUtcMs) / MS_PER_DAY + 1) / 7);

  // 연속 주차 인덱스 (매주 월요일마다 정확히 +1)
  const mondayUtcMs = utcMidnight - (dayNum - 1) * MS_PER_DAY;
  const weekIndex = Math.round((mondayUtcMs - EPOCH_MONDAY_UTC_MS) / MS_PER_WEEK);

  const weekKey = `${isoYear}-W${String(isoWeek).padStart(2, '0')}`;
  return {
    isoYear,
    isoWeek,
    weekKey,
    weekIndex,
  };
}

/**
 * 매주 월요일 ISO 주차 기준으로 12색 중 1개를 결정론적으로 자동 선정
 */
export function getWeeklyColorChallenge(
  inputDate?: Date | string | number
): WeeklyColorChallengeInfo {
  const info = getIsoWeekInfo(inputDate);
  const len = WEEKLY_COLOR_PALETTE.length;
  const paletteIdx = ((info.weekIndex % len) + len) % len;
  const color = WEEKLY_COLOR_PALETTE[paletteIdx];

  return {
    ...info,
    color,
    weekLabel: `${info.isoYear}년 ${info.isoWeek}주차`,
  };
}

/**
 * ISO 주차 키('2026-W16')를 사람이 읽기 좋은 한국어 레이블('2026년 16주차')로 포맷
 */
export function formatWeekKeyLabel(weekKey: string): string {
  const match = String(weekKey || '').trim().match(/^(\d{4})-W(\d{2})$/i);
  if (!match) return String(weekKey || '');
  return `${Number(match[1])}년 ${Number(match[2])}주차`;
}

/**
 * ISO 주차 키('2026-W16')를 연도/분기 라벨('2026년 2분기')로 변환
 */
export function getQuarterLabelForWeekKey(weekKey: string): string {
  const match = String(weekKey || '').match(/^(\d{4})-W(\d{2})$/i);
  if (!match) return '기타 기록';
  const year = match[1];
  const week = parseInt(match[2], 10);
  const quarter = week <= 13 ? 1 : week <= 26 ? 2 : week <= 39 ? 3 : 4;
  return `${year}년 ${quarter}분기`;
}

