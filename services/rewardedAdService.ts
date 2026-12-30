/**
 * FamLink Rewarded Ad Adapter Service (TypeScript)
 *
 * 추후 EAS Build 전환 시 `react-native-google-mobile-ads` (AdMob) 어댑터만
 * `registerRewardedAdAdapter(...)`로 주입해 즉시 실광고로 교체할 수 있는 추상화 계층입니다.
 * 현재 Expo Go 및 웹 환경에서는 일일 2회 무료 제한 + 3초 카운트다운 테스트 모달로 안전하게 동작합니다.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

export const DAILY_REWARDED_AD_LIMIT = 2;
export const TEST_AD_COUNTDOWN_SECONDS = 3;
export const FOUR_CUT_COMIC_POINT_COST = 300;

const STORAGE_KEY_PREFIX = '@famlink_rewarded_ad_usage_v1_';

export interface RewardedAdStorageLike {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
}

export interface RewardedAdDailyStatus {
  dateKey: string;
  usedCount: number;
  remainingCount: number;
  limit: number;
  canWatch: boolean;
}

export interface RewardedAdRequestOptions {
  placement?: string;
  familyKey?: string;
  now?: Date;
}

export interface RewardedAdAdapterResult {
  rewarded: boolean;
  error?: string;
}

export interface RewardedAdAdapter {
  readonly providerName: string;
  isAvailable: () => boolean;
  showRewardedAd: (options?: RewardedAdRequestOptions) => Promise<RewardedAdAdapterResult>;
}

export interface RewardedAdDeps {
  storage?: RewardedAdStorageLike;
  adapter?: RewardedAdAdapter | null;
}

export type RewardedAdFlowMode = 'native_ad' | 'test_modal' | 'limit_reached' | 'error';

export interface RewardedAdRequestResult {
  ok: boolean;
  mode: RewardedAdFlowMode;
  rewarded: boolean;
  countdownSeconds?: number;
  reason?: string;
  status: RewardedAdDailyStatus;
}

let registeredAdapter: RewardedAdAdapter | null = null;

/**
 * EAS Build에서 AdMob(react-native-google-mobile-ads) 등 네이티브 보상형 광고 어댑터를 등록합니다.
 */
export function registerRewardedAdAdapter(adapter: RewardedAdAdapter | null): void {
  registeredAdapter = adapter;
}

export function getRegisteredRewardedAdAdapter(): RewardedAdAdapter | null {
  return registeredAdapter;
}

export function getLocalDateKey(inputDate?: Date): string {
  const d = inputDate instanceof Date && !isNaN(inputDate.getTime()) ? inputDate : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildUsageStorageKey(dateKey: string, familyKey?: string): string {
  const safeScope = (familyKey || 'default').trim() || 'default';
  return `${STORAGE_KEY_PREFIX}${safeScope}_${dateKey}`;
}

function getStorage(deps?: RewardedAdDeps): RewardedAdStorageLike {
  return deps?.storage || AsyncStorage;
}

/**
 * 오늘 남은 무료 보상형 광고 시청 횟수를 조회합니다.
 */
export async function getRewardedAdDailyStatus(
  options: RewardedAdRequestOptions = {},
  deps?: RewardedAdDeps
): Promise<RewardedAdDailyStatus> {
  const dateKey = getLocalDateKey(options.now);
  const storageKey = buildUsageStorageKey(dateKey, options.familyKey);
  const storage = getStorage(deps);

  let usedCount = 0;
  try {
    const raw = await storage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      const count = Number(parsed?.usedCount ?? parsed);
      if (Number.isFinite(count) && count > 0) {
        usedCount = Math.min(DAILY_REWARDED_AD_LIMIT, Math.floor(count));
      }
    }
  } catch (_) {
    usedCount = 0;
  }

  const remainingCount = Math.max(0, DAILY_REWARDED_AD_LIMIT - usedCount);
  return {
    dateKey,
    usedCount,
    remainingCount,
    limit: DAILY_REWARDED_AD_LIMIT,
    canWatch: remainingCount > 0,
  };
}

/**
 * 보상형 광고 시청 완료 시 일일 무료 횟수를 1회 차감 저장합니다.
 */
export async function consumeRewardedAdQuota(
  options: RewardedAdRequestOptions = {},
  deps?: RewardedAdDeps
): Promise<{ consumed: boolean; status: RewardedAdDailyStatus }> {
  const current = await getRewardedAdDailyStatus(options, deps);
  if (!current.canWatch) {
    return { consumed: false, status: current };
  }

  const nextUsed = Math.min(DAILY_REWARDED_AD_LIMIT, current.usedCount + 1);
  const storageKey = buildUsageStorageKey(current.dateKey, options.familyKey);
  const storage = getStorage(deps);

  try {
    await storage.setItem(
      storageKey,
      JSON.stringify({
        dateKey: current.dateKey,
        usedCount: nextUsed,
        updatedAt: (options.now || new Date()).toISOString(),
      })
    );
  } catch (_) {}

  const remainingCount = Math.max(0, DAILY_REWARDED_AD_LIMIT - nextUsed);
  return {
    consumed: true,
    status: {
      dateKey: current.dateKey,
      usedCount: nextUsed,
      remainingCount,
      limit: DAILY_REWARDED_AD_LIMIT,
      canWatch: remainingCount > 0,
    },
  };
}

/**
 * 보상형 광고 요청 진입점:
 * 1) 일일 2회 한도 초과 시 즉시 차단
 * 2) AdMob 네이티브 어댑터가 등록되어 있고 가용하면 네이티브 광고 실행
 * 3) Expo Go / 웹에서는 3초 카운트다운 테스트 모달 모드 반환
 */
export async function requestRewardedAd(
  options: RewardedAdRequestOptions = {},
  deps?: RewardedAdDeps
): Promise<RewardedAdRequestResult> {
  const status = await getRewardedAdDailyStatus(options, deps);
  if (!status.canWatch) {
    return {
      ok: false,
      mode: 'limit_reached',
      rewarded: false,
      reason: `오늘 무료 광고 시청 횟수(${DAILY_REWARDED_AD_LIMIT}회)를 모두 사용했어요. 내일 다시 이용하거나 포인트로 만들 수 있어요.`,
      status,
    };
  }

  const activeAdapter = deps?.adapter !== undefined ? deps.adapter : registeredAdapter;
  if (activeAdapter && activeAdapter.isAvailable()) {
    try {
      const adResult = await activeAdapter.showRewardedAd(options);
      if (adResult.rewarded) {
        const consumed = await consumeRewardedAdQuota(options, deps);
        return {
          ok: true,
          mode: 'native_ad',
          rewarded: true,
          status: consumed.status,
        };
      }
      return {
        ok: false,
        mode: 'native_ad',
        rewarded: false,
        reason: adResult.error || '광고를 끝까지 시청해야 무료 해금이 적용돼요.',
        status,
      };
    } catch (err: any) {
      return {
        ok: false,
        mode: 'error',
        rewarded: false,
        reason: err?.message || '광고를 불러오는 중 오류가 발생했어요.',
        status,
      };
    }
  }

  return {
    ok: true,
    mode: 'test_modal',
    rewarded: false,
    countdownSeconds: TEST_AD_COUNTDOWN_SECONDS,
    status,
  };
}

/**
 * 테스트 보상형 광고 모달(3초 카운트다운) 완료 시 호출해 일일 쿼터를 확정합니다.
 */
export async function completeTestRewardedAd(
  options: RewardedAdRequestOptions = {},
  deps?: RewardedAdDeps
): Promise<RewardedAdRequestResult> {
  const consumed = await consumeRewardedAdQuota(options, deps);
  if (!consumed.consumed) {
    return {
      ok: false,
      mode: 'limit_reached',
      rewarded: false,
      reason: `오늘 무료 광고 시청 횟수(${DAILY_REWARDED_AD_LIMIT}회)를 모두 사용했어요.`,
      status: consumed.status,
    };
  }
  return {
    ok: true,
    mode: 'test_modal',
    rewarded: true,
    status: consumed.status,
  };
}
