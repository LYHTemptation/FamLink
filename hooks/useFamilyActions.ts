import { useRef, useEffect, useCallback } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { supabase, isSupabaseReady } from '../lib/supabase';
import { getRequiredExpForLevel, getEvolutionStage } from '../lib/petmongEvolution';
import { parsePhotobookOrderData } from '../utils/messageHelpers';
import { formatFeedNotificationPreview } from '../components/feed/feedTimelineHelpers';
import { stripEmojis } from '../utils/topics';
import { isValidCalendarDate, isValidUuid } from '../utils/dateValidation';
import { withKoreanParticle } from '../utils/koreanParticles';
import { showError } from '../utils/errorHandler';
import { sendExpoPushNotification } from '../utils/notifications';
import {
  INITIAL_MOCK_SHOPPING,
  INITIAL_MOCK_POINT_HISTORY,
  INITIAL_MOCK_DATA,
  getTodayString,
} from '../components/app/appConstants';
import { uploadChatAttachmentToStorage } from '../services/familyDataService';
import {
  adjustFamilyPointsWithFallback,
  awardPetmongExpWithFallback,
  toggleMessageReactionWithFallback,
  markMessagesReadWithFallback,
} from '../services/atomicRpcService';
import type {
  FamilyMember,
  UserProfile,
  ChatMessage,
  CalendarEvent,
  ShoppingItem,
  PetmongCharacter,
  PetmongVitals,
  PointHistoryItem,
} from '../types/domain';
import type { PetmongOptimisticGuard, SmallTalkUiState } from './useFamilyRealtimeSync';
import { useStableCallback } from './useStableCallback';

export interface UseFamilyActionsOptions {
  session: Session | null;
  profile: UserProfile | null;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  currentUser: string;
  familyMembersList: FamilyMember[];
  setFamilyMembersList: React.Dispatch<React.SetStateAction<FamilyMember[]>>;
  points: number;
  setPoints: React.Dispatch<React.SetStateAction<number>>;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  events: CalendarEvent[];
  setEvents: React.Dispatch<React.SetStateAction<CalendarEvent[]>>;
  shoppingItems: ShoppingItem[];
  setShoppingItems: React.Dispatch<React.SetStateAction<ShoppingItem[]>>;
  pointHistory: PointHistoryItem[];
  setPointHistory: React.Dispatch<React.SetStateAction<PointHistoryItem[]>>;
  petmongCharacters: PetmongCharacter[];
  setPetmongCharacters: React.Dispatch<React.SetStateAction<PetmongCharacter[]>>;
  setPetVitals: React.Dispatch<React.SetStateAction<PetmongVitals>>;
  smallTalk: SmallTalkUiState;
  setSmallTalk: React.Dispatch<React.SetStateAction<SmallTalkUiState>>;
  setCelebrationVisible: React.Dispatch<React.SetStateAction<boolean>>;
  petmongOptimisticGuardRef: React.MutableRefObject<PetmongOptimisticGuard | null>;
  saveLocalState: (
    updatedPoints: number,
    updatedMessages: ChatMessage[],
    updatedEvents: CalendarEvent[],
    updatedSmallTalk: any,
    updatedShopping?: ShoppingItem[],
    updatedHistory?: PointHistoryItem[]
  ) => Promise<void>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useFamilyActions({
  session,
  profile,
  setProfile,
  currentUser,
  familyMembersList,
  setFamilyMembersList,
  points,
  setPoints,
  messages,
  setMessages,
  events,
  setEvents,
  shoppingItems,
  setShoppingItems,
  pointHistory,
  setPointHistory,
  petmongCharacters,
  setPetmongCharacters,
  setPetVitals,
  smallTalk,
  setSmallTalk,
  setCelebrationVisible,
  petmongOptimisticGuardRef,
  saveLocalState,
}: UseFamilyActionsOptions) {
  const vitalsSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const petmongCharactersRef = useRef<PetmongCharacter[]>(petmongCharacters);
  petmongCharactersRef.current = petmongCharacters;
  const smallTalkSubmittingRef = useRef<boolean>(false);
  const smallTalkAwardedKeysRef = useRef<Set<string>>(new Set());

  // 언마운트 및 가족 전환/로그아웃 시 반려몽 생체 게이지 디바운스 타이머 클린업 보장
  useEffect(() => {
    smallTalkAwardedKeysRef.current.clear();
    return () => {
      if (vitalsSyncTimerRef.current) {
        clearTimeout(vitalsSyncTimerRef.current);
        vitalsSyncTimerRef.current = null;
      }
    };
  }, [profile?.family_id]);

  const notifyFamilyMembers = async (
    title: string,
    body: string,
    targetScreen: string = 'chat'
  ) => {
    if (!isSupabaseReady || !profile?.family_id || !session?.user?.id) return;
    try {
      const { data: members } = await supabase
        .from('profiles')
        .select('push_token')
        .eq('family_id', profile.family_id)
        .neq('id', session.user.id);

      if (members && members.length > 0) {
        members.forEach((m) => {
          if (m.push_token) {
            sendExpoPushNotification(m.push_token, title, body, { screen: targetScreen });
          }
        });
      }
    } catch (e) {
      console.log('Push notification send error:', e);
    }
  };

  const logPointTransaction = async (
    type: string,
    amount: number,
    title: string,
    newBalance: number,
    category: string = 'etc',
    options?: { skipRemoteInsert?: boolean }
  ) => {
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const actorName =
      profile?.name || familyMembersList.find((m) => m.id === currentUser)?.name || '가족';

    const newTx = {
      id: `ph-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      type, // 'earn' or 'spend'
      amount,
      balance: newBalance,
      title,
      category,
      date: dateStr,
      user: actorName,
    };

    setPointHistory((prev) => {
      const updated = [newTx, ...prev];
      saveLocalState(newBalance, messages, events, smallTalk, shoppingItems, updated);
      return updated;
    });

    // 원자적 RPC 내부에서 이미 point_transactions를 기록한 경우 중복 INSERT 방지
    if (!options?.skipRemoteInsert && isSupabaseReady && profile?.family_id) {
      Promise.resolve(
        supabase.from('point_transactions').insert({
          family_id: profile.family_id,
          user_id: profile.id || session?.user?.id || null,
          user_name: actorName,
          tx_type: type,
          amount,
          balance_after: newBalance,
          title,
          category,
        })
      ).catch(() => {});
    }
  };

  // Petmong Vitals & EXP Actions
  const handleUpdatePetVitals = (updater: any) => {
    setPetVitals((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      const familyId = profile?.family_id;
      if (familyId) {
        AsyncStorage.setItem(`@famlink_game_vitals_${familyId}`, JSON.stringify(next)).catch(
          () => {}
        );

        // 디바운스(1.2초) 적용하여 과도한 DB Insert 방지 및 최신 상태 확정 저장
        if (vitalsSyncTimerRef.current) clearTimeout(vitalsSyncTimerRef.current);
        vitalsSyncTimerRef.current = setTimeout(async () => {
          vitalsSyncTimerRef.current = null;
          try {
            const latestChars = petmongCharactersRef.current;
            const charId = latestChars.length > 0 ? latestChars[0].id : null;
            if (charId && isSupabaseReady) {
              await supabase.from('petmong_activities').insert({
                family_id: familyId,
                actor_id: charId,
                action_type: `VITALS_UPDATE:${JSON.stringify(next)}__by__${profile?.name || currentUser}`,
              });
            }
          } catch (e) {
            console.log('Error syncing vitals to DB:', e);
          }
        }, 1200);
      }
      return next;
    });
  };

  const handleAwardPetmongExp = async (
    _targetUserId: any,
    expGain: number = 20,
    reason: string = ''
  ) => {
    // 1가족 1반려몽: 온 가족이 함께 키우는 대표 반려몽에 경험치 합산
    const targetChar = petmongCharacters.length > 0 ? petmongCharacters[0] : null;
    if (!targetChar) return;

    const guard = petmongOptimisticGuardRef.current;
    const useGuard =
      guard &&
      guard.id === targetChar.id &&
      Date.now() - guard.updatedAt < 8000 &&
      (guard.level > (targetChar.level || 1) ||
        (guard.level === (targetChar.level || 1) && guard.exp > (targetChar.exp || 0)));

    const baseExp = useGuard ? guard.exp : targetChar.exp || 0;
    const baseLevel = useGuard ? guard.level : targetChar.level || 1;

    let newExp = baseExp + expGain;
    let newLevel = baseLevel;
    const oldLevel = newLevel;
    let leveledUp = false;

    // 4개월(14,000 EXP) 밸런스 공식 적용
    let reqExp = getRequiredExpForLevel(newLevel);
    while (newExp >= reqExp) {
      newExp -= reqExp;
      newLevel += 1;
      leveledUp = true;
      reqExp = getRequiredExpForLevel(newLevel);
    }

    if (targetChar.id) {
      petmongOptimisticGuardRef.current = {
        id: targetChar.id,
        level: newLevel,
        exp: newExp,
        updatedAt: Date.now(),
      };
    }

    const updatedChar = { ...targetChar, exp: newExp, level: newLevel };

    setPetmongCharacters((prev) =>
      prev.map((c) => (c.id === targetChar.id ? updatedChar : c))
    );

    let finalLevel = newLevel;
    let finalExp = newExp;
    let finalOldLevel = oldLevel;
    let finalLeveledUp = leveledUp;

    if (isSupabaseReady && targetChar.id) {
      try {
        const expRes = await awardPetmongExpWithFallback(supabase, {
          characterId: targetChar.id,
          familyId: profile?.family_id || null,
          expGain,
          reason,
          fallbackLevel: newLevel,
          fallbackExp: newExp,
          fallbackOldLevel: oldLevel,
        });

        if (expRes.ok && expRes.usedRpc) {
          finalLevel = expRes.newLevel;
          finalExp = expRes.newExp;
          finalOldLevel = expRes.oldLevel;
          finalLeveledUp = expRes.leveledUp;

          petmongOptimisticGuardRef.current = {
            id: targetChar.id,
            level: finalLevel,
            exp: finalExp,
            updatedAt: Date.now(),
          };
          setPetmongCharacters((prev) =>
            prev.map((c) =>
              c.id === targetChar.id ? { ...c, exp: finalExp, level: finalLevel } : c
            )
          );
        } else if (!expRes.ok) {
          // DB 저장 실패 시 낙관적 경험치/레벨업 롤백 및 거짓 축하 알림 차단
          petmongOptimisticGuardRef.current = null;
          finalLeveledUp = false;
          setPetmongCharacters((prev) =>
            prev.map((c) => (c.id === targetChar.id ? targetChar : c))
          );
        }
      } catch (err) {
        console.log('Error updating petmong exp:', err);
        petmongOptimisticGuardRef.current = null;
        finalLeveledUp = false;
        setPetmongCharacters((prev) =>
          prev.map((c) => (c.id === targetChar.id ? targetChar : c))
        );
      }
    }

    if (finalLeveledUp) {
      const oldStage = getEvolutionStage(finalOldLevel);
      const newStage = getEvolutionStage(finalLevel);
      if (newStage.stage > oldStage.stage) {
        Alert.alert(
          '✨ 축하합니다! 우리 반려몽 진화! ✨',
          `우리 가족의 수호 반려몽 ${withKoreanParticle(targetChar.name, '이/가')} [${newStage.stageTitle}] 단계로 멋지게 진화했습니다! 온 가족의 사랑이 결실을 맺었어요! 🐾💖`
        );
      } else {
        Alert.alert(
          '🎊 우리 가족 반려몽 레벨업! 🎊',
          `우리 가족의 수호 반려몽 ${targetChar.name}의 레벨이 Lv.${finalLevel}로 올랐습니다! 다음 성장까지 함께 힘내요! 🌱`
        );
      }
    }
  };

  // Profile & Mood Actions
  const handleUpdateMood = async (moodEmoji: string, statusTextStr: string = '') => {
    if (isSupabaseReady && profile) {
      try {
        const { error } = await supabase
          .from('profiles')
          .update({ mood: moodEmoji, status_text: statusTextStr })
          .eq('id', profile.id);
        if (error) throw error;
        setProfile({ ...profile, mood: moodEmoji, status_text: statusTextStr });
        setFamilyMembersList((prev) =>
          prev.map((m) =>
            m.id === profile.id ? { ...m, mood: moodEmoji, status_text: statusTextStr } : m
          )
        );
      } catch (e) {
        showError(e, '기분 업데이트에 실패했습니다.');
      }
    } else {
      const updatedProfile = { ...profile, mood: moodEmoji, status_text: statusTextStr } as any;
      setProfile(updatedProfile);
      const myIdentifier = profile?.id || currentUser;
      const updatedMembers = familyMembersList.map((m) =>
        m.id === myIdentifier || (m.role === myIdentifier && !m.id)
          ? { ...m, mood: moodEmoji, status_text: statusTextStr }
          : m
      );
      setFamilyMembersList(updatedMembers);
    }
  };

  const handleUpdateProfile = async (updates: any) => {
    if (isSupabaseReady && profile) {
      try {
        const { error } = await supabase
          .from('profiles')
          .update(updates)
          .eq('id', profile.id);
        if (error) throw error;
        const updatedProfile = { ...profile, ...updates };
        setProfile(updatedProfile);
        setFamilyMembersList((prev) =>
          prev.map((m) => (m.id === profile.id ? { ...m, ...updates } : m))
        );
        Alert.alert('프로필 저장 완료 ✨', '프로필 정보가 성공적으로 변경되었습니다!');
      } catch (e) {
        showError(e, '프로필 업데이트에 실패했습니다.');
      }
    } else {
      const updatedProfile = { ...profile, ...updates } as any;
      setProfile(updatedProfile);
      const myIdentifier = profile?.id || currentUser;
      const updatedMembers = familyMembersList.map((m) =>
        m.id === myIdentifier || (m.role === myIdentifier && !m.id) ? { ...m, ...updates } : m
      );
      setFamilyMembersList(updatedMembers);
      Alert.alert('프로필 저장 완료 ✨', '프로필 정보가 변경되었습니다.');
    }
  };

  // Shopping / Chores Actions
  const handleAddItem = async (itemData: any) => {
    const nowIso = new Date().toISOString();
    const repType = itemData.repeat_type || 'none';
    const tempId = `chore-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
    const newItem = {
      id: tempId,
      title: itemData.title,
      assignee: itemData.assignee || '가족 전체',
      category: itemData.category || '기타',
      points: itemData.points || 20,
      repeat_type: repType,
      is_completed: false,
      completed_by: null,
      points_earned: false,
      created_at: nowIso,
    };

    // 🚀 Optimistic Instant UI Update (0ms delay)
    const updated = [newItem, ...shoppingItems];
    setShoppingItems(updated);

    if (isSupabaseReady && profile?.family_id && session?.user?.id) {
      try {
        const corePayload = {
          family_id: profile.family_id,
          profile_id: session.user.id,
          title: itemData.title,
          assignee: itemData.assignee || '가족 전체',
        };

        // 1. Try full insert with extra columns
        let { data, error } = await supabase
          .from('shopping_items')
          .insert({
            ...corePayload,
            category: itemData.category || '기타',
            points: itemData.points || 20,
            repeat_type: repType,
          })
          .select();

        // 2. Fallback to guaranteed core schema columns if custom columns don't exist
        if (error) {
          console.warn(
            'Initial insert with extra columns failed, falling back to core columns:',
            error.message
          );
          const retry = await supabase
            .from('shopping_items')
            .insert(corePayload)
            .select();
          data = retry.data;
          error = retry.error;
        }

        if (error) throw error;

        if (data && data.length > 0) {
          const dbRow = data[0];
          setShoppingItems((prev) =>
            prev.map((i) =>
              i.id === tempId
                ? {
                    ...dbRow,
                    category: itemData.category || dbRow.category || '기타',
                    points: itemData.points || dbRow.points || 20,
                    repeat_type: repType,
                  }
                : i
            )
          );
        }
      } catch (e: any) {
        console.warn('Supabase chore insert notice:', e?.message || e);
        // Persist locally if network/db issue occurs so user's chore is never lost
        saveLocalState(points, messages, events, smallTalk, updated, pointHistory);
      }
    } else {
      saveLocalState(points, messages, events, smallTalk, updated, pointHistory);
    }
  };

  const handleToggleItem = async (item: any, isCompleted?: boolean) => {
    if (!item) return;
    const targetCompleted = typeof isCompleted === 'boolean' ? isCompleted : !item.is_completed;
    const completedByStr = targetCompleted ? (profile ? profile.name : currentUser) : null;
    const todayStr = getTodayString();

    let newPoints = points;
    let willEarnPoints = false;
    const itemPoints = item.points || 20;

    if (targetCompleted) {
      if (item.points_earned) {
        // 🔒 어뷰징 방지 1: 이미 보상이 지급된 집안일을 체크 해제 후 재체크한 경우
        Alert.alert('완료 처리 됨 ✅', '이미 포인트가 지급된 집안일입니다. (상태만 완료로 변경)');
      } else {
        // 🔒 어뷰징 방지 2: 일일 집안일 포인트 한도 계산 (1일 최대 3건 or 60P)
        const DAILY_MAX_CHORES = 3;
        const DAILY_MAX_POINTS = 60;

        const todayEarnedList = shoppingItems.filter(
          (i) =>
            i.points_earned &&
            (i.completed_date === todayStr ||
              (i.completed_at && i.completed_at.startsWith(todayStr)))
        );
        const todayEarnedCount = todayEarnedList.length;
        const todayEarnedPoints = todayEarnedList.reduce((sum, i) => sum + (i.points || 20), 0);

        if (todayEarnedCount < DAILY_MAX_CHORES && todayEarnedPoints < DAILY_MAX_POINTS) {
          newPoints += itemPoints;
          willEarnPoints = true;
          Alert.alert(
            '집안일 완료 🎉',
            `+${itemPoints} 가족 포인트를 획득했어요!\n(오늘 달성: ${todayEarnedCount + 1}/${DAILY_MAX_CHORES}건, 총 ${todayEarnedPoints + itemPoints}/${DAILY_MAX_POINTS}P)`
          );
        } else {
          // 일일 상한선 도달 시
          Alert.alert(
            '집안일 완료 ✅',
            `오늘의 집안일 포인트 한도(하루 ${DAILY_MAX_CHORES}건 / 최대 ${DAILY_MAX_POINTS}P)를 모두 채웠습니다!`
          );
        }
      }
    }

    const nowIso = new Date().toISOString();
    const finalPointsEarned = targetCompleted ? true : item.points_earned;
    const finalCompletedDate = targetCompleted ? item.completed_date || todayStr : null;
    const finalCompletedAt = targetCompleted ? item.completed_at || nowIso : null;

    const localItemUpdate = {
      is_completed: targetCompleted,
      completed_by: completedByStr,
      points_earned: finalPointsEarned,
      completed_date: finalCompletedDate,
      completed_at: finalCompletedAt,
    };

    // Optimistic local state update
    const updated = shoppingItems.map((i) =>
      i.id === item.id ? { ...i, ...localItemUpdate } : i
    );
    setShoppingItems(updated);
    if (willEarnPoints) setPoints(newPoints);

    const isUuid = UUID_REGEX.test(item.id);

    if (isSupabaseReady && isUuid) {
      try {
        const dbPayload = {
          is_completed: targetCompleted,
          completed_by: completedByStr,
          completed_at: finalCompletedAt,
          points_earned: finalPointsEarned,
          completed_date: finalCompletedDate,
        };

        const { error } = await supabase
          .from('shopping_items')
          .update(dbPayload)
          .eq('id', item.id);

        if (error) throw error;

        if (willEarnPoints && profile?.family_id) {
          const actorName =
            profile?.name || familyMembersList.find((m) => m.id === currentUser)?.name || '가족';
          const ptRes = await adjustFamilyPointsWithFallback(supabase, {
            familyId: profile.family_id,
            delta: itemPoints,
            title: `함께/집안일 완료 (${item.title})`,
            category: 'quest',
            txType: 'earn',
            userId: profile.id || session?.user?.id || null,
            userName: actorName,
            fallbackCurrentBalance: points,
          });
          if (ptRes.ok) {
            setPoints(ptRes.newBalance);
            logPointTransaction(
              'earn',
              itemPoints,
              `함께/집안일 완료 (${item.title})`,
              ptRes.newBalance,
              'quest',
              { skipRemoteInsert: true }
            );
          } else {
            setPoints(points);
          }
        }
      } catch (e) {
        console.error('Toggle shopping item error:', e);
      }
    } else {
      if (willEarnPoints) {
        logPointTransaction(
          'earn',
          itemPoints,
          `함께/집안일 완료 (${item.title})`,
          newPoints,
          'quest'
        );
      }
      saveLocalState(newPoints, messages, events, smallTalk, updated, pointHistory);
    }
  };

  const handleDeleteItem = async (id: string | number) => {
    const updated = shoppingItems.filter((i) => i.id !== id);
    setShoppingItems(updated);

    const isUuid = typeof id === 'string' && UUID_REGEX.test(id);

    if (isSupabaseReady && isUuid) {
      try {
        const { error } = await supabase.from('shopping_items').delete().eq('id', id);
        if (error) throw error;
      } catch (e) {
        console.error('Delete shopping item error:', e);
      }
    } else {
      saveLocalState(points, messages, events, smallTalk, updated);
    }
  };

  const handleClearCompletedItems = async () => {
    // Only delete one-time completed items; recurring items stay preserved in the routine
    const itemsToDelete = shoppingItems.filter(
      (i) => i.is_completed && (!i.repeat_type || i.repeat_type === 'none')
    );
    const completedIds = itemsToDelete.map((i) => i.id);

    if (completedIds.length === 0) {
      Alert.alert(
        '알림',
        '삭제할 1회성 완료 항목이 없습니다.\n매일/반복 할 일은 일일 루틴 유지를 위해 목록에 보존됩니다.'
      );
      return;
    }

    const updated = shoppingItems.filter((i) => !completedIds.includes(i.id));
    setShoppingItems(updated);

    if (isSupabaseReady) {
      try {
        const uuidList = completedIds.filter((id) => UUID_REGEX.test(id));
        if (uuidList.length > 0) {
          const { error } = await supabase
            .from('shopping_items')
            .delete()
            .in('id', uuidList);
          if (error) throw error;
        }
      } catch (e) {
        console.error('Clear completed shopping items error:', e);
      }
    } else {
      saveLocalState(points, messages, events, smallTalk, updated);
    }
  };

  const handleToggleRepeat = async (item: any) => {
    const nextType = item.repeat_type === 'daily' ? 'none' : 'daily';
    const updated = shoppingItems.map((i) =>
      i.id === item.id ? { ...i, repeat_type: nextType } : i
    );
    setShoppingItems(updated);

    Alert.alert(
      '반복 설정 변경',
      nextType === 'daily'
        ? `'${item.title}' 항목이 [매일 반복]으로 설정되었습니다.\n매일 자정에 새로운 오늘 할 일로 자동 갱신됩니다.`
        : `'${item.title}' 항목의 반복이 해제되어 1회성 항목으로 변경되었습니다.`
    );

    const isUuid = UUID_REGEX.test(item.id);
    if (isSupabaseReady && isUuid) {
      try {
        await supabase
          .from('shopping_items')
          .update({ repeat_type: nextType })
          .eq('id', item.id);
      } catch (err) {
        console.error('Update repeat_type error:', err);
      }
    } else {
      saveLocalState(points, messages, events, smallTalk, updated);
    }
  };

  // Points Actions (원자적 RPC 우선 + SQL 미배포 폴백)
  const handleSyncAtomicPointBalance = (
    newBalance: number,
    txMeta?: { type?: 'earn' | 'spend'; amount: number; reason: string; category?: string }
  ) => {
    const safeBalance = Math.max(0, Number(newBalance) || 0);
    setPoints(safeBalance);
    if (txMeta && txMeta.amount > 0) {
      logPointTransaction(
        txMeta.type || 'spend',
        txMeta.amount,
        txMeta.reason,
        safeBalance,
        txMeta.category || 'photobook',
        { skipRemoteInsert: true }
      );
    }
  };

  const handleDeductPoints = async (
    cost: number,
    reason: string = '포인트 사용'
  ): Promise<boolean> => {
    const safeCost = Math.max(0, Number(cost) || 0);
    if (safeCost === 0) return true;

    if (isSupabaseReady && profile?.family_id) {
      const actorName =
        profile?.name || familyMembersList.find((m) => m.id === currentUser)?.name || '가족';
      const ptRes = await adjustFamilyPointsWithFallback(supabase, {
        familyId: profile.family_id,
        delta: -safeCost,
        title: reason,
        category: 'general',
        txType: 'spend',
        userId: profile.id || session?.user?.id || null,
        userName: actorName,
        allowNegative: false,
        fallbackCurrentBalance: points,
      });

      if (!ptRes.ok) {
        if (ptRes.errorCode === 'INSUFFICIENT_POINTS') {
          Alert.alert('포인트 부족', '보유 가족 포인트가 부족하여 차감할 수 없습니다.');
        }
        return false;
      }

      setPoints(ptRes.newBalance);
      logPointTransaction('spend', safeCost, reason, ptRes.newBalance, 'general', {
        skipRemoteInsert: true,
      });
      return true;
    }

    const newPoints = Math.max(0, points - safeCost);
    setPoints(newPoints);
    logPointTransaction('spend', safeCost, reason, newPoints, 'general');
    return true;
  };

  const handleAwardFamilyPoints = async (
    earnedAmount: number,
    reason: string = '반려몽 행복 수확'
  ): Promise<boolean> => {
    if (earnedAmount <= 0) return false;

    if (isSupabaseReady && profile?.family_id) {
      const actorName =
        profile?.name || familyMembersList.find((m) => m.id === currentUser)?.name || '가족';
      const optimisticPoints = points + earnedAmount;
      setPoints(optimisticPoints);

      const ptRes = await adjustFamilyPointsWithFallback(supabase, {
        familyId: profile.family_id,
        delta: earnedAmount,
        title: reason,
        category: 'petmong',
        txType: 'earn',
        userId: profile.id || session?.user?.id || null,
        userName: actorName,
        fallbackCurrentBalance: points,
      });

      if (!ptRes.ok) {
        setPoints(points);
        return false;
      }

      setPoints(ptRes.newBalance);
      logPointTransaction('earn', earnedAmount, reason, ptRes.newBalance, 'petmong', {
        skipRemoteInsert: true,
      });
      return true;
    }

    const newPoints = points + earnedAmount;
    setPoints(newPoints);
    logPointTransaction('earn', earnedAmount, reason, newPoints, 'petmong');
    saveLocalState(newPoints, messages, events, smallTalk, shoppingItems, pointHistory);
    return true;
  };

  // Chat Messaging Actions (Optimistic 0ms UI Rendering + Background Sync)
  const handleSendMessage = async (messageData: any) => {
    const now = new Date();
    const isPm = now.getHours() >= 12;
    const hours = now.getHours() % 12 || 12;
    const minutes = now.getMinutes() < 10 ? `0${now.getMinutes()}` : now.getMinutes();
    const timestamp = `${isPm ? '오후' : '오전'} ${hours}:${minutes}`;

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const optimisticMsg: ChatMessage = {
      id: tempId,
      sender: profile?.role || currentUser,
      profile_id: session?.user?.id || profile?.id || undefined,
      senderObj: profile
        ? {
            id: profile.id,
            name: profile.name,
            avatar: profile.avatar,
            color: profile.color,
          }
        : undefined,
      senderName: profile?.name || null,
      text:
        typeof messageData.text === 'string'
          ? messageData.text
          : typeof messageData.text === 'object' && messageData.text !== null
            ? JSON.stringify(messageData.text)
            : String(messageData.text || ''),
      image: messageData.image || null,
      image_url: messageData.image || null,
      room_id: messageData.roomId || 'family-group',
      timestamp,
      created_at: now.toISOString(),
      readBy: [profile?.id || currentUser],
      isSending: true,
    };

    // 🚀 Optimistic Instant Render: message appears in UI immediately (0ms delay)
    setMessages((prev) => [...prev, optimisticMsg]);

    if (isSupabaseReady && profile?.family_id && session?.user?.id) {
      try {
        let imageUrl = null;

        if (messageData.image) {
          imageUrl = await uploadChatAttachmentToStorage(
            profile.family_id,
            messageData.image,
            'photo.jpg',
            'image/jpeg'
          );
        }

        const { data: insertedData, error } = await supabase
          .from('messages')
          .insert({
            family_id: profile.family_id,
            profile_id: session.user.id,
            text: messageData.text || '',
            image_url: imageUrl,
            room_id: messageData.roomId || 'family-group',
            read_by: [profile.id],
          })
          .select()
          .single();

        if (error) throw error;

        // Reconcile optimistic message with real server record (deduplicate if Realtime INSERT arrived first)
        if (insertedData) {
          setMessages((prev) => {
            const alreadyInsertedByRealtime = prev.some((m) => m.id === insertedData.id);
            if (alreadyInsertedByRealtime) {
              return prev.filter((m) => m.id !== tempId);
            }
            return prev.map((m) =>
              m.id === tempId
                ? {
                    ...m,
                    id: insertedData.id,
                    image: insertedData.image_url || m.image,
                    image_url: insertedData.image_url || m.image_url,
                    isSending: false,
                  }
                : m
            );
          });
        }

        const isDirect = messageData.roomId?.startsWith('direct-');
        const notifTitle = isDirect
          ? `${profile ? profile.name : currentUser}님의 1:1 메시지 💬`
          : '가족 피드';
        const notifBodyPreview = formatFeedNotificationPreview(
          messageData.text,
          Boolean(messageData.image)
        );
        notifyFamilyMembers(
          notifTitle,
          `${profile ? profile.name : currentUser}: ${notifBodyPreview}`,
          'chat'
        );
      } catch (e) {
        // Rollback optimistic message if failed
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        showError(
          e,
          '메시지 전송에 실패했습니다. 사진 크기가 너무 크거나 네트워크 문제가 발생했을 수 있습니다.'
        );
      }
    } else {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, isSending: false } : m)));
      saveLocalState(points, [...messages, { ...optimisticMsg, isSending: false }], events, smallTalk);
    }
  };

  const handleSendOrderNotice = async (noticePayload: any) => {
    let orderData = {};
    if (typeof noticePayload === 'object' && noticePayload !== null) {
      orderData = noticePayload;
    } else if (typeof noticePayload === 'string') {
      const parsed = parsePhotobookOrderData ? parsePhotobookOrderData(noticePayload) : null;
      if (parsed) {
        orderData = parsed;
      } else {
        orderData = { bookTitle: noticePayload };
      }
    }
    const cardText = `[포토북카드] ${JSON.stringify(orderData)}`;
    await handleSendMessage({
      text: cardText,
      roomId: 'family-group',
    });
  };

  const handleMarkMessagesAsRead = async (roomId?: string) => {
    const targetRoomId = roomId || 'family-group';
    const myId = profile?.id || currentUser;

    const checkRoomMatch = (msgRoom?: string) => {
      const mRoom = msgRoom || 'family-group';
      if (mRoom === targetRoomId) return true;
      if (targetRoomId.startsWith('direct-') && mRoom.startsWith('direct-')) {
        const targetParts = targetRoomId.replace('direct-', '').split('-');
        const msgParts = mRoom.replace('direct-', '').split('-');
        return msgParts.every((p: string) => targetParts.includes(p));
      }
      return false;
    };

    const unreadMsgs = messages.filter((m) => {
      if (!checkRoomMatch(m.room_id)) return false;
      const readList = m.readBy || [];
      const hasRead =
        readList.includes(myId) ||
        (profile?.id && readList.includes(profile.id)) ||
        readList.includes(currentUser);
      return !hasRead;
    });

    if (unreadMsgs.length === 0) return;

    // Immediately update local state for snappy UI
    const updatedMessages = messages.map((m) => {
      if (checkRoomMatch(m.room_id)) {
        const readList = m.readBy || [];
        if (!readList.includes(myId)) {
          return { ...m, readBy: [...readList, myId] };
        }
      }
      return m;
    });
    setMessages(updatedMessages);

    if (isSupabaseReady && profile?.id) {
      try {
        const isUuid = (id: any) => typeof id === 'string' && UUID_REGEX.test(id);
        const targetMsgs = unreadMsgs.filter(
          (msg) =>
            isUuid(msg.id) &&
            !(Array.isArray(msg.readBy) && msg.readBy.includes(profile.id))
        );
        if (targetMsgs.length > 0) {
          await markMessagesReadWithFallback(supabase, {
            messageIds: targetMsgs.map((msg) => String(msg.id)),
            userId: profile.id,
            fallbackRows: targetMsgs.map((msg) => ({
              id: String(msg.id),
              readBy: Array.isArray(msg.readBy) ? msg.readBy : [],
            })),
          });
        }
      } catch (e) {
        console.warn('Failed to update read_by in Supabase:', e);
      }
    } else {
      saveLocalState(points, updatedMessages, events, smallTalk);
    }
  };

  const handleUpdateMessageVote = useCallback(
    async (messageId: any, newText: string) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, text: newText } : m))
      );
      if (isSupabaseReady) {
        try {
          await supabase.from('messages').update({ text: newText }).eq('id', messageId);
        } catch (err) {
          console.warn('Failed to update poll/reaction/edited message:', err);
        }
      }
    },
    [setMessages]
  );

  const handleEditMessage = useCallback(
    async (
      messageId: any,
      nextText: string,
      explicitPreviousText?: string
    ): Promise<boolean> => {
      let previousText: string | undefined = explicitPreviousText;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id === messageId) {
            if (previousText === undefined) {
              previousText = typeof m.text === 'string' ? m.text : '';
            }
            return { ...m, text: nextText };
          }
          return m;
        })
      );

      if (isSupabaseReady && typeof messageId === 'string' && UUID_REGEX.test(messageId)) {
        try {
          const { error } = await supabase
            .from('messages')
            .update({ text: nextText })
            .eq('id', messageId);

          if (error) {
            if (previousText !== undefined) {
              const rollbackText = previousText;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === messageId ? { ...m, text: rollbackText } : m
                )
              );
            }
            Alert.alert('수정 실패', '본인이 작성한 기록만 수정할 수 있어요.');
            return false;
          }
        } catch (err) {
          if (previousText !== undefined) {
            const rollbackText = previousText;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === messageId ? { ...m, text: rollbackText } : m
              )
            );
          }
          Alert.alert('수정 실패', '네트워크 상태를 확인한 뒤 다시 시도해 주세요.');
          return false;
        }
      }

      return true;
    },
    [setMessages]
  );

  const handleToggleMessageReaction = useCallback(
    async (
      messageId: any,
      emoji: string,
      actorName: string,
      optimisticNextText: string,
      explicitPreviousText?: string
    ) => {
      let previousText: string | undefined = explicitPreviousText;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id === messageId) {
            if (previousText === undefined) {
              previousText = typeof m.text === 'string' ? m.text : '';
            }
            return { ...m, text: optimisticNextText };
          }
          return m;
        })
      );

      if (isSupabaseReady && typeof messageId === 'string' && UUID_REGEX.test(messageId)) {
        try {
          const result = await toggleMessageReactionWithFallback(supabase, {
            messageId,
            emoji,
            actorName,
            fallbackNextText: optimisticNextText,
          });
          if (result.ok) {
            if (result.updatedText !== optimisticNextText) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === messageId ? { ...m, text: result.updatedText } : m
                )
              );
            }
          } else {
            if (previousText !== undefined) {
              const rollbackText = previousText;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === messageId ? { ...m, text: rollbackText } : m
                )
              );
            }
            console.warn('Failed to toggle message reaction:', result.errorMessage);
          }
        } catch (err) {
          if (previousText !== undefined) {
            const rollbackText = previousText;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === messageId ? { ...m, text: rollbackText } : m
              )
            );
          }
          console.warn('Failed to toggle message reaction:', err);
        }
      }
    },
    [setMessages]
  );

  const handleDeleteMessage = useCallback(
    async (messageId: any, mode?: string) => {
      if (mode === 'all') {
        // 모두에게서 삭제 (전송 취소)
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  text: '[삭제된 메시지입니다]',
                  image: null,
                  image_url: null,
                }
              : m
          )
        );
        if (isSupabaseReady) {
          try {
            await supabase
              .from('messages')
              .update({ text: '[삭제된 메시지입니다]', image_url: null })
              .eq('id', messageId);
          } catch (err) {
            console.warn('Failed to delete message for all:', err);
          }
        }
      } else {
        // 나에게서만 삭제
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      }
    },
    [setMessages]
  );

  // Calendar Actions
  const handleAddEvent = async (
    eventData: any
  ): Promise<{ added: boolean; duplicate?: boolean; invalidDate?: boolean }> => {
    const normalizedTitle = String(eventData?.title || '').trim();
    const normalizedDate = String(eventData?.date || '').trim();
    const normalizedEndDate = String(eventData?.endDate || eventData?.date || '').trim();
    const normalizedTime = String(eventData?.time || '18:00').trim() || '18:00';
    const normalizedCategory = eventData?.category || '가족';

    if (!normalizedTitle) {
      return { added: false };
    }

    if (!isValidCalendarDate(normalizedDate) || !isValidCalendarDate(normalizedEndDate)) {
      Alert.alert(
        '날짜 확인',
        '존재하지 않는 날짜입니다. 올바른 YYYY-MM-DD 형식의 날짜를 입력해 주세요.\n(예: 2026-08-03)'
      );
      return { added: false, invalidDate: true };
    }

    if (normalizedDate > normalizedEndDate) {
      Alert.alert('날짜 확인', '종료일은 시작일보다 빠를 수 없습니다.');
      return { added: false, invalidDate: true };
    }

    // 채팅 일정 공유 자동 등록과 '캘린더에 바로 등록' 버튼 간 중복 등록 방지
    const isDuplicate = events.some(
      (e) =>
        String(e?.title || '').trim() === normalizedTitle &&
        String(e?.date || '').trim() === normalizedDate &&
        String(e?.endDate || e?.end_date || e?.date || '').trim() === normalizedEndDate &&
        String(e?.time || '18:00').trim() === normalizedTime
    );
    if (isDuplicate) {
      return { added: false, duplicate: true };
    }

    const tempId = `evt-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const newEvent = {
      id: tempId,
      profile_id: session?.user?.id || profile?.id,
      creatorObj: profile,
      creator: profile?.name || profile?.role || currentUser || '나',
      title: normalizedTitle,
      date: normalizedDate,
      endDate: normalizedEndDate,
      time: normalizedTime,
      category: normalizedCategory,
    };

    // 🚀 Optimistic Instant UI Update (0ms delay) - Calendar reflects instantly
    const updated = [...events, newEvent];
    setEvents(updated);

    if (isSupabaseReady && profile?.family_id && session?.user?.id) {
      try {
        const payload: any = {
          family_id: profile.family_id,
          profile_id: session.user.id,
          title: normalizedTitle,
          date: normalizedDate,
          end_date: normalizedEndDate,
          time: normalizedTime,
          category: normalizedCategory,
        };

        let { data, error } = await supabase
          .from('events')
          .insert(payload)
          .select('*, profiles(id, name, avatar, color, role)');

        if (error) {
          // Fallback if end_date column is not present in Supabase DB yet
          if (error.code === 'PGRST204' || (error.message && error.message.includes('end_date'))) {
            delete payload.end_date;
            const retry = await supabase
              .from('events')
              .insert(payload)
              .select('*, profiles(id, name, avatar, color, role)');
            data = retry.data;
            error = retry.error;
          }
        }

        if (error) throw error;

        if (data && data.length > 0) {
          const dbRow = data[0];
          setEvents((prev) =>
            prev.map((e) =>
              e.id === tempId
                ? {
                    id: dbRow.id,
                    profile_id: dbRow.profile_id,
                    creatorObj: dbRow.profiles || profile,
                    title: dbRow.title,
                    date: dbRow.date,
                    endDate: dbRow.end_date || dbRow.date,
                    time: dbRow.time,
                    category: dbRow.category,
                    creator:
                      dbRow.profiles?.name || dbRow.profiles?.role || profile?.name || '가족',
                  }
                : e
            )
          );
        }
      } catch (e: any) {
        console.warn('일정 Supabase 저장 경고 (로컬 유지):', e?.message || e);
        saveLocalState(points, messages, updated, smallTalk);
      }
    } else {
      saveLocalState(points, messages, updated, smallTalk);
    }
    return { added: true, duplicate: false };
  };

  const handleDeleteEvent = async (id: string | number) => {
    const targetId = String(id);
    const prevEvents = events;
    const updated = events.filter((e) => String(e.id) !== targetId);
    setEvents(updated);

    // 임시/로컬 ID(evt-..., 숫자형 목업 ID 등)는 UUID 컬럼 조회 시 400(22P02) 오류를 유발하므로 원격 요청 생략
    if (isSupabaseReady && isValidUuid(targetId)) {
      try {
        const { error } = await supabase.from('events').delete().eq('id', targetId);
        if (error) throw error;
      } catch (e) {
        setEvents(prevEvents);
        showError(e, '일정 삭제에 실패했습니다.', 'delete_event');
      }
    } else {
      saveLocalState(points, messages, updated, smallTalk);
    }
  };

  const handleUpdateEvent = async (id: string | number, eventData: any) => {
    const targetId = String(id);
    const normalizedDate = String(eventData?.date || '').trim();
    const normalizedEndDate = String(eventData?.endDate || eventData?.date || '').trim();

    if (!isValidCalendarDate(normalizedDate) || !isValidCalendarDate(normalizedEndDate)) {
      Alert.alert(
        '날짜 확인',
        '존재하지 않는 날짜입니다. 올바른 YYYY-MM-DD 형식의 날짜를 입력해 주세요.'
      );
      return;
    }

    if (normalizedDate > normalizedEndDate) {
      Alert.alert('날짜 확인', '종료일은 시작일보다 빠를 수 없습니다.');
      return;
    }

    if (isSupabaseReady && isValidUuid(targetId)) {
      try {
        const payload: any = {
          title: eventData.title,
          date: normalizedDate,
          end_date: normalizedEndDate,
          time: eventData.time,
          category: eventData.category,
        };

        const { error } = await supabase.from('events').update(payload).eq('id', targetId);

        if (error) {
          if (error.code === 'PGRST204' || (error.message && error.message.includes('end_date'))) {
            delete payload.end_date;
            const { error: fallbackError } = await supabase
              .from('events')
              .update(payload)
              .eq('id', targetId);
            if (fallbackError) throw fallbackError;
          } else {
            throw error;
          }
        }
      } catch (e) {
        showError(e, '일정 수정에 실패했습니다.', 'update_event');
      }
    } else {
      const updated = events.map((e) =>
        String(e.id) === targetId
          ? { ...e, ...eventData, date: normalizedDate, endDate: normalizedEndDate }
          : e
      );
      setEvents(updated);
      saveLocalState(points, messages, updated, smallTalk);
    }
  };

  // Small Talk Actions
  const handleAddResponse = async (
    user: any,
    answerText: string = ''
  ): Promise<{ ok: boolean; awardedPoints: number }> => {
    const trimmedAnswer = String(answerText || '').trim();
    if (!trimmedAnswer) return { ok: false, awardedPoints: 0 };
    if (smallTalkSubmittingRef.current) return { ok: false, awardedPoints: 0 };

    smallTalkSubmittingRef.current = true;
    try {
      const todayTopic = stripEmojis(smallTalk.topic);
      const myId = session?.user?.id || profile?.id;
      const myKey = myId || user;
      const awardGuardKey = `${todayTopic}::${myKey}`;

      const hasLocalResponse = Boolean(
        (myId && smallTalk.responses?.[myId]) ||
          (profile?.id && smallTalk.responses?.[profile.id]) ||
          (profile?.name && smallTalk.responses?.[profile.name]) ||
          (user && smallTalk.responses?.[user]) ||
          (typeof currentUser === 'string' && smallTalk.responses?.[currentUser]) ||
          smallTalkAwardedKeysRef.current.has(awardGuardKey)
      );

      if (isSupabaseReady && profile?.family_id) {
        try {
          let isFirstAnswer = !hasLocalResponse;
          let existingRowId: string | null = null;

          // 함께 탭 -> 홈 탭 수정/재등록 시에도 +5P 중복 지급을 원천 차단하기 위해 DB 기응답 여부 확인
          if (myId) {
            const { data: existingRows } = await supabase
              .from('small_talk_responses')
              .select('id, topic')
              .eq('family_id', profile.family_id)
              .eq('profile_id', myId)
              .order('created_at', { ascending: false })
              .limit(20);

            if (Array.isArray(existingRows)) {
              const matched = existingRows.find(
                (r: any) => r.topic === todayTopic || stripEmojis(r.topic) === todayTopic
              );
              if (matched?.id) {
                isFirstAnswer = false;
                existingRowId = matched.id;
              }
            }
          }

          if (existingRowId) {
            const { error } = await supabase
              .from('small_talk_responses')
              .update({ text: trimmedAnswer })
              .eq('id', existingRowId);
            if (error) throw error;
          } else {
            const { error } = await supabase.from('small_talk_responses').insert({
              family_id: profile.family_id,
              profile_id: myId,
              topic: todayTopic,
              text: trimmedAnswer,
            });
            if (error) throw error;
          }

          smallTalkAwardedKeysRef.current.add(awardGuardKey);

          const updatedResponses: Record<string, string> = {
            ...smallTalk.responses,
            [String(myKey)]: trimmedAnswer,
          };
          const totalMembers = familyMembersList.length || (profile ? 1 : 0);
          const answeredCount =
            familyMembersList.length > 0
              ? familyMembersList.filter(
                  (m) =>
                    Boolean(
                      (m.id && updatedResponses[m.id]) ||
                        (m.name && updatedResponses[m.name])
                    )
                ).length
              : Object.keys(updatedResponses).length;
          const complete = totalMembers > 0 && answeredCount >= totalMembers;

          // Tokenomics: +5P for individual first answer, +30P bonus if all family complete!
          let addedPoints = 0;
          if (isFirstAnswer) {
            addedPoints += 5;
          }
          const willAwardAllBonus = complete && !smallTalk.pointsAwarded;
          if (willAwardAllBonus) {
            addedPoints += 30;
          }

          let actualAwardedPoints = 0;
          if (addedPoints > 0) {
            const myName = profile?.name || user;
            let latestBalance = points;

            if (isFirstAnswer) {
              const res1 = await adjustFamilyPointsWithFallback(supabase, {
                familyId: profile.family_id,
                delta: 5,
                title: `${myName}님의 스몰톡 답변 (+5P)`,
                category: 'smalltalk',
                txType: 'earn',
                userId: myId || null,
                userName: myName,
                fallbackCurrentBalance: latestBalance,
              });
              if (res1.ok) {
                actualAwardedPoints += 5;
                latestBalance = res1.newBalance;
                setPoints(latestBalance);
                logPointTransaction(
                  'earn',
                  5,
                  `${myName}님의 스몰톡 답변 (+5P)`,
                  latestBalance,
                  'smalltalk',
                  { skipRemoteInsert: true }
                );
              }
            }

            if (willAwardAllBonus) {
              const res2 = await adjustFamilyPointsWithFallback(supabase, {
                familyId: profile.family_id,
                delta: 30,
                title: '스몰톡 가족 전원 완료 보너스 (+30P)',
                category: 'smalltalk',
                txType: 'earn',
                userId: myId || null,
                userName: myName,
                fallbackCurrentBalance: latestBalance,
              });
              if (res2.ok) {
                actualAwardedPoints += 30;
                latestBalance = res2.newBalance;
                setPoints(latestBalance);
                setCelebrationVisible(true);
                logPointTransaction(
                  'earn',
                  30,
                  '스몰톡 가족 전원 완료 보너스 (+30P)',
                  latestBalance,
                  'smalltalk',
                  { skipRemoteInsert: true }
                );
              }
            }
          }

          setSmallTalk((prev) => ({
            ...prev,
            responses: updatedResponses,
            pointsAwarded: complete || prev.pointsAwarded,
          }));
          return { ok: true, awardedPoints: actualAwardedPoints };
        } catch (e) {
          showError(e, '답변 등록에 실패했습니다.', 'smalltalk_answer');
          return { ok: false, awardedPoints: 0 };
        }
      } else {
        const isFirstAnswer = !hasLocalResponse;
        smallTalkAwardedKeysRef.current.add(awardGuardKey);

        const updatedResponses: Record<string, string> = {
          ...smallTalk.responses,
          [String(myKey)]: trimmedAnswer,
        };

        const totalMembers = familyMembersList.length || (profile ? 1 : 0);
        const answeredCount = Object.keys(updatedResponses).length;
        const isCompleted = totalMembers > 0 && answeredCount >= totalMembers;

        let pointsEarned = 0;
        let pointsAwardedStatus = smallTalk.pointsAwarded;

        if (isFirstAnswer) {
          pointsEarned += 5;
        }
        const willAwardAllBonus = isCompleted && !smallTalk.pointsAwarded;
        if (willAwardAllBonus) {
          pointsEarned += 30;
          pointsAwardedStatus = true;
          setCelebrationVisible(true);
        }

        const updatedSmallTalk = {
          ...smallTalk,
          responses: updatedResponses,
          pointsAwarded: pointsAwardedStatus,
        };

        const newPoints = points + pointsEarned;
        const myName = profile?.name || user;
        if (isFirstAnswer) {
          logPointTransaction(
            'earn',
            5,
            `${myName}님의 스몰톡 답변 (+5P)`,
            newPoints - (willAwardAllBonus ? 30 : 0),
            'smalltalk'
          );
        }
        if (willAwardAllBonus) {
          logPointTransaction(
            'earn',
            30,
            '스몰톡 가족 전원 완료 보너스 (+30P)',
            newPoints,
            'smalltalk'
          );
        }
        setPoints(newPoints);
        setSmallTalk(updatedSmallTalk);
        saveLocalState(newPoints, messages, events, updatedSmallTalk);
        return { ok: true, awardedPoints: pointsEarned };
      }
    } finally {
      smallTalkSubmittingRef.current = false;
    }
  };

  // Simulator Reset Data Action
  const handleResetData = () => {
    Alert.alert(
      '데이터 초기화',
      '모든 대화, 일정, 포인트 내역을 초기 목업 데이터 상태로 리셋하시겠습니까?',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '초기화',
          style: 'destructive',
          onPress: async () => {
            setPoints(INITIAL_MOCK_DATA.points);
            setMessages(INITIAL_MOCK_DATA.messages);
            setEvents(INITIAL_MOCK_DATA.events);
            setSmallTalk(INITIAL_MOCK_DATA.smallTalk);
            setShoppingItems(INITIAL_MOCK_SHOPPING);
            setPointHistory(INITIAL_MOCK_POINT_HISTORY);
            await AsyncStorage.removeItem('FAMLINK_STATE');
            Alert.alert('초기화 완료', '앱 데이터가 성공적으로 리셋되었습니다.');
          },
        },
      ]
    );
  };

  return {
    handleToggleItem: useStableCallback(handleToggleItem),
    handleAddItem: useStableCallback(handleAddItem),
    handleDeleteItem: useStableCallback(handleDeleteItem),
    handleClearCompletedItems: useStableCallback(handleClearCompletedItems),
    handleToggleRepeat: useStableCallback(handleToggleRepeat),
    handleSendOrderNotice: useStableCallback(handleSendOrderNotice),
    handleDeductPoints: useStableCallback(handleDeductPoints),
    handleAwardFamilyPoints: useStableCallback(handleAwardFamilyPoints),
    handleSyncAtomicPointBalance: useStableCallback(handleSyncAtomicPointBalance),
    handleSendMessage: useStableCallback(handleSendMessage),
    handleMarkMessagesAsRead: useStableCallback(handleMarkMessagesAsRead),
    handleUpdateMessageVote,
    handleEditMessage,
    handleToggleMessageReaction,
    handleDeleteMessage,
    handleAddEvent: useStableCallback(handleAddEvent),
    handleDeleteEvent: useStableCallback(handleDeleteEvent),
    handleUpdateEvent: useStableCallback(handleUpdateEvent),
    handleAddResponse: useStableCallback(handleAddResponse),
    handleAwardPetmongExp: useStableCallback(handleAwardPetmongExp),
    handleUpdatePetVitals: useStableCallback(handleUpdatePetVitals),
    handleUpdateMood: useStableCallback(handleUpdateMood),
    handleUpdateProfile: useStableCallback(handleUpdateProfile),
    handleResetData: useStableCallback(handleResetData),
  };
}
