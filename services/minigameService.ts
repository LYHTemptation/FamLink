/**
 * FamLink 미니게임 주간 가족 랭킹 보드 & 신기록 판정 서비스 (TypeScript)
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';

export type MinigameType = 'bubble_merge' | 'fruit_slice';

export interface WeeklyRankEntry {
  userId: string;
  userName: string;
  userAvatar?: string | null;
  bestScore: number;
  rank: number;
}

export interface SubmitScoreResult {
  isNewFamilyRecord: boolean;
  isNewPersonalBest: boolean;
  myRank: number;
  previousFamilyBest: number;
  leaderboard: WeeklyRankEntry[];
}

/**
 * 현재 날짜 기준 ISO 주간 키 반환 (예: '2026-W51', 매주 월요일 리셋)
 */
export function getCurrentWeekKey(now: Date = new Date()): string {
  const date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

const getCacheKey = (familyId: string, gameType: MinigameType, weekKey: string) =>
  `@famlink_minigame_rank_${familyId}_${gameType}_${weekKey}`;

function aggregateLeaderboard(rows: any[]): WeeklyRankEntry[] {
  const bestByUser = new Map<string, { userId: string; userName: string; userAvatar?: string | null; bestScore: number }>();

  for (const row of rows) {
    const uid = String(row.user_id || row.userId || '');
    if (!uid) continue;
    const score = Number(row.score ?? row.bestScore ?? 0);
    const prev = bestByUser.get(uid);
    if (!prev || score > prev.bestScore) {
      bestByUser.set(uid, {
        userId: uid,
        userName: String(row.user_name || row.userName || '가족'),
        userAvatar: row.user_avatar ?? row.userAvatar ?? null,
        bestScore: score,
      });
    }
  }

  return Array.from(bestByUser.values())
    .sort((a, b) => b.bestScore - a.bestScore)
    .map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
    }));
}

/**
 * 이번 주 우리 가족 미니게임 주간 랭킹 조회 (캐시 + Supabase 동기화)
 */
export async function fetchWeeklyFamilyLeaderboard(
  familyId: string,
  gameType: MinigameType
): Promise<WeeklyRankEntry[]> {
  const weekKey = getCurrentWeekKey();
  const cacheKey = getCacheKey(familyId || 'local', gameType, weekKey);

  if (familyId && familyId !== 'default-family') {
    try {
      const { data, error } = await supabase
        .from('minigame_scores')
        .select('user_id, user_name, user_avatar, score')
        .eq('family_id', familyId)
        .eq('game_type', gameType)
        .eq('week_key', weekKey)
        .order('score', { ascending: false })
        .limit(100);

      if (!error && Array.isArray(data)) {
        const board = aggregateLeaderboard(data);
        AsyncStorage.setItem(cacheKey, JSON.stringify(board)).catch(() => {});
        return board;
      }
    } catch (_) {}
  }

  try {
    const cached = await AsyncStorage.getItem(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return [];
}

/**
 * 미니게임 점수 저장 및 이번 주 가족 1등 신기록 여부 판정
 */
export async function submitMinigameScore(params: {
  familyId?: string | null;
  userId?: string | null;
  userName: string;
  userAvatar?: string | null;
  gameType: MinigameType;
  score: number;
}): Promise<SubmitScoreResult> {
  const { familyId, userId, userName, userAvatar, gameType, score } = params;
  const safeFamilyId = familyId || 'local';
  const safeUserId = userId || `guest-${userName}`;
  const weekKey = getCurrentWeekKey();
  const cacheKey = getCacheKey(safeFamilyId, gameType, weekKey);

  const prevBoard = await fetchWeeklyFamilyLeaderboard(safeFamilyId, gameType);
  const previousFamilyBest = prevBoard.length > 0 ? prevBoard[0].bestScore : 0;
  const prevMine = prevBoard.find((e) => e.userId === safeUserId)?.bestScore || 0;

  const isNewPersonalBest = score > 0 && score > prevMine;
  const isNewFamilyRecord = score > 0 && score > previousFamilyBest;

  if (familyId && familyId !== 'default-family' && userId && score > 0) {
    try {
      await supabase.from('minigame_scores').insert({
        family_id: familyId,
        user_id: userId,
        user_name: userName,
        user_avatar: userAvatar || null,
        game_type: gameType,
        score,
        week_key: weekKey,
      });
    } catch (_) {}
  }

  const mergedRows = [
    ...prevBoard.map((e) => ({
      user_id: e.userId,
      user_name: e.userName,
      user_avatar: e.userAvatar,
      score: e.bestScore,
    })),
    ...(score > 0
      ? [{ user_id: safeUserId, user_name: userName, user_avatar: userAvatar, score }]
      : []),
  ];

  const nextBoard = aggregateLeaderboard(mergedRows);
  AsyncStorage.setItem(cacheKey, JSON.stringify(nextBoard)).catch(() => {});

  const myRank = nextBoard.find((e) => e.userId === safeUserId)?.rank || nextBoard.length;

  return {
    isNewFamilyRecord,
    isNewPersonalBest,
    myRank,
    previousFamilyBest,
    leaderboard: nextBoard,
  };
}
