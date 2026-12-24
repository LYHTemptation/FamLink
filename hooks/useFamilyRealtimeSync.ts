import { useState, useEffect, useRef, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { supabase, isSupabaseReady } from '../lib/supabase';
import { getTopicForToday, stripEmojis } from '../utils/topics';
import { fetchSmallTalkTopicsFromDB, getTopicForDateFromList } from '../services/smallTalkService';
import { preloadFamilyPhotobookData } from '../services/photobookService';
import {
  INITIAL_MOCK_SHOPPING,
  INITIAL_MOCK_POINT_HISTORY,
  INITIAL_MOCK_DATA,
  getTodayString,
} from '../components/app/appConstants';
import {
  normalizeRecurringShoppingItems,
  formatSupabaseMessageRow,
  calculateDecayedPetVitals,
} from '../services/familyDataService';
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
import { useStableCallback } from './useStableCallback';
import {
  applyPetmongOptimisticGuard,
  createFamilyRealtimeSubscription,
  type PetmongOptimisticGuardState,
} from './familyRealtimeChannel';

export type PetmongOptimisticGuard = PetmongOptimisticGuardState;

export interface SmallTalkUiState {
  topic: string;
  responses: Record<string, string>;
  pointsAwarded?: boolean;
}

export interface UseFamilyRealtimeSyncOptions {
  session: Session | null;
  profile: UserProfile | null;
  currentUser: string;
  currentScreen: string;
  setAppLoading: (loading: boolean) => void;
}

export function useFamilyRealtimeSync({
  session,
  profile,
  currentUser,
  currentScreen,
  setAppLoading,
}: UseFamilyRealtimeSyncOptions) {
  const [familyMembersList, setFamilyMembersList] = useState<FamilyMember[]>([]);
  const [points, setPoints] = useState<number>(120);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [shoppingItems, setShoppingItems] = useState<ShoppingItem[]>(INITIAL_MOCK_SHOPPING);
  const [pointHistory, setPointHistory] = useState<PointHistoryItem[]>(INITIAL_MOCK_POINT_HISTORY);
  const [customRooms, setCustomRooms] = useState<any[]>([]);
  const [petmongCharacters, setPetmongCharacters] = useState<PetmongCharacter[]>([]);
  const [isPetmongReady, setIsPetmongReady] = useState<boolean>(!isSupabaseReady);
  const [isMessagesReady, setIsMessagesReady] = useState<boolean>(!isSupabaseReady);
  const [petVitals, setPetVitals] = useState<PetmongVitals>({
    warmth: 80,
    hunger: 80,
    happiness: 85,
    cleanliness: 90,
    energy: 95,
  });
  const [smallTalk, setSmallTalk] = useState<SmallTalkUiState>({
    topic: getTopicForToday(),
    responses: {},
    pointsAwarded: false,
  });
  const [onlineUsers, setOnlineUsers] = useState<string[]>([]);

  const familyMembersListRef = useRef<FamilyMember[]>([]);
  const petmongOptimisticGuardRef = useRef<PetmongOptimisticGuard | null>(null);
  const activeFamilyIdRef = useRef<string | null>(profile?.family_id ?? null);
  const profileRef = useRef<UserProfile | null>(profile);
  const sessionRef = useRef<Session | null>(session);
  const currentUserRef = useRef<string>(currentUser);

  activeFamilyIdRef.current = session && profile?.family_id ? profile.family_id : null;
  profileRef.current = profile;
  sessionRef.current = session;
  currentUserRef.current = currentUser;

  useEffect(() => {
    familyMembersListRef.current = familyMembersList;
  }, [familyMembersList]);

  // 초기 커스텀 채팅방 로컬 캐시 로드
  useEffect(() => {
    AsyncStorage.getItem('FAMLINK_CUSTOM_ROOMS').then((val) => {
      if (val) {
        try {
          const parsed = JSON.parse(val);
          if (Array.isArray(parsed)) setCustomRooms(parsed);
        } catch (_) {}
      }
    });
  }, []);

  const persistPetmongCache = useCallback((familyId: string, chars: PetmongCharacter[]) => {
    if (!familyId) return;
    const petmongCacheKey = `@famlink_cached_petmong_${familyId}`;
    try {
      const raw = JSON.stringify(chars);
      AsyncStorage.setItem(petmongCacheKey, raw).catch(() => {
        // QuotaExceededError 방어: 대용량 Base64 image_url은 IndexedDB stage 캐시에서 복원되므로 경량 메타데이터만 저장
        const lightweight = chars.map((c) => ({
          ...c,
          image_url: c.image_url && c.image_url.length > 4096 ? '' : c.image_url,
        }));
        AsyncStorage.setItem(petmongCacheKey, JSON.stringify(lightweight)).catch(() => {});
      });
    } catch (_) {}
  }, []);

  const fetchRealProfiles = useCallback(async (familyId: string) => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('family_id', familyId);
    if (activeFamilyIdRef.current !== familyId) return;
    if (data) setFamilyMembersList(data);
  }, []);

  const fetchRealPoints = useCallback(async (familyId: string) => {
    const { data } = await supabase
      .from('family_points')
      .select('points')
      .eq('family_id', familyId)
      .single();
    if (activeFamilyIdRef.current !== familyId) return;
    if (data) setPoints(data.points);

    // 포인트 원장(point_transactions) 이력 동기화
    try {
      const { data: txRows } = await supabase
        .from('point_transactions')
        .select('*')
        .eq('family_id', familyId)
        .order('created_at', { ascending: false })
        .limit(50);

      if (activeFamilyIdRef.current !== familyId) return;
      if (Array.isArray(txRows) && txRows.length > 0) {
        const mappedHistory: PointHistoryItem[] = txRows.map((row: any) => {
          const dt = row.created_at ? new Date(row.created_at) : new Date();
          const dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
          return {
            id: row.id,
            type: row.tx_type === 'spend' ? 'spend' : 'earn',
            amount: row.amount,
            balance: row.balance_after,
            title: row.title,
            category: row.category || 'etc',
            date: dateStr,
            user: row.user_name || '가족',
          } as PointHistoryItem;
        });
        setPointHistory(mappedHistory);
      }
    } catch (_) {}
  }, []);

  const fetchRealMessages = useCallback(async (familyId: string) => {
    try {
      const { data } = await supabase
        .from('messages')
        .select('*, profiles(name, avatar, color, role)')
        .eq('family_id', familyId)
        .order('created_at', { ascending: false })
        .limit(200);

      if (activeFamilyIdRef.current !== familyId) return;
      if (data) {
        const formatted = [...data].reverse().map((row) => formatSupabaseMessageRow(row));
        setMessages((prev) => {
          // Retain any pending optimistic messages that haven't landed in DB yet
          const pending = prev.filter((m) => m.isSending);
          if (pending.length === 0) return formatted;
          const dbIds = new Set(formatted.map((d) => d.id));
          const stillPending = pending.filter((m) => !dbIds.has(m.id));
          return [...formatted, ...stillPending];
        });
      }
    } finally {
      if (activeFamilyIdRef.current === familyId) {
        setIsMessagesReady(true);
      }
    }
  }, []);

  const fetchRealEvents = useCallback(async (familyId: string) => {
    const { data } = await supabase
      .from('events')
      .select('*, profiles(id, name, avatar, color, role)')
      .eq('family_id', familyId);

    if (activeFamilyIdRef.current !== familyId) return;
    if (data) {
      const formatted = data.map((e: any) => ({
        id: e.id,
        profile_id: e.profile_id,
        creatorObj: e.profiles,
        title: e.title,
        date: e.date,
        endDate: e.end_date || e.date,
        time: e.time,
        category: e.category,
        creator: e.profiles?.name || e.profiles?.role || 'mom',
      }));
      setEvents(formatted);
    }
  }, []);

  const fetchRealShoppingItems = useCallback(async (familyId: string) => {
    const { data } = await supabase
      .from('shopping_items')
      .select('*')
      .eq('family_id', familyId)
      .order('created_at', { ascending: false });
    if (activeFamilyIdRef.current !== familyId) return;
    if (data) {
      const normalized = normalizeRecurringShoppingItems(data);
      setShoppingItems(normalized);
    }
  }, []);

  const fetchRealSmallTalk = useCallback(async (familyId: string) => {
    let dbTopics: any[] = [];
    try {
      dbTopics = await fetchSmallTalkTopicsFromDB(familyId);
    } catch (e) {
      console.warn('Error fetching small talk topics from DB:', e);
    }
    if (activeFamilyIdRef.current !== familyId) return;
    const todayTopic = stripEmojis(getTopicForDateFromList(dbTopics, new Date()));

    const { data: respData } = await supabase
      .from('small_talk_responses')
      .select('profile_id, topic, text')
      .eq('family_id', familyId)
      .order('created_at', { ascending: true });

    if (activeFamilyIdRef.current !== familyId) return;
    const responsesMap: Record<string, string> = {};
    if (respData) {
      respData.forEach((resp: any) => {
        if (resp.profile_id && (resp.topic === todayTopic || stripEmojis(resp.topic) === todayTopic)) {
          responsesMap[resp.profile_id] = resp.text;
        }
      });
    }

    const totalMembers = familyMembersListRef.current.length || (profileRef.current ? 1 : 0);
    const answeredCount = Object.keys(responsesMap).length;
    const complete = totalMembers > 0 && answeredCount >= totalMembers;

    setSmallTalk({
      topic: todayTopic,
      responses: responsesMap,
      pointsAwarded: complete,
    });
  }, []);

  // 커스텀 가족 채팅방 목록 DB 조회 (public.chat_rooms 우선 + 200건 제한 없는 [방생성] 메시지 폴백)
  const fetchRealChatRooms = useCallback(async (familyId: string) => {
    if (!familyId) return;
    const mergedMap = new Map<string, any>();

    try {
      const { data: roomRows, error } = await supabase
        .from('chat_rooms')
        .select('*')
        .eq('family_id', familyId)
        .order('updated_at', { ascending: false });

      if (!error && Array.isArray(roomRows)) {
        roomRows.forEach((r: any) => {
          if (r.id && r.id !== 'family-group') {
            mergedMap.set(r.id, {
              id: r.id,
              name: r.name,
              memberIds: Array.isArray(r.member_ids) ? r.member_ids : [],
              createdAt: r.created_at,
            });
          }
        });
      }
    } catch (_) {}

    // chat_rooms 테이블 생성 전 또는 기존 [방생성] 메시지 호환 (최근 200건 제한에 잘리지 않도록 별도 쿼리)
    try {
      const { data: metaMsgs } = await supabase
        .from('messages')
        .select('text, created_at')
        .eq('family_id', familyId)
        .ilike('text', '%[방생성]%')
        .order('created_at', { ascending: false })
        .limit(50);

      if (Array.isArray(metaMsgs)) {
        metaMsgs.forEach((m: any) => {
          const idx = typeof m.text === 'string' ? m.text.indexOf('[방생성]') : -1;
          if (idx !== -1) {
            try {
              const parsed = JSON.parse(m.text.slice(idx + '[방생성]'.length).trim());
              if (parsed?.id && !mergedMap.has(parsed.id)) {
                mergedMap.set(parsed.id, parsed);
              }
            } catch (_) {}
          }
        });
      }
    } catch (_) {}

    if (activeFamilyIdRef.current !== familyId) return;
    if (mergedMap.size > 0) {
      const remoteList = Array.from(mergedMap.values());
      setCustomRooms((prev) => {
        const nextMap = new Map<string, any>();
        remoteList.forEach((r) => nextMap.set(r.id, r));
        prev.forEach((r) => {
          if (r?.id && !nextMap.has(r.id)) nextMap.set(r.id, r);
        });
        const nextList = Array.from(nextMap.values());
        AsyncStorage.setItem('FAMLINK_CUSTOM_ROOMS', JSON.stringify(nextList)).catch(() => {});
        return nextList;
      });
    }
  }, []);

  const fetchRealPetmongCharacters = useCallback(
    async (familyId: string, userId?: string) => {
      const resolvedUserId = userId ?? profileRef.current?.id ?? '';
      try {
        const { data, error } = await supabase
          .from('petmong_characters')
          .select('*')
          .eq('family_id', familyId)
          .order('created_at', { ascending: false });

        if (activeFamilyIdRef.current !== familyId) return;
        if (error) {
          console.warn('Error fetching petmong characters:', error);
          return;
        }

        if (data && data.length > 0) {
          const merged = applyPetmongOptimisticGuard(data, petmongOptimisticGuardRef.current);
          setPetmongCharacters(merged);
          persistPetmongCache(familyId, merged);
        } else if (familyId && (resolvedUserId || sessionRef.current?.user?.id)) {
          const creatorId = resolvedUserId || sessionRef.current?.user?.id;
          // DB에 가족 대표 반려몽이 없을 경우, 초기 기본 수호 반려몽('몽이') 자동 입주 & DB 저장
          const defaultPet = {
            user_id: creatorId,
            family_id: familyId,
            name: '몽이',
            emoji: '🐶',
            image_url: null,
            personality: '다정한',
            level: 1,
            exp: 0,
          };

          const { data: inserted, error: insertErr } = await supabase
            .from('petmong_characters')
            .insert(defaultPet)
            .select();

          if (activeFamilyIdRef.current !== familyId) return;
          if (!insertErr && inserted && inserted.length > 0) {
            setPetmongCharacters(inserted);
            persistPetmongCache(familyId, inserted);
            try {
              await supabase.from('petmong_activities').insert({
                family_id: familyId,
                actor_id: inserted[0].id,
                action_type: 'BIRTH',
              });
            } catch (_) {}
          } else {
            setPetmongCharacters([]);
          }
        } else {
          setPetmongCharacters([]);
        }
      } catch (err) {
        console.warn('Exception in fetchRealPetmongCharacters:', err);
      } finally {
        if (activeFamilyIdRef.current === familyId) {
          setIsPetmongReady(true);
        }
      }
    },
    [persistPetmongCache]
  );

  const fetchRealPetVitals = useCallback(async (familyId: string) => {
    try {
      // 1. 빠른 렌더링을 위해 로컬 캐시 우선 적용
      const cached = await AsyncStorage.getItem(`@famlink_game_vitals_${familyId}`);
      if (activeFamilyIdRef.current !== familyId) return;
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (parsed && typeof parsed === 'object') setPetVitals(parsed);
        } catch (_) {}
      }

      // 2. Supabase DB에서 가장 최근에 저장된 가족 반려몽 생체 게이지 조회
      const { data, error } = await supabase
        .from('petmong_activities')
        .select('action_type, created_at')
        .eq('family_id', familyId)
        .ilike('action_type', 'VITALS_UPDATE:%')
        .order('created_at', { ascending: false })
        .limit(1);

      if (activeFamilyIdRef.current !== familyId) return;
      if (data && data.length > 0 && !error) {
        const rawJson = data[0].action_type.substring('VITALS_UPDATE:'.length).split('__by__')[0];
        const serverVitals = JSON.parse(rawJson);
        if (serverVitals && typeof serverVitals === 'object') {
          const calculatedVitals = calculateDecayedPetVitals(serverVitals, data[0].created_at);

          setPetVitals(calculatedVitals as any);
          AsyncStorage.setItem(
            `@famlink_game_vitals_${familyId}`,
            JSON.stringify(calculatedVitals)
          ).catch(() => {});
        }
      }
    } catch (err) {
      console.log('Error fetching pet vitals:', err);
    }
  }, []);

  // Real Database Query Functions (로컬 캐시 0.1초 즉시 오픈 + 2단계 비동기 동기화)
  const fetchRealDatabaseData = useCallback(
    async (familyId: string) => {
      const fastCacheKey = `@famlink_fast_home_cache_${familyId}`;
      const petmongCacheKey = `@famlink_cached_petmong_${familyId}`;
      let hasWarmCache = false;

      try {
        const [cachedStr, cachedPetmongStr] = await Promise.all([
          AsyncStorage.getItem(fastCacheKey),
          AsyncStorage.getItem(petmongCacheKey),
        ]);
        if (activeFamilyIdRef.current !== familyId) return;
        if (cachedPetmongStr) {
          try {
            const parsedPetmong = JSON.parse(cachedPetmongStr);
            if (Array.isArray(parsedPetmong) && parsedPetmong.length > 0) {
              setPetmongCharacters(parsedPetmong);
              setIsPetmongReady(true);
            }
          } catch (_) {}
        }
        if (cachedStr) {
          const cached = JSON.parse(cachedStr);
          if (cached && typeof cached === 'object') {
            if (typeof cached.points === 'number') setPoints(cached.points);
            if (Array.isArray(cached.familyMembersList) && cached.familyMembersList.length > 0) {
              setFamilyMembersList(cached.familyMembersList);
            }
            if (Array.isArray(cached.events)) setEvents(cached.events);
            if (Array.isArray(cached.shoppingItems)) setShoppingItems(cached.shoppingItems);
            if (cached.smallTalk) setSmallTalk(cached.smallTalk);
            hasWarmCache = true;
            setAppLoading(false);
          }
        }
      } catch (_) {}

      if (activeFamilyIdRef.current !== familyId) return;
      if (!hasWarmCache) {
        setAppLoading(true);
      }

      // 1단계: 홈 대시보드에 필요한 가벼운 필수 데이터만 먼저 병렬 조회 후 즉시 화면 오픈
      await Promise.all([
        fetchRealPoints(familyId),
        fetchRealProfiles(familyId),
        fetchRealEvents(familyId),
        fetchRealShoppingItems(familyId),
      ]);
      if (activeFamilyIdRef.current !== familyId) return;
      setAppLoading(false);

      // 2단계: 무거운 데이터(채팅 200개, 커스텀 채팅방, 반려몽 Base64 이미지, 스몰톡 전체 목록, 포토북 1권 캐시)는 백그라운드에서 비동기 로드
      Promise.all([
        fetchRealSmallTalk(familyId),
        fetchRealMessages(familyId),
        fetchRealChatRooms(familyId),
        fetchRealPetmongCharacters(familyId, profileRef.current?.id),
        fetchRealPetVitals(familyId),
        preloadFamilyPhotobookData(familyId),
      ]).catch((err) => {
        console.warn('Background sync warning:', err);
      });
    },
    [
      setAppLoading,
      fetchRealPoints,
      fetchRealProfiles,
      fetchRealEvents,
      fetchRealShoppingItems,
      fetchRealSmallTalk,
      fetchRealMessages,
      fetchRealChatRooms,
      fetchRealPetmongCharacters,
      fetchRealPetVitals,
    ]
  );

  // 2. Real Database Sync (가족 단위 통합 Realtime 채널 1개 + Presence 채널 1개 = 총 2개)
  useEffect(() => {
    if (!session || !profile || !profile.family_id || !isSupabaseReady) {
      if (isSupabaseReady) {
        petmongOptimisticGuardRef.current = null;
        setOnlineUsers([]);
        setIsPetmongReady(true);
        setIsMessagesReady(true);
        setMessages([]);
        setEvents([]);
        setFamilyMembersList([]);
        setPetmongCharacters([]);
      }
      return;
    }

    const familyId = profile.family_id;
    petmongOptimisticGuardRef.current = null;
    setOnlineUsers([]);
    setIsPetmongReady(false);
    setIsMessagesReady(false);

    // Load initial data from DB (캐시 선반영 + 백그라운드 비동기 동기화)
    fetchRealDatabaseData(familyId);

    // 통합 Postgres Changes 멀티플렉싱 채널 (기존 9개 개별 채널 → 1개 통합 채널) + Presence 채널 (별도 유지)
    const currentKey = session?.user?.id || profile?.id || profile?.role || currentUserRef.current;
    const cleanupChannels = createFamilyRealtimeSubscription(supabase, {
      familyId,
      presenceKey: currentKey,
      userRole: profile?.role || currentUserRef.current,
      handlers: {
        onMessageChange: (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            // 0ms instant single-row merge without re-fetching 200 rows (uses ref to avoid stale closure)
            setMessages((prev) => {
              if (prev.some((m) => m.id === payload.new.id)) return prev;
              const formattedNew = formatSupabaseMessageRow(
                payload.new,
                familyMembersListRef.current
              );
              // If this is our own message that is still in optimistic `isSending` state, replace the matching temp item
              const pendingIdx = prev.findIndex(
                (m) =>
                  m.isSending &&
                  m.profile_id === payload.new.profile_id &&
                  m.text === payload.new.text &&
                  (m.room_id || 'family-group') === (payload.new.room_id || 'family-group')
              );
              if (pendingIdx !== -1) {
                const next = [...prev];
                next[pendingIdx] = { ...formattedNew, isSending: false };
                return next;
              }
              return [...prev, formattedNew];
            });
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            // Instantly sync text (for delete/unsend/vote/reactions) and read receipts without full table refetch
            setMessages((prev) =>
              prev.map((m) =>
                m.id === payload.new.id
                  ? {
                      ...m,
                      text: payload.new.text,
                      image:
                        payload.new.image_url ||
                        (payload.new.text === '[삭제된 메시지입니다]' ? null : m.image),
                      image_url: payload.new.image_url,
                      readBy: payload.new.read_by || [],
                    }
                  : m
              )
            );
          } else if (payload.eventType === 'DELETE' && payload.old) {
            setMessages((prev) => prev.filter((m) => m.id !== payload.old.id));
          } else {
            fetchRealMessages(familyId);
          }
        },
        onEventsChange: () => fetchRealEvents(familyId),
        onPointsChange: () => fetchRealPoints(familyId),
        onSmallTalkChange: () => fetchRealSmallTalk(familyId),
        onProfilesChange: () => fetchRealProfiles(familyId),
        onShoppingChange: () => fetchRealShoppingItems(familyId),
        onChatRoomsChange: () => fetchRealChatRooms(familyId),
        onPetmongCharactersChange: (payload) => {
          const row = (payload.new || payload.old) as any;
          if (!row || !row.family_id || row.family_id === familyId) {
            fetchRealPetmongCharacters(familyId);
          }
        },
        onPetmongActivitiesInsert: (payload) => {
          const row = payload.new as any;
          if (!row || !row.family_id || row.family_id === familyId) {
            const actionType = row?.action_type || '';
            if (actionType.startsWith('VITALS_UPDATE:')) {
              try {
                const rawJson = actionType
                  .substring('VITALS_UPDATE:'.length)
                  .split('__by__')[0];
                const incomingVitals = JSON.parse(rawJson);
                if (incomingVitals && typeof incomingVitals === 'object') {
                  setPetVitals((prev) => ({ ...prev, ...incomingVitals }));
                  AsyncStorage.setItem(
                    `@famlink_game_vitals_${familyId}`,
                    JSON.stringify(incomingVitals)
                  ).catch(() => {});
                }
              } catch (e) {
                console.log('Error parsing realtime vitals:', e);
              }
            }
          }
        },
      },
      onPresenceSync: (keys) => setOnlineUsers(keys),
      onChannelError: (channelName, status, err) => {
        console.warn(`[Realtime] ${channelName} ${status}:`, err?.message || err);
      },
    });

    return () => {
      cleanupChannels();
    };
  }, [session?.user?.id, profile?.family_id]);

  // 다마고치 앱 실행 중 실시간 자연 소모 및 자정(새로운 날) 감지 타이머 (5분 주기)
  useEffect(() => {
    const familyId = profile?.family_id;
    if (!familyId) return;
    let lastCheckedDate = getTodayString();

    const decayInterval = setInterval(() => {
      // 1. 자정 전환 감지 시 집안일 루틴 자동 갱신 및 만료 1회성 항목 자동 정리
      const currentDate = getTodayString();
      if (currentDate !== lastCheckedDate && familyId) {
        lastCheckedDate = currentDate;
        fetchRealShoppingItems(familyId);
      }

      // 2. 반려몽 자연 소모
      setPetVitals((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          hunger: Math.max(15, (prev.hunger || 80) - 1),
          happiness: Math.max(15, (prev.happiness || 85) - 1),
          cleanliness: Math.max(15, Math.round(((prev.cleanliness || 90) - 0.5) * 10) / 10),
          energy: Math.max(15, Math.round(((prev.energy || 95) - 0.5) * 10) / 10),
        };
        AsyncStorage.setItem(`@famlink_game_vitals_${familyId}`, JSON.stringify(next)).catch(
          () => {}
        );
        return next;
      });
    }, 5 * 60 * 1000);

    return () => clearInterval(decayInterval);
  }, [profile?.family_id, fetchRealShoppingItems]);

  // 거실(인테리어) 탭 진입 시 다른 가족이 변경한 반려몽 최신 데이터 즉시 동기화
  useEffect(() => {
    if (currentScreen === 'interior' && profile?.family_id && isSupabaseReady) {
      fetchRealPetmongCharacters(profile.family_id);
    }
  }, [currentScreen, profile?.family_id, fetchRealPetmongCharacters]);

  // 반려몽 상태 변경 시 로컬 캐시 동기화 (앱 재실행 시 빈 거실 배너 깜빡임 0초 차단)
  useEffect(() => {
    const familyId = profile?.family_id;
    if (!familyId || !isSupabaseReady || petmongCharacters.length === 0) return;
    persistPetmongCache(familyId, petmongCharacters);
  }, [profile?.family_id, petmongCharacters, persistPetmongCache]);

  // 홈 대시보드 핵심 상태 변경 시 로컬 고속 캐시 자동 갱신 (다음 앱 실행 시 0.1초 즉시 오픈)
  useEffect(() => {
    const familyId = profile?.family_id;
    if (!familyId || !isSupabaseReady) return;
    const fastCacheKey = `@famlink_fast_home_cache_${familyId}`;
    const timer = setTimeout(() => {
      AsyncStorage.setItem(
        fastCacheKey,
        JSON.stringify({
          points,
          familyMembersList,
          events,
          shoppingItems,
          smallTalk,
        })
      ).catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [profile?.family_id, points, familyMembersList, events, shoppingItems, smallTalk]);

  // Local Offline Sandbox states loading
  const loadLocalMockState = useStableCallback(async () => {
    try {
      const savedData = await AsyncStorage.getItem('FAMLINK_STATE');
      const todayTopic = getTopicForToday();
      if (savedData) {
        const parsed = JSON.parse(savedData);
        setPoints(parsed.points ?? INITIAL_MOCK_DATA.points);
        const rawLoadedMessages = parsed.messages ?? INITIAL_MOCK_DATA.messages;
        const sanitizedLoadedMessages = rawLoadedMessages.map((m: any) => ({
          ...m,
          text:
            typeof m.text === 'string'
              ? m.text
              : typeof m.text === 'object' && m.text !== null
                ? m.text.bookTitle
                  ? `📦 [실물 포토북 주문] "${m.text.bookTitle}" (수령인: ${m.text.recipient || '가족'}님)`
                  : JSON.stringify(m.text)
                : String(m.text || ''),
        }));
        setMessages(sanitizedLoadedMessages);
        const filteredEvents = (parsed.events ?? []).filter(
          (e: any) =>
            e &&
            e.id !== 'e1' &&
            e.id !== 'e2' &&
            !e.title?.includes('가족 저녁 외식') &&
            !e.title?.includes('엄마 생신')
        );
        setEvents(filteredEvents);
        setShoppingItems(normalizeRecurringShoppingItems(parsed.shoppingItems ?? INITIAL_MOCK_SHOPPING));
        setPointHistory(parsed.pointHistory ?? INITIAL_MOCK_POINT_HISTORY);

        let loadedSmallTalk = parsed.smallTalk ?? INITIAL_MOCK_DATA.smallTalk;
        if (loadedSmallTalk.topic !== todayTopic) {
          loadedSmallTalk = {
            topic: todayTopic,
            responses: {},
            pointsAwarded: false,
          };
        }
        setSmallTalk(loadedSmallTalk);
      } else {
        setPoints(INITIAL_MOCK_DATA.points);
        setMessages(INITIAL_MOCK_DATA.messages);
        setEvents(INITIAL_MOCK_DATA.events);
        setShoppingItems(normalizeRecurringShoppingItems(INITIAL_MOCK_SHOPPING));
        setPointHistory(INITIAL_MOCK_POINT_HISTORY);
        setSmallTalk({
          topic: todayTopic,
          responses: {},
          pointsAwarded: false,
        });
      }

      // Load mock family members list
      let mockProfileObj = null;
      try {
        const cachedProfile = await AsyncStorage.getItem('MOCK_PROFILE');
        if (cachedProfile) {
          mockProfileObj = JSON.parse(cachedProfile);
        }
      } catch (e) {
        console.log('Error reading mock profile', e);
      }

      const baseMembers = [
        { id: 'm1', name: '엄마', avatar: '👩‍🦰', color: '#FF6B47', role: 'mom', mood: '😊', status_text: '오늘도 화이팅!' },
        { id: 'm2', name: '아빠', avatar: '👨‍💼', color: '#4A90E2', role: 'dad', mood: '💼', status_text: '열일 중!' },
        { id: 'm3', name: '아들', avatar: '👦', color: '#2ECC71', role: 'son', mood: '✏️', status_text: '열공 중!' },
        { id: 'm4', name: '딸', avatar: '👧', color: '#F39C12', role: 'daughter', mood: '🏠', status_text: '휴식 중~' },
      ];

      if (mockProfileObj) {
        const exists = baseMembers.some((m) => m.role === mockProfileObj.role);
        const members = exists
          ? baseMembers.map((m) => (m.role === mockProfileObj.role ? { ...m, ...mockProfileObj } : m))
          : [...baseMembers, { id: mockProfileObj.id || 'm-user', ...mockProfileObj }];
        setFamilyMembersList(members);
      } else {
        setFamilyMembersList(baseMembers);
      }
    } catch (e) {
      console.log('Error loading mock states', e);
    }
  });

  const saveLocalState = useStableCallback(
    async (
      updatedPoints: number,
      updatedMessages: ChatMessage[],
      updatedEvents: CalendarEvent[],
      updatedSmallTalk: any,
      updatedShopping: ShoppingItem[] = shoppingItems,
      updatedHistory: PointHistoryItem[] = pointHistory
    ) => {
      try {
        const dataToSave = {
          points: updatedPoints,
          messages: updatedMessages,
          events: updatedEvents,
          smallTalk: updatedSmallTalk,
          shoppingItems: updatedShopping,
          pointHistory: updatedHistory,
        };
        await AsyncStorage.setItem('FAMLINK_STATE', JSON.stringify(dataToSave));
      } catch (err) {
        console.log('Failed to save state:', err);
      }
    }
  );

  // 🍎 Apple Reviewer Account (FAM-APPLE01) 사전 장전
  const applyAppleReviewerSeed = useStableCallback(() => {
    const reviewerMembers = [
      { id: 'rev-dad', name: '아빠(심사관)', avatar: '👨‍💼', color: '#4A90E2', role: 'dad', mood: '😊', status_text: '심사관 환영합니다!' },
      { id: 'rev-child', name: '자녀(심사관)', avatar: '👦', color: '#2ECC71', role: 'son', mood: '✨', status_text: '오늘도 즐거운 하루!' },
      { id: 'rev-mom', name: '엄마', avatar: '👩‍🦰', color: '#FF6B47', role: 'mom', mood: '🥰', status_text: '가족 모두 사랑해요' },
      { id: 'rev-daughter', name: '딸', avatar: '👧', color: '#F39C12', role: 'daughter', mood: '🌸', status_text: '책 읽는 중' },
    ];
    setFamilyMembersList(reviewerMembers);

    setSmallTalk({
      topic: '가족과 함께한 시간 중 가장 기억에 남는 행복한 순간은?',
      responses: {
        'rev-dad': '다 함께 주말에 공원 피크닉 갔을 때가 제일 행복했어!',
        'rev-child': '가족들이랑 맛있는 저녁 먹고 반려몽 키울 때요!',
        'rev-mom': '온 가족이 둘러앉아 옛날 앨범 이야기 나눈 날',
        'rev-daughter': '아빠랑 자전거 타고 산책했을 때가 생각나요',
      },
      pointsAwarded: true,
    });

    setMessages((prev) => {
      if (prev.filter((m) => m.image || m.image_url).length >= 5) return prev;
      const reviewerPhotos = [
        { id: 'rev-p1', sender: 'dad', senderName: '아빠', text: '가족 봄나들이 추억 🌸', image: 'https://images.unsplash.com/photo-1511895426328-dc8714191300?w=600&auto=format&fit=crop&q=80', timestamp: '오전 10:15', created_at: new Date().toISOString() },
        { id: 'rev-p2', sender: 'mom', senderName: '엄마', text: '주말 브런치 식사 ☕', image: 'https://images.unsplash.com/photo-1543353071-873f17a7a088?w=600&auto=format&fit=crop&q=80', timestamp: '오후 12:30', created_at: new Date().toISOString() },
        { id: 'rev-p3', sender: 'son', senderName: '자녀', text: '공원 자전거 라이딩 🚴', image: 'https://images.unsplash.com/photo-1476820865390-c52aeebb9891?w=600&auto=format&fit=crop&q=80', timestamp: '오후 03:20', created_at: new Date().toISOString() },
        { id: 'rev-p4', sender: 'daughter', senderName: '딸', text: '생일 파티 케이크 🎂', image: 'https://images.unsplash.com/photo-1530103862676-de8c9debad1d?w=600&auto=format&fit=crop&q=80', timestamp: '오후 06:00', created_at: new Date().toISOString() },
        { id: 'rev-p5', sender: 'dad', senderName: '아빠', text: '저녁 노을 바닷가 산책 🌅', image: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&auto=format&fit=crop&q=80', timestamp: '오후 07:45', created_at: new Date().toISOString() },
      ];
      return [...reviewerPhotos, ...prev];
    });
  });

  return {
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
    customRooms,
    setCustomRooms,
    petmongCharacters,
    setPetmongCharacters,
    isPetmongReady,
    isMessagesReady,
    petVitals,
    setPetVitals,
    smallTalk,
    setSmallTalk,
    onlineUsers,
    petmongOptimisticGuardRef,
    loadLocalMockState,
    saveLocalState,
    applyAppleReviewerSeed,
  };
}
