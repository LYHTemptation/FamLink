/**
 * 개인별 홈 화면 모드 ('kids' | 'parents' | 'default') 설정 및 섹션 순서/시니어 가독성 유틸리티
 * 같은 가족방 안에서도 각 구성원의 AsyncStorage(@famlink_home_mode_<userId>)에 독립 저장됩니다.
 */

export type HomeMode = 'kids' | 'parents';
export type StoredHomeMode = HomeMode | 'default';

export type HomeSectionKey =
  | 'petmong'
  | 'quest'
  | 'smalltalk'
  | 'schedule'
  | 'photobook';

export const HOME_MODE_STORAGE_PREFIX = '@famlink_home_mode_';
export const PARENTS_FONT_SCALE = 1.14;
export const DEFAULT_FONT_SCALE = 1;

export const HOME_SECTION_ORDERS: Record<StoredHomeMode, readonly HomeSectionKey[]> = {
  kids: ['petmong', 'quest', 'smalltalk', 'schedule', 'photobook'],
  parents: ['smalltalk', 'photobook', 'schedule', 'petmong', 'quest'],
  default: ['photobook', 'schedule', 'smalltalk', 'quest', 'petmong'],
};

export const normalizeHomeModeUserId = (userId?: string | null): string => {
  if (typeof userId === 'string' && userId.trim().length > 0) {
    return userId.trim();
  }
  return 'guest';
};

export const getHomeModeStorageKey = (userId?: string | null): string => {
  return `${HOME_MODE_STORAGE_PREFIX}${normalizeHomeModeUserId(userId)}`;
};

export const parseStoredHomeMode = (raw?: string | null): StoredHomeMode | null => {
  if (raw === 'kids' || raw === 'parents' || raw === 'default') {
    return raw;
  }
  return null;
};

export const parseHomeMode = (raw?: string | null): HomeMode | null => {
  if (raw === 'kids' || raw === 'parents') {
    return raw;
  }
  return null;
};

export const getHomeSectionOrder = (mode?: StoredHomeMode | null): HomeSectionKey[] => {
  if (mode === 'kids') return [...HOME_SECTION_ORDERS.kids];
  if (mode === 'parents') return [...HOME_SECTION_ORDERS.parents];
  return [...HOME_SECTION_ORDERS.default];
};

export const getHomeFontScale = (mode?: StoredHomeMode | null): number => {
  return mode === 'parents' ? PARENTS_FONT_SCALE : DEFAULT_FONT_SCALE;
};

export const scaleHomeFont = (baseSize: number, mode?: StoredHomeMode | null): number => {
  if (!Number.isFinite(baseSize) || baseSize <= 0) return baseSize;
  if (mode !== 'parents') return baseSize;
  return Math.round(baseSize * PARENTS_FONT_SCALE);
};

export const getHomeModeLabel = (mode?: StoredHomeMode | null): string => {
  if (mode === 'kids') return '아이와 함께';
  if (mode === 'parents') return '부모님과 함께';
  return '기본값';
};

/**
 * 0P·1인 신규 가족의 첫 화면 집중도를 높이기 위해
 * 보유 포인트 1,000P 이상이거나 가족 구성원이 2명 이상일 때만 포토북 프로모션 배너를 노출합니다.
 */
export const shouldShowPhotobookPromoBanner = (
  points: number | null | undefined,
  memberCount: number | null | undefined
): boolean => {
  const safePoints = typeof points === 'number' && Number.isFinite(points) ? points : 0;
  const safeMemberCount =
    typeof memberCount === 'number' && Number.isFinite(memberCount) ? memberCount : 0;
  return safePoints >= 1000 || safeMemberCount >= 2;
};

type HomeModeListener = (userId: string, mode: StoredHomeMode) => void;
const homeModeListeners = new Set<HomeModeListener>();

export const subscribeHomeModeChanges = (listener: HomeModeListener): (() => void) => {
  homeModeListeners.add(listener);
  return () => {
    homeModeListeners.delete(listener);
  };
};

export const notifyHomeModeChanged = (
  userId: string | null | undefined,
  mode: StoredHomeMode
): void => {
  const normalizedUserId = normalizeHomeModeUserId(userId);
  homeModeListeners.forEach((listener) => {
    try {
      listener(normalizedUserId, mode);
    } catch (_) {
      // ignore listener errors
    }
  });
};
