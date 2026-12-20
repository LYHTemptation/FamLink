import './utils/setupFontScalingLock';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Modal,
  StatusBar,
  Alert,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
  Keyboard,
} from 'react-native';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MessageSquare, Calendar, Award, Users, Trophy, LogOut, ShoppingCart, Image as ImageIcon, Heart, RotateCcw } from 'lucide-react-native';
import {
  TabHomeIcon,
  TabQuestIcon,
  TabPetIcon,
  TabChatIcon,
  TabBookIcon,
  TabAlbumIcon,
  TabCalendarIcon,
  TabSmallTalkIcon,
  TabShoppingIcon,
  TabFamilyIcon,
} from './components/icons';
import UserAvatar from './components/UserAvatar';
import { colors, typography, commonStyles } from './theme';
import { getRequiredExpForLevel, getEvolutionStage } from './lib/petmongEvolution';

import { setupWebAlertPolyfill } from './utils/webAlertPolyfill';
setupWebAlertPolyfill();
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

// Import Screens & Libs
import HomeScreen from './components/HomeScreen';
import ChatScreen, { parsePhotobookOrderData } from './components/ChatScreen';
import CalendarScreen from './components/CalendarScreen';
import SmallTalkScreen from './components/SmallTalkScreen';
import FamilyScreen from './components/FamilyScreen';
import ShoppingListScreen from './components/ShoppingListScreen';
import PhotoAlbumScreen from './components/PhotoAlbumScreen';
import InteriorScreen from './components/InteriorScreen';
import AuthScreen from './screens/AuthScreen';
import { supabase, isSupabaseReady } from './lib/supabase';
import { getTopicForToday, stripEmojis } from './utils/topics';
import { fetchSmallTalkTopicsFromDB, getTopicForDateFromList } from './services/smallTalkService';
import { preloadFamilyPhotobookData } from './services/photobookService';
import {
  showError,
  setErrorLoggerContext,
  fetchSystemConfig,
  DEFAULT_SYSTEM_CONFIG,
  AppSystemConfig,
} from './utils/errorHandler';
import { AppErrorBoundary } from './components/app/AppErrorBoundary';
import * as Notifications from 'expo-notifications';
import { registerForPushNotificationsAsync, sendExpoPushNotification } from './utils/notifications';

import {
  FAMILY_MEMBERS,
  INITIAL_MOCK_SHOPPING,
  INITIAL_MOCK_POINT_HISTORY,
  INITIAL_MOCK_DATA,
  BASE_MOCK_FAMILY_MEMBERS,
  getTodayString,
  addDaysToDateStr,
} from './components/app/appConstants';
import {
  AppTopNavbar,
  AppBottomTabbar,
  AppGlobalModals,
} from './components/app/AppNavigationShell';
import styles from './components/app/AppStyles';
import {
  normalizeRecurringShoppingItems,
  normalizeMessageTextPayload,
  formatSupabaseMessageRow,
  calculateDecayedPetVitals,
  uploadChatAttachmentToStorage,
} from './services/familyDataService';
import type { Session } from '@supabase/supabase-js';
import type {
  FamilyMember,
  UserProfile,
  ChatMessage,
  CalendarEvent,
  ShoppingItem,
  PetmongCharacter,
  PetmongVitals,
  PointHistoryItem,
} from './types/domain';

function useStableCallback<T extends (...args: any[]) => any>(fn: T): T {
  const fnRef = useRef<T>(fn);
  fnRef.current = fn;
  return useCallback(((...args: any[]) => fnRef.current(...args)) as T, []);
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [appLoading, setAppLoading] = useState<boolean>(true);
  const [familyMembersList, setFamilyMembersList] = useState<FamilyMember[]>([]);

  // App Core State
  const [currentUser, setCurrentUser] = useState<string>('mom');
  const [points, setPoints] = useState<number>(120);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [shoppingItems, setShoppingItems] = useState<ShoppingItem[]>(INITIAL_MOCK_SHOPPING);
  const [pointHistory, setPointHistory] = useState<PointHistoryItem[]>(INITIAL_MOCK_POINT_HISTORY);
  const [customRooms, setCustomRooms] = useState<any[]>([]);
  const [petmongCharacters, setPetmongCharacters] = useState<PetmongCharacter[]>([]);
  const [isPetmongReady, setIsPetmongReady] = useState<boolean>(!isSupabaseReady);
  const [petVitals, setPetVitals] = useState<PetmongVitals>({
    warmth: 80,
    hunger: 80,
    happiness: 85,
    cleanliness: 90,
    energy: 95,
  });
  const vitalsSyncTimerRef = useRef<any>(null);

  const [smallTalk, setSmallTalk] = useState<{
    topic: string;
    responses: Record<string, string>;
    pointsAwarded?: boolean;
  }>({
    topic: getTopicForToday(),
    responses: {},
    pointsAwarded: false,
  });

  const [currentScreen, setCurrentScreen] = useState<string>('home'); // home, chat, interior, smalltalk, calendar, album, family
  const [isKeyboardVisible, setIsKeyboardVisible] = useState<boolean>(false);
  const [systemConfig, setSystemConfig] = useState<AppSystemConfig>(DEFAULT_SYSTEM_CONFIG);

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setIsKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setIsKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  const [visitedScreens, setVisitedScreens] = useState<Set<string>>(new Set(['home', 'chat', 'interior']));

  useEffect(() => {
    setErrorLoggerContext({
      familyId: profile?.family_id || null,
      userId: profile?.id || session?.user?.id || null,
      userName: profile?.name || currentUser || null,
      screen: currentScreen,
    });
  }, [profile?.family_id, profile?.id, profile?.name, session?.user?.id, currentUser, currentScreen]);

  useEffect(() => {
    if (currentScreen) {
      setVisitedScreens(prev => {
        if (prev.has(currentScreen)) return prev;
        const next = new Set(prev);
        next.add(currentScreen);
        return next;
      });
    }
  }, [currentScreen]);
  const [userModalVisible, setUserModalVisible] = useState<boolean>(false);
  const [celebrationVisible, setCelebrationVisible] = useState<boolean>(false);
  const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
  const familyMembersListRef = useRef<FamilyMember[]>([]);
  const petmongOptimisticGuardRef = useRef<{
    id: string;
    level: number;
    exp: number;
    updatedAt: number;
  } | null>(null);

  useEffect(() => {
    familyMembersListRef.current = familyMembersList;
  }, [familyMembersList]);

  // 1. Authentication State Listener & Initialization
  useEffect(() => {
    const initializeAuth = async () => {
      if (!isSupabaseReady) {
        // Load offline sandbox session
        try {
          const cachedSession = await AsyncStorage.getItem('MOCK_SESSION');
          const cachedProfile = await AsyncStorage.getItem('MOCK_PROFILE');
          if (cachedSession && cachedProfile) {
            setSession(JSON.parse(cachedSession));
            const parsedProfile = JSON.parse(cachedProfile);
            setProfile(parsedProfile);
            setCurrentUser(parsedProfile.role || 'mom');
            // Load local mock database state
            await loadLocalMockState();
          }
        } catch (e) {
          console.log('Error loading mock session', e);
        }
        setAppLoading(false);
        return;
      }

      // Real Supabase Auth Setup
      try {
        const { data: { session: initialSession } } = await supabase.auth.getSession();
        if (initialSession) {
          setSession(initialSession);
          await handleRealUserLogin(initialSession);
        }
      } catch (err) {
        console.log('Error checking supabase session', err);
      } finally {
        setAppLoading(false);
      }

      // Auth change listener (INITIAL_SESSION 중복 실행 방지)
      const { data: { subscription } } = supabase.auth.onAuthStateChange(
        async (event, currentSession) => {
          if (event === 'INITIAL_SESSION') return;
          if (currentSession) {
            setSession(currentSession);
            await handleRealUserLogin(currentSession);
          } else {
            setSession(null);
            setProfile(null);
          }
        }
      );

      return () => {
        subscription.unsubscribe();
      };
    };

    initializeAuth();
    fetchSystemConfig().then(setSystemConfig).catch(() => {});

    AsyncStorage.getItem('FAMLINK_CUSTOM_ROOMS').then(val => {
      if (val) {
        try {
          const parsed = JSON.parse(val);
          if (Array.isArray(parsed)) setCustomRooms(parsed);
        } catch (e) {}
      }
    });
  }, []);

  // 2. Real Database Sync (Supabase Real-time Subscription)
  useEffect(() => {
    if (!session || !profile || !profile.family_id || !isSupabaseReady) return;

    const familyId = profile.family_id;

    // Load initial data from DB (캐시 선반영 + 백그라운드 비동기 동기화)
    fetchRealDatabaseData(familyId);

    // Setup real-time postgres channels for family updates
    const messagesChannel = supabase
      .channel(`realtime-messages-${familyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `family_id=eq.${familyId}` }, (payload) => {
        if (payload.eventType === 'INSERT' && payload.new) {
          // 0ms instant single-row merge without re-fetching 200 rows (uses ref to avoid stale closure)
          setMessages(prev => {
            if (prev.some(m => m.id === payload.new.id)) return prev;
            const formattedNew = formatSupabaseMessageRow(payload.new, familyMembersListRef.current);
            // If this is our own message that is still in optimistic `isSending` state, replace the matching temp item
            const pendingIdx = prev.findIndex(
              m =>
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
          setMessages(prev => prev.map(m => m.id === payload.new.id ? {
            ...m,
            text: payload.new.text,
            image: payload.new.image_url || (payload.new.text === '[삭제된 메시지입니다]' ? null : m.image),
            image_url: payload.new.image_url,
            readBy: payload.new.read_by || []
          } : m));
        } else if (payload.eventType === 'DELETE' && payload.old) {
          setMessages(prev => prev.filter(m => m.id !== payload.old.id));
        } else {
          fetchRealMessages(familyId);
        }
      })
      .subscribe();

    const eventsChannel = supabase
      .channel(`realtime-events-${familyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `family_id=eq.${familyId}` }, () => {
        fetchRealEvents(familyId);
      })
      .subscribe();

    const pointsChannel = supabase
      .channel(`realtime-points-${familyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'family_points', filter: `family_id=eq.${familyId}` }, () => {
        fetchRealPoints(familyId);
      })
      .subscribe();

    const responsesChannel = supabase
      .channel(`realtime-responses-${familyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'small_talk_responses', filter: `family_id=eq.${familyId}` }, () => {
        fetchRealSmallTalk(familyId);
      })
      .subscribe();

    const topicsChannel = supabase
      .channel(`realtime-topics-${familyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'small_talk_topics' }, () => {
        fetchRealSmallTalk(familyId);
      })
      .subscribe();

    const profilesChannel = supabase
      .channel(`realtime-profiles-${familyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `family_id=eq.${familyId}` }, () => {
        fetchRealProfiles(familyId);
      })
      .subscribe();

    const shoppingChannel = supabase
      .channel(`realtime-shopping-${familyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_items', filter: `family_id=eq.${familyId}` }, () => {
        fetchRealShoppingItems(familyId);
      })
      .subscribe();

    const chatRoomsChannel = supabase
      .channel(`realtime-chat-rooms-${familyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_rooms', filter: `family_id=eq.${familyId}` }, () => {
        fetchRealChatRooms(familyId);
      })
      .subscribe();

    const petmongChannel = supabase
      .channel(`realtime-petmong-${familyId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'petmong_characters' }, (payload) => {
        const row = (payload.new || payload.old) as any;
        if (!row || !row.family_id || row.family_id === familyId) {
          fetchRealPetmongCharacters(familyId);
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'petmong_activities' }, (payload) => {
        const row = payload.new as any;
        if (!row || !row.family_id || row.family_id === familyId) {
          const actionType = row?.action_type || '';
          if (actionType.startsWith('VITALS_UPDATE:')) {
            try {
              const rawJson = actionType.substring('VITALS_UPDATE:'.length).split('__by__')[0];
              const incomingVitals = JSON.parse(rawJson);
              if (incomingVitals && typeof incomingVitals === 'object') {
                setPetVitals(prev => ({ ...prev, ...incomingVitals }));
                AsyncStorage.setItem(`@famlink_game_vitals_${familyId}`, JSON.stringify(incomingVitals)).catch(() => {});
              }
            } catch (e) {
              console.log('Error parsing realtime vitals:', e);
            }
          }
        }
      })
      .subscribe();

    // Supabase Realtime Presence Channel (Online Status)
    const currentKey = session?.user?.id || profile?.id || profile?.role || currentUser;
    const presenceChannel = supabase.channel(`presence-${familyId}`, {
      config: {
        presence: { key: currentKey },
      },
    });

    presenceChannel
      .on('presence', { event: 'sync' }, () => {
        const state = presenceChannel.presenceState();
        const keys = Object.keys(state);
        setOnlineUsers(keys);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({
            online_at: new Date().toISOString(),
            user_id: currentKey,
            role: profile?.role || currentUser,
          });
        }
      });

    return () => {
      supabase.removeChannel(messagesChannel);
      supabase.removeChannel(eventsChannel);
      supabase.removeChannel(pointsChannel);
      supabase.removeChannel(responsesChannel);
      supabase.removeChannel(topicsChannel);
      supabase.removeChannel(profilesChannel);
      supabase.removeChannel(shoppingChannel);
      supabase.removeChannel(chatRoomsChannel);
      supabase.removeChannel(petmongChannel);
      supabase.removeChannel(presenceChannel);
    };
  }, [session?.user?.id, profile?.family_id]);

  // Push Notification Setup & Listeners
  useEffect(() => {
    if (isSupabaseReady && session?.user?.id && profile?.family_id) {
      registerForPushNotificationsAsync().then(async (token) => {
        if (token) {
          try {
            await (supabase
              .from('profiles')
              .update({ push_token: token })
              .eq('id', session.user.id) as any);
          } catch (e) {
            console.log('Push token update error:', e);
          }
        }
      });
    }
  }, [session?.user?.id, profile?.family_id]);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(response => {
      const targetScreen = response?.notification?.request?.content?.data?.screen;
      if (typeof targetScreen === 'string') {
        setCurrentScreen(targetScreen);
      }
    });
    return () => subscription.remove();
  }, []);

  const notifyFamilyMembers = async (title: string, body: string, targetScreen: string = 'chat') => {
    if (!isSupabaseReady || !profile?.family_id || !session?.user?.id) return;
    try {
      const { data: members } = await supabase
        .from('profiles')
        .select('push_token')
        .eq('family_id', profile.family_id)
        .neq('id', session.user.id);

      if (members && members.length > 0) {
        members.forEach(m => {
          if (m.push_token) {
            sendExpoPushNotification(m.push_token, title, body, { screen: targetScreen });
          }
        });
      }
    } catch (e) {
      console.log('Push notification send error:', e);
    }
  };

  // Load Real Supabase Profile on Login (로컬 캐시 선반영으로 초기 대기 제거)
  const handleRealUserLogin = async (currentSession: Session) => {
    const cacheKey = `@famlink_cached_profile_${currentSession.user.id}`;
    try {
      const cachedRaw = await AsyncStorage.getItem(cacheKey);
      if (cachedRaw) {
        const cachedProfile = JSON.parse(cachedRaw);
        if (cachedProfile?.id) {
          setProfile(cachedProfile);
          setCurrentUser(cachedProfile.role || 'mom');
        }
      }
    } catch (_) {}

    try {
      const { data: userProfile, error } = await supabase
        .from('profiles')
        .select('*, families(family_code, created_at)')
        .eq('id', currentSession.user.id)
        .single();

      if (error) throw error;

      const formatted: UserProfile = {
        ...userProfile,
        email: currentSession.user.email,
        family_code: userProfile.families?.family_code || 'FAM-NONE',
        family_created_at: userProfile.families?.created_at || userProfile.created_at || new Date().toISOString(),
      };
      setProfile(formatted);
      setCurrentUser(formatted.role || 'mom');
      AsyncStorage.setItem(cacheKey, JSON.stringify(formatted)).catch(() => {});

      // 활성 유저 지표(DAU/MAU) 및 접속 플랫폼 비동기 기록
      Promise.resolve(
        supabase
          .from('profiles')
          .update({
            last_active_at: new Date().toISOString(),
            platform: Platform.OS,
            app_version: '1.0.4',
          })
          .eq('id', currentSession.user.id)
      ).catch(() => {});
    } catch (e) {
      console.log('Error fetching user profile from database', e);
    }
  };

  // Real Database Query Functions (로컬 캐시 0.1초 즉시 오픈 + 2단계 비동기 동기화)
  const fetchRealDatabaseData = async (familyId: string) => {
    const fastCacheKey = `@famlink_fast_home_cache_${familyId}`;
    const petmongCacheKey = `@famlink_cached_petmong_${familyId}`;
    let hasWarmCache = false;

    try {
      const [cachedStr, cachedPetmongStr] = await Promise.all([
        AsyncStorage.getItem(fastCacheKey),
        AsyncStorage.getItem(petmongCacheKey),
      ]);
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
    setAppLoading(false);

    // 2단계: 무거운 데이터(채팅 200개, 커스텀 채팅방, 반려몽 Base64 이미지, 스몰톡 전체 목록, 포토북 1권 캐시)는 백그라운드에서 비동기 로드
    Promise.all([
      fetchRealSmallTalk(familyId),
      fetchRealMessages(familyId),
      fetchRealChatRooms(familyId),
      fetchRealPetmongCharacters(familyId, profile?.id),
      fetchRealPetVitals(familyId),
      preloadFamilyPhotobookData(familyId),
    ]).catch((err) => {
      console.warn('Background sync warning:', err);
    });
  };

  // 커스텀 가족 채팅방 목록 DB 조회 (public.chat_rooms 우선 + 200건 제한 없는 [방생성] 메시지 폴백)
  const fetchRealChatRooms = async (familyId: string) => {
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

    if (mergedMap.size > 0) {
      const remoteList = Array.from(mergedMap.values());
      setCustomRooms(prev => {
        const nextMap = new Map<string, any>();
        remoteList.forEach(r => nextMap.set(r.id, r));
        prev.forEach(r => {
          if (r?.id && !nextMap.has(r.id)) nextMap.set(r.id, r);
        });
        const nextList = Array.from(nextMap.values());
        AsyncStorage.setItem('FAMLINK_CUSTOM_ROOMS', JSON.stringify(nextList)).catch(() => {});
        return nextList;
      });
    }
  };

  const persistPetmongCache = (familyId: string, chars: PetmongCharacter[]) => {
    if (!familyId) return;
    const petmongCacheKey = `@famlink_cached_petmong_${familyId}`;
    try {
      const raw = JSON.stringify(chars);
      AsyncStorage.setItem(petmongCacheKey, raw).catch(() => {
        // QuotaExceededError 방어: 대용량 Base64 image_url은 IndexedDB stage 캐시에서 복원되므로 경량 메타데이터만 저장
        const lightweight = chars.map(c => ({
          ...c,
          image_url: c.image_url && c.image_url.length > 4096 ? '' : c.image_url,
        }));
        AsyncStorage.setItem(petmongCacheKey, JSON.stringify(lightweight)).catch(() => {});
      });
    } catch (_) {}
  };

  const fetchRealPetmongCharacters = async (familyId: string, userId: string = profile?.id || '') => {
    try {
      const { data, error } = await supabase
        .from('petmong_characters')
        .select('*')
        .eq('family_id', familyId)
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('Error fetching petmong characters:', error);
        return;
      }

      if (data && data.length > 0) {
        const guard = petmongOptimisticGuardRef.current;
        const isGuardFresh = guard && Date.now() - guard.updatedAt < 8000;
        const merged = isGuardFresh
          ? data.map((c: any) => {
              if (c.id !== guard.id) return c;
              const isGuardAhead =
                guard.level > (c.level || 1) ||
                (guard.level === (c.level || 1) && guard.exp > (c.exp || 0));
              return isGuardAhead ? { ...c, level: guard.level, exp: guard.exp } : c;
            })
          : data;
        setPetmongCharacters(merged);
        persistPetmongCache(familyId, merged);
      } else if (familyId && (userId || session?.user?.id)) {
        const creatorId = userId || session?.user?.id;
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
      setIsPetmongReady(true);
    }
  };

  const fetchRealPetVitals = async (familyId: string) => {
    try {
      // 1. 빠른 렌더링을 위해 로컬 캐시 우선 적용
      const cached = await AsyncStorage.getItem(`@famlink_game_vitals_${familyId}`);
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (parsed && typeof parsed === 'object') setPetVitals(parsed);
        } catch (e) {}
      }

      // 2. Supabase DB에서 가장 최근에 저장된 가족 반려몽 생체 게이지 조회
      const { data, error } = await supabase
        .from('petmong_activities')
        .select('action_type, created_at')
        .eq('family_id', familyId)
        .ilike('action_type', 'VITALS_UPDATE:%')
        .order('created_at', { ascending: false })
        .limit(1);

      if (data && data.length > 0 && !error) {
        const rawJson = data[0].action_type.substring('VITALS_UPDATE:'.length).split('__by__')[0];
        const serverVitals = JSON.parse(rawJson);
        if (serverVitals && typeof serverVitals === 'object') {
          const calculatedVitals = calculateDecayedPetVitals(serverVitals, data[0].created_at);

          setPetVitals(calculatedVitals as any);
          AsyncStorage.setItem(`@famlink_game_vitals_${familyId}`, JSON.stringify(calculatedVitals)).catch(() => {});
        }
      }
    } catch (err) {
      console.log('Error fetching pet vitals:', err);
    }
  };

  // 다마고치 앱 실행 중 실시간 자연 소모 및 자정(새로운 날) 감지 타이머 (5분 주기)
  useEffect(() => {
    if (!profile?.family_id) return;
    let lastCheckedDate = getTodayString();

    const decayInterval = setInterval(() => {
      // 1. 자정 전환 감지 시 집안일 루틴 자동 갱신 및 만료 1회성 항목 자동 정리
      const currentDate = getTodayString();
      if (currentDate !== lastCheckedDate && profile?.family_id) {
        lastCheckedDate = currentDate;
        fetchRealShoppingItems(profile.family_id);
      }

      // 2. 반려몽 자연 소모
      setPetVitals(prev => {
        if (!prev) return prev;
        const next = {
          ...prev,
          hunger: Math.max(15, (prev.hunger || 80) - 1),
          happiness: Math.max(15, (prev.happiness || 85) - 1),
          cleanliness: Math.max(15, Math.round(((prev.cleanliness || 90) - 0.5) * 10) / 10),
          energy: Math.max(15, Math.round(((prev.energy || 95) - 0.5) * 10) / 10),
        };
        AsyncStorage.setItem(`@famlink_game_vitals_${profile.family_id}`, JSON.stringify(next)).catch(() => {});
        return next;
      });
    }, 5 * 60 * 1000);

    return () => clearInterval(decayInterval);
  }, [profile?.family_id]);

  const handleUpdatePetVitals = (updater: any) => {
    setPetVitals(prev => {
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      const familyId = profile?.family_id;
      if (familyId) {
        AsyncStorage.setItem(`@famlink_game_vitals_${familyId}`, JSON.stringify(next)).catch(() => {});

        // 디바운스(1.2초) 적용하여 과도한 DB Insert 방지 및 최신 상태 확정 저장
        if (vitalsSyncTimerRef.current) clearTimeout(vitalsSyncTimerRef.current);
        vitalsSyncTimerRef.current = setTimeout(async () => {
          try {
            const charId = petmongCharacters.length > 0 ? petmongCharacters[0].id : null;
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

  // 거실(인테리어) 탭 진입 시 다른 가족이 변경한 반려몽 최신 데이터 즉시 동기화
  useEffect(() => {
    if (currentScreen === 'interior' && profile?.family_id) {
      fetchRealPetmongCharacters(profile.family_id);
    }
  }, [currentScreen, profile?.family_id]);

  const fetchRealProfiles = async (familyId: string) => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('family_id', familyId);
    if (data) setFamilyMembersList(data);
  };

  const fetchRealPoints = async (familyId: string) => {
    const { data } = await supabase
      .from('family_points')
      .select('points')
      .eq('family_id', familyId)
      .single();
    if (data) setPoints(data.points);

    // 포인트 원장(point_transactions) 이력 동기화
    try {
      const { data: txRows } = await supabase
        .from('point_transactions')
        .select('*')
        .eq('family_id', familyId)
        .order('created_at', { ascending: false })
        .limit(50);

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
          };
        });
        setPointHistory(mappedHistory);
      }
    } catch (_) {}
  };

  const fetchRealMessages = async (familyId: string) => {
    const { data } = await supabase
      .from('messages')
      .select('*, profiles(name, avatar, color, role)')
      .eq('family_id', familyId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (data) {
      const formatted = [...data].reverse().map((row) => formatSupabaseMessageRow(row));
      setMessages(prev => {
        // Retain any pending optimistic messages that haven't landed in DB yet
        const pending = prev.filter(m => m.isSending);
        if (pending.length === 0) return formatted;
        const dbIds = new Set(formatted.map(d => d.id));
        const stillPending = pending.filter(m => !dbIds.has(m.id));
        return [...formatted, ...stillPending];
      });
    }
  };

  const fetchRealEvents = async (familyId: string) => {
    const { data } = await supabase
      .from('events')
      .select('*, profiles(id, name, avatar, color, role)')
      .eq('family_id', familyId);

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
  };

  const normalizeRecurringItems = normalizeRecurringShoppingItems;

  const fetchRealShoppingItems = async (familyId: string) => {
    const { data } = await supabase
      .from('shopping_items')
      .select('*')
      .eq('family_id', familyId)
      .order('created_at', { ascending: false });
    if (data) {
      const normalized = normalizeRecurringItems(data);
      setShoppingItems(normalized);
    }
  };

  const fetchRealSmallTalk = async (familyId: string) => {
    let dbTopics: any[] = [];
    try {
      dbTopics = await fetchSmallTalkTopicsFromDB(familyId);
    } catch (e) {
      console.warn('Error fetching small talk topics from DB:', e);
    }
    const todayTopic = stripEmojis(getTopicForDateFromList(dbTopics, new Date()));

    const { data: respData } = await supabase
      .from('small_talk_responses')
      .select('profile_id, topic, text')
      .eq('family_id', familyId)
      .order('created_at', { ascending: true });

    const responsesMap: Record<string, string> = {};
    if (respData) {
      respData.forEach((resp: any) => {
        if (resp.profile_id && (resp.topic === todayTopic || stripEmojis(resp.topic) === todayTopic)) {
          responsesMap[resp.profile_id] = resp.text;
        }
      });
    }

    const totalMembers = familyMembersList.length || 4;
    const answeredCount = Object.keys(responsesMap).length;
    const complete = totalMembers > 0 && answeredCount >= totalMembers;

    setSmallTalk({
      topic: todayTopic,
      responses: responsesMap,
      pointsAwarded: complete,
    });
  };

  // 반려몽 상태 변경 시 로컬 캐시 동기화 (앱 재실행 시 빈 거실 배너 깜빡임 0초 차단)
  useEffect(() => {
    const familyId = profile?.family_id;
    if (!familyId || !isSupabaseReady || petmongCharacters.length === 0) return;
    persistPetmongCache(familyId, petmongCharacters);
  }, [profile?.family_id, petmongCharacters]);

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
  const loadLocalMockState = async () => {
    try {
      const savedData = await AsyncStorage.getItem('FAMLINK_STATE');
      const todayTopic = getTopicForToday();
      if (savedData) {
        const parsed = JSON.parse(savedData);
        setPoints(parsed.points ?? INITIAL_MOCK_DATA.points);
        const rawLoadedMessages = parsed.messages ?? INITIAL_MOCK_DATA.messages;
        const sanitizedLoadedMessages = rawLoadedMessages.map((m: any) => ({
          ...m,
          text: typeof m.text === 'string'
            ? m.text
            : (typeof m.text === 'object' && m.text !== null
                ? (m.text.bookTitle
                    ? `📦 [실물 포토북 주문] "${m.text.bookTitle}" (수령인: ${m.text.recipient || '가족'}님)`
                    : JSON.stringify(m.text))
                : String(m.text || '')),
        }));
        setMessages(sanitizedLoadedMessages);
        const filteredEvents = (parsed.events ?? []).filter((e: any) => e && e.id !== 'e1' && e.id !== 'e2' && !e.title?.includes('가족 저녁 외식') && !e.title?.includes('엄마 생신'));
        setEvents(filteredEvents);
        setShoppingItems(normalizeRecurringItems(parsed.shoppingItems ?? INITIAL_MOCK_SHOPPING));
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
        setShoppingItems(normalizeRecurringItems(INITIAL_MOCK_SHOPPING));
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
        const exists = baseMembers.some(m => m.role === mockProfileObj.role);
        const members = exists
          ? baseMembers.map(m => m.role === mockProfileObj.role ? { ...m, ...mockProfileObj } : m)
          : [...baseMembers, { id: mockProfileObj.id || 'm-user', ...mockProfileObj }];
        setFamilyMembersList(members);
      } else {
        setFamilyMembersList(baseMembers);
      }
    } catch (e) {
      console.log('Error loading mock states', e);
    }
  };

  // Auth Completed trigger from AuthScreen
  const handleAuthComplete = async (newSession: any, newProfile: any) => {
    setSession(newSession);
    setProfile(newProfile);
    setCurrentUser(newProfile?.role || 'mom');

    // 🍎 Apple Reviewer Account (FAM-APPLE01): 10 스몰톡 문답 및 5장 앨범 사진 사전 장전
    if (newProfile?.family_code === 'FAM-APPLE01') {
      const reviewerMembers = [
        { id: 'rev-dad', name: '아빠(심사관)', avatar: '👨‍💼', color: '#4A90E2', role: 'dad', mood: '😊', status_text: '심사관 환영합니다!' },
        { id: 'rev-child', name: '자녀(심사관)', avatar: '👦', color: '#2ECC71', role: 'son', mood: '✨', status_text: '오늘도 즐거운 하루!' },
        { id: 'rev-mom', name: '엄마', avatar: '👩‍🦰', color: '#FF6B47', role: 'mom', mood: '🥰', status_text: '가족 모두 사랑해요' },
        { id: 'rev-daughter', name: '딸', avatar: '👧', color: '#F39C12', role: 'daughter', mood: '🌸', status_text: '책 읽는 중' },
      ];
      setFamilyMembersList(reviewerMembers);

      // 스몰톡 10개 문답 및 완료 상태 보장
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

      // 앨범 샘플 사진 5장 프리로드
      setMessages(prev => {
        if (prev.filter(m => m.image || m.image_url).length >= 5) return prev;
        const reviewerPhotos = [
          { id: 'rev-p1', sender: 'dad', senderName: '아빠', text: '가족 봄나들이 추억 🌸', image: 'https://images.unsplash.com/photo-1511895426328-dc8714191300?w=600&auto=format&fit=crop&q=80', timestamp: '오전 10:15', created_at: new Date().toISOString() },
          { id: 'rev-p2', sender: 'mom', senderName: '엄마', text: '주말 브런치 식사 ☕', image: 'https://images.unsplash.com/photo-1543353071-873f17a7a088?w=600&auto=format&fit=crop&q=80', timestamp: '오후 12:30', created_at: new Date().toISOString() },
          { id: 'rev-p3', sender: 'son', senderName: '자녀', text: '공원 자전거 라이딩 🚴', image: 'https://images.unsplash.com/photo-1476820865390-c52aeebb9891?w=600&auto=format&fit=crop&q=80', timestamp: '오후 03:20', created_at: new Date().toISOString() },
          { id: 'rev-p4', sender: 'daughter', senderName: '딸', text: '생일 파티 케이크 🎂', image: 'https://images.unsplash.com/photo-1530103862676-de8c9debad1d?w=600&auto=format&fit=crop&q=80', timestamp: '오후 06:00', created_at: new Date().toISOString() },
          { id: 'rev-p5', sender: 'dad', senderName: '아빠', text: '저녁 노을 바닷가 산책 🌅', image: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&auto=format&fit=crop&q=80', timestamp: '오후 07:45', created_at: new Date().toISOString() },
        ];
        return [...reviewerPhotos, ...prev];
      });
    }

    if (!isSupabaseReady) {
      await AsyncStorage.setItem('MOCK_SESSION', JSON.stringify(newSession));
      await AsyncStorage.setItem('MOCK_PROFILE', JSON.stringify(newProfile));
      await loadLocalMockState();
    }
  };

  const handleLogout = async () => {
    if (isSupabaseReady) {
      await supabase.auth.signOut();
    } else {
      await AsyncStorage.removeItem('MOCK_SESSION');
      await AsyncStorage.removeItem('MOCK_PROFILE');
      setSession(null);
      setProfile(null);
    }
  };

  // Apple Guideline 5.1.1(v) 회원 탈퇴 (Account Deletion - auth.users & profiles 완전 삭제)
  const handleDeleteAccount = async () => {
    if (isSupabaseReady && profile?.id) {
      try {
        const userId = profile.id;
        // 1. 프로필 삭제 (profiles -> cascade 로 messages, small_talk_responses 등 삭제됨)
        const { error: profileDelError } = await supabase
          .from('profiles')
          .delete()
          .eq('id', userId);

        if (profileDelError) {
          console.warn('Profile delete error:', profileDelError.message);
        }

        // 2. auth.users 계정 자체 완전 삭제 RPC 호출 (동일 이메일 재가입 보장)
        const { error: rpcError } = await supabase.rpc('delete_user_account');
        if (rpcError) {
          console.warn('delete_user_account RPC note (fallback to signOut):', rpcError.message);
        }

        // 3. Auth 세션 로그아웃 및 로컬 캐시 정리
        await supabase.auth.signOut();
        await AsyncStorage.clear();
        setSession(null);
        setProfile(null);
        Alert.alert('탈퇴 완료', '회원 탈퇴 및 개인정보 삭제가 완료되었습니다. 그동안 FamLink를 이용해 주셔서 감사합니다.');
      } catch (e) {
        console.error('Account deletion failed:', e);
        showError(e, '회원 탈퇴 처리 중 오류가 발생했습니다.');
      }
    } else {
      // 로컬/시뮬레이션 모드 탈퇴
      await AsyncStorage.clear();
      setSession(null);
      setProfile(null);
      Alert.alert('탈퇴 완료', '회원 탈퇴 및 로컬 데이터가 모두 안전하게 삭제되었습니다.');
    }
  };

  const saveLocalState = async (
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
  };

  const logPointTransaction = async (type: string, amount: number, title: string, newBalance: number, category: string = 'etc') => {
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const actorName = profile?.name || (familyMembersList.find(m => m.id === currentUser)?.name) || '가족';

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

    setPointHistory(prev => {
      const updated = [newTx, ...prev];
      saveLocalState(newBalance, messages, events, smallTalk, shoppingItems, updated);
      return updated;
    });

    // Supabase 포인트 원장 테이블(point_transactions)에 비동기 적재
    if (isSupabaseReady && profile?.family_id) {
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

  // Feature Action Handlers
  const handleUpdateMood = async (moodEmoji: string, statusTextStr: string = '') => {
    if (isSupabaseReady && profile) {
      try {
        const { error } = await supabase
          .from('profiles')
          .update({ mood: moodEmoji, status_text: statusTextStr })
          .eq('id', profile.id);
        if (error) throw error;
        setProfile({ ...profile, mood: moodEmoji, status_text: statusTextStr });
        setFamilyMembersList(prev => prev.map(m => m.id === profile.id ? { ...m, mood: moodEmoji, status_text: statusTextStr } : m));
      } catch (e) {
        showError(e, '기분 업데이트에 실패했습니다.');
      }
    } else {
      const updatedProfile = { ...profile, mood: moodEmoji, status_text: statusTextStr } as any;
      setProfile(updatedProfile);
      const myIdentifier = profile?.id || currentUser;
      const updatedMembers = familyMembersList.map(m =>
        (m.id === myIdentifier || (m.role === myIdentifier && !m.id)) ? { ...m, mood: moodEmoji, status_text: statusTextStr } : m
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
        setFamilyMembersList(prev => prev.map(m => m.id === profile.id ? { ...m, ...updates } : m));
        Alert.alert('프로필 저장 완료 ✨', '프로필 정보가 성공적으로 변경되었습니다!');
      } catch (e) {
        showError(e, '프로필 업데이트에 실패했습니다.');
      }
    } else {
      const updatedProfile = { ...profile, ...updates } as any;
      setProfile(updatedProfile);
      const myIdentifier = profile?.id || currentUser;
      const updatedMembers = familyMembersList.map(m =>
        (m.id === myIdentifier || (m.role === myIdentifier && !m.id)) ? { ...m, ...updates } : m
      );
      setFamilyMembersList(updatedMembers);
      Alert.alert('프로필 저장 완료 ✨', '프로필 정보가 변경되었습니다.');
    }
  };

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
          console.warn('Initial insert with extra columns failed, falling back to core columns:', error.message);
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
          setShoppingItems(prev =>
            prev.map(i =>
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

  const handleAwardPetmongExp = async (targetUserId: any, expGain: number = 20, reason: string = '') => {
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

    petmongOptimisticGuardRef.current = {
      id: targetChar.id,
      level: newLevel,
      exp: newExp,
      updatedAt: Date.now(),
    };

    const updatedChar = { ...targetChar, exp: newExp, level: newLevel };

    setPetmongCharacters(prev => prev.map(c => 
      c.id === targetChar.id ? updatedChar : c
    ));

    if (isSupabaseReady && targetChar.id) {
      try {
        await supabase
          .from('petmong_characters')
          .update({ exp: newExp, level: newLevel })
          .eq('id', targetChar.id);

        if (reason && profile?.family_id) {
          await supabase.from('petmong_activities').insert({
            family_id: profile.family_id,
            actor_id: targetChar.id,
            action_type: reason,
          });
        }
      } catch (err) {
        console.log('Error updating petmong exp:', err);
      }
    }

    if (leveledUp) {
      const oldStage = getEvolutionStage(oldLevel);
      const newStage = getEvolutionStage(newLevel);
      if (newStage.stage > oldStage.stage) {
        Alert.alert(
          '✨ 축하합니다! 우리 반려몽 진화! ✨',
          `우리 가족의 수호 반려몽 ${targetChar.name}이(가) [${newStage.stageTitle}] 단계로 멋지게 진화했습니다! 온 가족의 사랑이 결실을 맺었어요! 🐾💖`
        );
      } else {
        Alert.alert(
          '🎊 우리 가족 반려몽 레벨업! 🎊',
          `우리 가족의 수호 반려몽 ${targetChar.name}의 레벨이 Lv.${newLevel}로 올랐습니다! 다음 성장까지 함께 힘내요! 🌱`
        );
      }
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
          i => i.points_earned &&
               (i.completed_date === todayStr || (i.completed_at && i.completed_at.startsWith(todayStr)))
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
    const finalCompletedDate = targetCompleted ? (item.completed_date || todayStr) : null;
    const finalCompletedAt = targetCompleted ? (item.completed_at || nowIso) : null;

    const localItemUpdate = {
      is_completed: targetCompleted,
      completed_by: completedByStr,
      points_earned: finalPointsEarned,
      completed_date: finalCompletedDate,
      completed_at: finalCompletedAt,
    };

    // Optimistic local state update
    const updated = shoppingItems.map(i =>
      i.id === item.id ? { ...i, ...localItemUpdate } : i
    );
    setShoppingItems(updated);
    if (willEarnPoints) setPoints(newPoints);

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id);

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
          await supabase
            .from('family_points')
            .update({ points: newPoints })
            .eq('family_id', profile.family_id);
          logPointTransaction('earn', itemPoints, `함께/집안일 완료 (${item.title})`, newPoints, 'quest');
        }
      } catch (e) {
        console.error('Toggle shopping item error:', e);
      }
    } else {
      if (willEarnPoints) {
        logPointTransaction('earn', itemPoints, `함께/집안일 완료 (${item.title})`, newPoints, 'quest');
      }
      saveLocalState(newPoints, messages, events, smallTalk, updated, pointHistory);
    }
  };

  const handleDeleteItem = async (id: string | number) => {
    const updated = shoppingItems.filter(i => i.id !== id);
    setShoppingItems(updated);

    const isUuid = typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    if (isSupabaseReady && isUuid) {
      try {
        const { error } = await supabase
          .from('shopping_items')
          .delete()
          .eq('id', id);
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
    const itemsToDelete = shoppingItems.filter(i => i.is_completed && (!i.repeat_type || i.repeat_type === 'none'));
    const completedIds = itemsToDelete.map(i => i.id);

    if (completedIds.length === 0) {
      Alert.alert('알림', '삭제할 1회성 완료 항목이 없습니다.\n매일/반복 할 일은 일일 루틴 유지를 위해 목록에 보존됩니다.');
      return;
    }

    const updated = shoppingItems.filter(i => !completedIds.includes(i.id));
    setShoppingItems(updated);

    if (isSupabaseReady) {
      try {
        const uuidList = completedIds.filter(id =>
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
        );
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
    const updated = shoppingItems.map(i => i.id === item.id ? { ...i, repeat_type: nextType } : i);
    setShoppingItems(updated);

    Alert.alert(
      '반복 설정 변경',
      nextType === 'daily'
        ? `'${item.title}' 항목이 [매일 반복]으로 설정되었습니다.\n매일 자정에 새로운 오늘 할 일로 자동 갱신됩니다.`
        : `'${item.title}' 항목의 반복이 해제되어 1회성 항목으로 변경되었습니다.`
    );

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id);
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

  const handleDeductPoints = async (cost: number, reason: string = '포인트 사용'): Promise<boolean> => {
    const newPoints = Math.max(0, points - cost);
    setPoints(newPoints);
    logPointTransaction('spend', cost, reason, newPoints, 'general');

    if (isSupabaseReady && profile?.family_id) {
      await supabase
        .from('family_points')
        .update({ points: newPoints })
        .eq('family_id', profile.family_id);
    }
    return true;
  };

  const handleAwardFamilyPoints = async (earnedAmount: number, reason: string = '반려몽 행복 수확'): Promise<boolean> => {
    if (earnedAmount <= 0) return false;
    const newPoints = points + earnedAmount;
    setPoints(newPoints);
    logPointTransaction('earn', earnedAmount, reason, newPoints, 'petmong');

    if (isSupabaseReady && profile?.family_id) {
      try {
        await supabase
          .from('family_points')
          .update({ points: newPoints })
          .eq('family_id', profile.family_id);
      } catch (e) {
        console.log('Error awarding family points:', e);
      }
    } else {
      saveLocalState(newPoints, messages, events, smallTalk, shoppingItems, pointHistory);
    }
    return true;
  };

  // Messaging Action (Optimistic 0ms UI Rendering + Background Sync)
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
      senderObj: profile ? {
        id: profile.id,
        name: profile.name,
        avatar: profile.avatar,
        color: profile.color,
      } : undefined,
      senderName: profile?.name || null,
      text: typeof messageData.text === 'string'
        ? messageData.text
        : (typeof messageData.text === 'object' && messageData.text !== null
            ? JSON.stringify(messageData.text)
            : String(messageData.text || '')),
      image: messageData.image || null,
      image_url: messageData.image || null,
      room_id: messageData.roomId || 'family-group',
      timestamp,
      created_at: now.toISOString(),
      readBy: [profile?.id || currentUser],
      isSending: true,
    };

    // 🚀 Optimistic Instant Render: message appears in UI immediately (0ms delay)
    setMessages(prev => [...prev, optimisticMsg]);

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
          setMessages(prev => {
            const alreadyInsertedByRealtime = prev.some(m => m.id === insertedData.id);
            if (alreadyInsertedByRealtime) {
              return prev.filter(m => m.id !== tempId);
            }
            return prev.map(m => m.id === tempId ? {
              ...m,
              id: insertedData.id,
              image: insertedData.image_url || m.image,
              image_url: insertedData.image_url || m.image_url,
              isSending: false,
            } : m);
          });
        }

        const isDirect = messageData.roomId?.startsWith('direct-');
        const notifTitle = isDirect ? `${profile ? profile.name : currentUser}님의 1:1 메시지 💬` : '가족 단톡방 💬';
        notifyFamilyMembers(
          notifTitle,
          `${profile ? profile.name : currentUser}: ${messageData.text || '사진을 보냈습니다.'}`,
          'chat'
        );
      } catch (e) {
        // Rollback optimistic message if failed
        setMessages(prev => prev.filter(m => m.id !== tempId));
        showError(e, '메시지 전송에 실패했습니다. 사진 크기가 너무 크거나 네트워크 문제가 발생했을 수 있습니다.');
      }
    } else {
      setMessages(prev => prev.map(m => m.id === tempId ? { ...m, isSending: false } : m));
      saveLocalState(points, [...messages, { ...optimisticMsg, isSending: false }], events, smallTalk);
    }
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

    const unreadMsgs = messages.filter(m => {
      if (!checkRoomMatch(m.room_id)) return false;
      const readList = m.readBy || [];
      const hasRead = readList.includes(myId) || (profile?.id && readList.includes(profile.id)) || readList.includes(currentUser);
      return !hasRead;
    });

    if (unreadMsgs.length === 0) return;

    // Immediately update local state for snappy UI
    const updatedMessages = messages.map(m => {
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
        const isUuid = (id: any) =>
          typeof id === 'string' &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

        await Promise.all(
          unreadMsgs
            .filter(msg => isUuid(msg.id))
            .map(msg => {
              const currentReadBy = Array.isArray(msg.readBy) ? msg.readBy : [];
              if (currentReadBy.includes(profile.id)) return Promise.resolve();
              const newReadBy = [...currentReadBy, profile.id];
              return supabase
                .from('messages')
                .update({ read_by: newReadBy })
                .eq('id', msg.id);
            })
        );
      } catch (e) {
        console.warn('Failed to update read_by in Supabase:', e);
      }
    } else {
      saveLocalState(points, updatedMessages, events, smallTalk);
    }
  };

  const handleCreateCustomRoom = async (newRoom: any) => {
    const updated = [newRoom, ...customRooms.filter(r => r.id !== newRoom.id)];
    setCustomRooms(updated);
    try {
      await AsyncStorage.setItem('FAMLINK_CUSTOM_ROOMS', JSON.stringify(updated));
    } catch (e) {
      console.error('Failed to save custom room', e);
    }

    // 1. public.chat_rooms 테이블에 영구 저장 (대화가 200건 넘어가도 유실되지 않음)
    if (isSupabaseReady && profile?.family_id && newRoom?.id) {
      Promise.resolve(
        supabase.from('chat_rooms').upsert(
          {
            id: newRoom.id,
            family_id: profile.family_id,
            name: newRoom.name || '가족 대화방',
            member_ids: Array.isArray(newRoom.memberIds) ? newRoom.memberIds : [],
            created_by: profile.id || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'family_id,id' }
        )
      ).catch(() => {});
    }

    // 2. 클라우드 실시간 동기화: 모든 가족 기기에 새 대화방 생성 메타 메시지 브로드캐스트
    await handleSendMessage({
      text: `[방생성] ${JSON.stringify(newRoom)}`,
      roomId: newRoom.id,
    });
  };

  const handleUpdateMessageVote = useCallback(async (messageId: any, newText: string) => {
    setMessages(prev => prev.map(m => m.id === messageId ? { ...m, text: newText } : m));
    if (isSupabaseReady) {
      try {
        await supabase
          .from('messages')
          .update({ text: newText })
          .eq('id', messageId);
      } catch (err) {
        console.warn('Failed to update poll/reaction/edited message:', err);
      }
    }
  }, []);

  const handleDeleteMessage = useCallback(async (messageId: any, mode?: string) => {
    if (mode === 'all') {
      // 모두에게서 삭제 (전송 취소)
      setMessages(prev => prev.map(m => m.id === messageId ? {
        ...m,
        text: '[삭제된 메시지입니다]',
        image: null,
        image_url: null
      } : m));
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
      setMessages(prev => prev.filter(m => m.id !== messageId));
    }
  }, []);

  // Calendar Actions
  const handleAddEvent = async (eventData: any) => {
    const tempId = `evt-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const newEvent = {
      id: tempId,
      profile_id: session?.user?.id || profile?.id,
      creatorObj: profile,
      creator: profile?.name || profile?.role || currentUser || '나',
      title: eventData.title,
      date: eventData.date,
      endDate: eventData.endDate || eventData.date,
      time: eventData.time || '18:00',
      category: eventData.category || '가족',
    };

    // 🚀 Optimistic Instant UI Update (0ms delay) - Calendar reflects instantly
    const updated = [...events, newEvent];
    setEvents(updated);

    if (isSupabaseReady && profile?.family_id && session?.user?.id) {
      try {
        const payload: any = {
          family_id: profile.family_id,
          profile_id: session.user.id,
          title: eventData.title,
          date: eventData.date,
          end_date: eventData.endDate || eventData.date,
          time: eventData.time || '18:00',
          category: eventData.category || '가족',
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
          setEvents(prev =>
            prev.map(e =>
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
                    creator: dbRow.profiles?.name || dbRow.profiles?.role || profile?.name || '가족',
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
  };

  const handleDeleteEvent = async (id: string | number) => {
    if (isSupabaseReady) {
      try {
        const { error } = await supabase
          .from('events')
          .delete()
          .eq('id', id);
        if (error) throw error;
      } catch (e) {
        showError(e, '일정 삭제에 실패했습니다.');
      }
    } else {
      const updated = events.filter(e => e.id !== id);
      setEvents(updated);
      saveLocalState(points, messages, updated, smallTalk);
    }
  };

  const handleUpdateEvent = async (id: string | number, eventData: any) => {
    if (isSupabaseReady) {
      try {
        const payload: any = {
          title: eventData.title,
          date: eventData.date,
          end_date: eventData.endDate || eventData.date,
          time: eventData.time,
          category: eventData.category,
        };

        const { error } = await supabase
          .from('events')
          .update(payload)
          .eq('id', id);

        if (error) {
          if (error.code === 'PGRST204' || (error.message && error.message.includes('end_date'))) {
            delete payload.end_date;
            const { error: fallbackError } = await supabase
              .from('events')
              .update(payload)
              .eq('id', id);
            if (fallbackError) throw fallbackError;
          } else {
            throw error;
          }
        }
      } catch (e) {
        showError(e, '일정 수정에 실패했습니다.');
      }
    } else {
      const updated = events.map(e => (e.id === id ? { ...e, ...eventData, endDate: eventData.endDate || eventData.date } : e));
      setEvents(updated);
      saveLocalState(points, messages, updated, smallTalk);
    }
  };

  // Small Talk Actions
  const handleAddResponse = async (user: any, answerText: string = ''): Promise<boolean> => {
    if (isSupabaseReady && profile?.family_id) {
      try {
        const myId = session?.user?.id || profile?.id;
        const isFirstAnswer = !smallTalk.responses?.[myId || user];

        const { error } = await supabase
          .from('small_talk_responses')
          .insert({
            family_id: profile.family_id,
            profile_id: myId,
            topic: stripEmojis(smallTalk.topic),
            text: answerText,
          });
        if (error) throw error;
 
        const updatedResponses = {
          ...smallTalk.responses,
          ...(myId ? { [myId]: answerText } : { [user]: answerText }),
        };
        const totalMembers = familyMembersList.length || 4;
        const answeredCount = familyMembersList.length > 0
          ? familyMembersList.filter(m => updatedResponses[m.id]).length
          : Object.keys(updatedResponses).length;
        const complete = totalMembers > 0 && answeredCount >= totalMembers;

        // Tokenomics: +5P for individual answer, +30P bonus if all family complete!
        let addedPoints = 0;
        if (isFirstAnswer) {
          addedPoints += 5;
        }
        const willAwardAllBonus = complete && !smallTalk.pointsAwarded;
        if (willAwardAllBonus) {
          addedPoints += 30;
        }

        if (addedPoints > 0) {
          const newPoints = points + addedPoints;
          const { error: ptsError } = await supabase
            .from('family_points')
            .update({ points: newPoints })
            .eq('family_id', profile.family_id);

          if (!ptsError) {
            setPoints(newPoints);
            const myName = profile?.name || user;
            if (isFirstAnswer) {
              logPointTransaction('earn', 5, `${myName}님의 스몰톡 답변 (+5P)`, newPoints - (willAwardAllBonus ? 30 : 0), 'smalltalk');
            }
            if (willAwardAllBonus) {
              setCelebrationVisible(true);
              logPointTransaction('earn', 30, '스몰톡 가족 전원 완료 보너스 (+30P)', newPoints, 'smalltalk');
            }
          }
        }

        setSmallTalk(prev => ({
          ...prev,
          responses: updatedResponses,
          pointsAwarded: complete || prev.pointsAwarded,
        }));
      } catch (e) {
        showError(e, '답변 등록에 실패했습니다.');
      }
    } else {
      const isFirstAnswer = !smallTalk.responses?.[user];
      const updatedResponses = {
        ...smallTalk.responses,
        [user]: answerText,
      };

      const totalMembers = familyMembersList.length || 4;
      const answeredCount = Object.keys(updatedResponses).length;
      const isCompleted = answeredCount === totalMembers;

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
        logPointTransaction('earn', 5, `${myName}님의 스몰톡 답변 (+5P)`, newPoints - (willAwardAllBonus ? 30 : 0), 'smalltalk');
      }
      if (willAwardAllBonus) {
        logPointTransaction('earn', 30, '스몰톡 가족 전원 완료 보너스 (+30P)', newPoints, 'smalltalk');
      }
      setPoints(newPoints);
      setSmallTalk(updatedSmallTalk);
      saveLocalState(newPoints, messages, events, updatedSmallTalk);
    }
    return true;
  };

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
          }
        }
      ]
    );
  };

  const switchUser = (memberOrKey: any) => {
    if (typeof memberOrKey === 'object' && memberOrKey !== null) {
      setCurrentUser(memberOrKey.id || memberOrKey.role || 'mom');
      if (memberOrKey.name) {
        setProfile(prev => prev ? { ...prev, ...memberOrKey } : memberOrKey);
      }
    } else {
      setCurrentUser(memberOrKey);
      const match = familyMembersList.find(m => m.id === memberOrKey || m.role === memberOrKey);
      if (match) {
        setProfile(prev => prev ? { ...prev, ...match } : match);
      }
    }
    setUserModalVisible(false);
  };

  const stableHandleToggleItem = useStableCallback(handleToggleItem);
  const stableHandleAddItem = useStableCallback(handleAddItem);
  const stableHandleDeleteItem = useStableCallback(handleDeleteItem);
  const stableHandleClearCompletedItems = useStableCallback(handleClearCompletedItems);
  const stableHandleToggleRepeat = useStableCallback(handleToggleRepeat);
  const stableHandleSendOrderNotice = useStableCallback(handleSendOrderNotice);
  const stableHandleDeductPoints = useStableCallback(handleDeductPoints);
  const stableHandleAwardFamilyPoints = useStableCallback(handleAwardFamilyPoints);
  const stableHandleSendMessage = useStableCallback(handleSendMessage);
  const stableHandleMarkMessagesAsRead = useStableCallback(handleMarkMessagesAsRead);
  const stableHandleCreateCustomRoom = useStableCallback(handleCreateCustomRoom);
  const stableHandleAddEvent = useStableCallback(handleAddEvent);
  const stableHandleDeleteEvent = useStableCallback(handleDeleteEvent);
  const stableHandleUpdateEvent = useStableCallback(handleUpdateEvent);
  const stableHandleAddResponse = useStableCallback(handleAddResponse);
  const stableHandleAwardPetmongExp = useStableCallback(handleAwardPetmongExp);
  const stableHandleUpdatePetVitals = useStableCallback(handleUpdatePetVitals);
  const stableHandleUpdateMood = useStableCallback(handleUpdateMood);
  const stableHandleUpdateProfile = useStableCallback(handleUpdateProfile);
  const stableHandleLogout = useStableCallback(handleLogout);
  const stableHandleDeleteAccount = useStableCallback(handleDeleteAccount);
  const handleNavigateFamily = useCallback(() => setCurrentScreen('family'), []);

  const renderActiveScreen = () => {
    return (
      <View style={styles.flexOne}>
        {visitedScreens.has('home') && (
          <View
            style={[
              styles.screenLayer,
              currentScreen === 'home' ? styles.screenLayerVisible : styles.screenLayerHidden,
            ]}
            pointerEvents={currentScreen === 'home' ? 'auto' : 'none'}
          >
            <HomeScreen
              points={points}
              events={events}
              messages={messages}
              currentUser={currentUser}
              currentUserProfile={profile}
              familyMembers={familyMembersList}
              shoppingItems={shoppingItems}
              petmongCharacters={petmongCharacters}
              petVitals={petVitals}
              smallTalkState={smallTalk}
              noticeBannerText={
                systemConfig.notice_banner_enabled
                  ? systemConfig.notice_banner_text
                  : ''
              }
              onNavigateScreen={setCurrentScreen}
              onToggleQuest={stableHandleToggleItem}
              onAwardPoints={stableHandleAwardFamilyPoints}
              onAddResponse={stableHandleAddResponse}
            />
          </View>
        )}
        {visitedScreens.has('chat') && (
          <View
            style={[
              styles.screenLayer,
              currentScreen === 'chat' ? styles.screenLayerVisible : styles.screenLayerHidden,
            ]}
            pointerEvents={currentScreen === 'chat' ? 'auto' : 'none'}
          >
            <ChatScreen
              isActive={currentScreen === 'chat'}
              messages={messages}
              currentUser={currentUser}
              currentUserProfile={profile}
              onSendMessage={stableHandleSendMessage}
              onMarkAsRead={stableHandleMarkMessagesAsRead}
              memberCount={familyMembersList.length}
              familyMembers={familyMembersList}
              smallTalk={smallTalk}
              onNavigateScreen={setCurrentScreen}
              customRooms={customRooms}
              onCreateCustomRoom={stableHandleCreateCustomRoom}
              onAddEvent={stableHandleAddEvent}
              onAddShoppingItem={stableHandleAddItem}
              onAddChore={stableHandleAddItem}
              onUpdateMessageVote={handleUpdateMessageVote}
              onDeleteMessage={handleDeleteMessage}
            />
          </View>
        )}
        {visitedScreens.has('interior') && (
          <View
            style={[
              styles.screenLayer,
              currentScreen === 'interior' ? styles.screenLayerVisible : styles.screenLayerHidden,
            ]}
            pointerEvents={currentScreen === 'interior' ? 'auto' : 'none'}
          >
            <InteriorScreen
              points={points}
              onDeductPoints={stableHandleDeductPoints}
              onAwardPoints={stableHandleAwardFamilyPoints}
              currentUser={currentUser}
              currentUserProfile={profile}
              familyId={profile?.family_id}
              petmongCharacters={petmongCharacters}
              setPetmongCharacters={setPetmongCharacters}
              isPetmongLoading={!isPetmongReady}
              onAwardExp={stableHandleAwardPetmongExp}
              familyMembers={familyMembersList}
              petVitals={petVitals}
              onUpdateVitals={stableHandleUpdatePetVitals}
              messages={messages}
              smallTalkState={smallTalk}
              onNavigateScreen={setCurrentScreen}
            />
          </View>
        )}
        {visitedScreens.has('smalltalk') && (
          <View
            style={[
              styles.screenLayer,
              currentScreen === 'smalltalk' ? styles.screenLayerVisible : styles.screenLayerHidden,
            ]}
            pointerEvents={currentScreen === 'smalltalk' ? 'auto' : 'none'}
          >
            <SmallTalkScreen
              smallTalkState={smallTalk}
              currentUser={currentUser}
              currentUserProfile={profile}
              points={points}
              pointHistory={pointHistory}
              onAddResponse={stableHandleAddResponse}
              familyMembers={familyMembersList}
              messages={messages}
              onSendOrderNotice={stableHandleSendOrderNotice}
              shoppingItems={shoppingItems}
              onAddItem={stableHandleAddItem}
              onToggleItem={stableHandleToggleItem}
              onDeleteItem={stableHandleDeleteItem}
              onClearCompleted={stableHandleClearCompletedItems}
              onToggleRepeat={stableHandleToggleRepeat}
              petCharacter={petmongCharacters && petmongCharacters.length > 0 ? petmongCharacters[0] : null}
              onAwardPetExp={stableHandleAwardPetmongExp}
              onAwardPoints={stableHandleAwardFamilyPoints}
            />
          </View>
        )}
        {visitedScreens.has('calendar') && (
          <View
            style={[
              styles.screenLayer,
              currentScreen === 'calendar' ? styles.screenLayerVisible : styles.screenLayerHidden,
            ]}
            pointerEvents={currentScreen === 'calendar' ? 'auto' : 'none'}
          >
            <CalendarScreen
              events={events}
              currentUser={currentUser}
              currentUserProfile={profile}
              familyMembers={familyMembersList}
              onAddEvent={stableHandleAddEvent}
              onUpdateEvent={stableHandleUpdateEvent}
              onDeleteEvent={stableHandleDeleteEvent}
            />
          </View>
        )}
        {visitedScreens.has('album') && (
          <View
            style={[
              styles.screenLayer,
              currentScreen === 'album' ? styles.screenLayerVisible : styles.screenLayerHidden,
            ]}
            pointerEvents={currentScreen === 'album' ? 'auto' : 'none'}
          >
            <PhotoAlbumScreen
              currentUser={currentUser}
              familyMembers={familyMembersList}
              messages={messages}
              smallTalkState={smallTalk}
              currentUserProfile={profile}
              onSendOrderNotice={stableHandleSendOrderNotice}
              points={points}
              onDeductPoints={stableHandleDeductPoints}
              petmongCharacters={petmongCharacters}
            />
          </View>
        )}
        {visitedScreens.has('family') && (
          <View
            style={[
              styles.screenLayer,
              currentScreen === 'family' ? styles.screenLayerVisible : styles.screenLayerHidden,
            ]}
            pointerEvents={currentScreen === 'family' ? 'auto' : 'none'}
          >
            <FamilyScreen
              familyCode={profile?.family_code}
              familyMembersList={familyMembersList}
              currentUserProfile={profile}
              onUpdateMood={stableHandleUpdateMood}
              onUpdateProfile={stableHandleUpdateProfile}
              onlineUsers={onlineUsers}
              onLogout={stableHandleLogout}
              onDeleteAccount={stableHandleDeleteAccount}
              onNavigateScreen={setCurrentScreen}
              onAwardPoints={stableHandleAwardFamilyPoints}
            />
          </View>
        )}
        {visitedScreens.has('shopping') && (
          <View
            style={[
              styles.screenLayer,
              currentScreen === 'shopping' ? styles.screenLayerVisible : styles.screenLayerHidden,
            ]}
            pointerEvents={currentScreen === 'shopping' ? 'auto' : 'none'}
          >
            <ShoppingListScreen
              shoppingItems={shoppingItems}
              currentUserProfile={profile}
              familyMembers={familyMembersList}
              onAddItem={stableHandleAddItem}
              onToggleItem={stableHandleToggleItem}
              onDeleteItem={stableHandleDeleteItem}
              onClearCompleted={stableHandleClearCompletedItems}
              onToggleRepeat={stableHandleToggleRepeat}
            />
          </View>
        )}
      </View>
    );
  };

  // Loading indicator for database syncing
  if (appLoading) {
    return (
      <SafeAreaProvider>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B47" />
          <Text style={styles.loadingText}>가족 데이터를 동기화하는 중...</Text>
        </View>
      </SafeAreaProvider>
    );
  }

  // Not authenticated screen routing
  if (!session || !profile) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
          <AuthScreen onAuthComplete={handleAuthComplete} />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  // 원격 긴급 점검 모드 제어 (관리자 계정은 점검 중에도 통과)
  if (systemConfig.maintenance_mode && profile.role !== 'admin') {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
          <View style={[styles.loadingContainer, { paddingHorizontal: 28 }]}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: '#1C1917', marginBottom: 10 }}>
              시스템 점검 안내 🛠️
            </Text>
            <Text style={{ fontSize: 14, color: '#78716C', textAlign: 'center', lineHeight: 21 }}>
              {systemConfig.maintenance_message ||
                '현재 서비스 안정화를 위한 시스템 점검 중입니다. 잠시 후 다시 이용해 주세요.'}
            </Text>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  const activeMember = profile || { name: currentUser, avatar: '👦', color: '#8E8E93' };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <ExpoStatusBar style="dark" />

        {/* Top Navbar */}
        <AppTopNavbar
          points={points}
          isSupabaseReady={isSupabaseReady}
          activeMember={activeMember}
          profileName={profile.name}
          onPressProfile={handleNavigateFamily}
        />

        {/* 본문 영역만 KeyboardAvoidingView로 감싸고 하단 탭바(Footer)는 외부로 분리 */}
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={0}
          style={styles.flexOne}
        >
          <View style={styles.screenArea}>
            <AppErrorBoundary onReset={() => setCurrentScreen('home')}>
              {renderActiveScreen()}
            </AppErrorBoundary>
          </View>
        </KeyboardAvoidingView>

        {!isKeyboardVisible && (
          <AppBottomTabbar
            currentScreen={currentScreen}
            onSelectScreen={setCurrentScreen}
          />
        )}

        {/* Global Simulator User Switcher & Mission Complete Celebration Modals */}
        <AppGlobalModals
          userModalVisible={userModalVisible}
          setUserModalVisible={setUserModalVisible}
          familyMembersList={familyMembersList}
          profile={profile}
          currentUser={currentUser}
          switchUser={switchUser}
          handleResetData={handleResetData}
          celebrationVisible={celebrationVisible}
          setCelebrationVisible={setCelebrationVisible}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

