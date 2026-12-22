import { useState, useEffect, useRef } from 'react';
import { Alert, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import type { Session } from '@supabase/supabase-js';
import { supabase, isSupabaseReady } from '../lib/supabase';
import {
  showError,
  setErrorLoggerContext,
  fetchSystemConfig,
  DEFAULT_SYSTEM_CONFIG,
  AppSystemConfig,
} from '../utils/errorHandler';
import { registerForPushNotificationsAsync } from '../utils/notifications';
import { isValidUuid } from '../utils/dateValidation';
import type { FamilyMember, UserProfile } from '../types/domain';
import { useStableCallback } from './useStableCallback';

export interface UseAuthAndSystemOptions {
  currentScreen: string;
  setCurrentScreen: (screen: string) => void;
  onLoadLocalMockState: () => Promise<void>;
  onApplyAppleReviewerSeed: () => void;
}

export function useAuthAndSystem({
  currentScreen,
  setCurrentScreen,
  onLoadLocalMockState,
  onApplyAppleReviewerSeed,
}: UseAuthAndSystemOptions) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [appLoading, setAppLoading] = useState<boolean>(true);
  const [currentUser, setCurrentUser] = useState<string>('mom');
  const [systemConfig, setSystemConfig] = useState<AppSystemConfig>(DEFAULT_SYSTEM_CONFIG);

  const loadLocalMockStateRef = useRef(onLoadLocalMockState);
  loadLocalMockStateRef.current = onLoadLocalMockState;

  const applyAppleReviewerSeedRef = useRef(onApplyAppleReviewerSeed);
  applyAppleReviewerSeedRef.current = onApplyAppleReviewerSeed;

  // 에러 로거 컨텍스트 동기화 (프로필 미생성 상태에서 auth.uid만 전달되어 app_error_logs FK 409 발생하는 것 방지)
  useEffect(() => {
    setErrorLoggerContext({
      familyId: profile?.family_id || null,
      userId: profile?.id || null,
      userName: profile?.name || currentUser || null,
      screen: currentScreen,
    });
  }, [profile?.family_id, profile?.id, profile?.name, currentUser, currentScreen]);

  // Load Real Supabase Profile on Login (로컬 캐시 선반영으로 초기 대기 제거)
  const handleRealUserLogin = async (currentSession: Session) => {
    const authUserId = currentSession?.user?.id;
    if (!authUserId) return;

    const cacheKey = `@famlink_cached_profile_${authUserId}`;
    try {
      const cachedRaw = await AsyncStorage.getItem(cacheKey);
      if (cachedRaw) {
        const cachedProfile = JSON.parse(cachedRaw);
        if (cachedProfile?.id && cachedProfile.id === authUserId && cachedProfile.family_code !== 'MOCKED-CODE') {
          setProfile(cachedProfile);
          setCurrentUser(cachedProfile.role || 'mom');
        }
      }
    } catch (_) {}

    try {
      let userProfile: any = null;
      const { data: joinedProfile, error } = await supabase
        .from('profiles')
        .select('*, families(family_code, created_at)')
        .eq('id', authUserId)
        .maybeSingle();

      if (!error && joinedProfile?.id) {
        userProfile = joinedProfile;
      } else {
        // families 조인 오류 시 profiles 단건 재조회로 복구
        const { data: fallbackProfile, error: fallbackError } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', authUserId)
          .maybeSingle();

        if (fallbackError) throw fallbackError;
        if (fallbackProfile?.id) {
          userProfile = fallbackProfile;
        }
      }

      if (!userProfile?.id) {
        // 프로필이 DB에 존재하지 않는 고아 세션: 가짜 프로필 진입 차단
        await AsyncStorage.removeItem(cacheKey).catch(() => {});
        setProfile(null);
        return;
      }

      const formatted: UserProfile = {
        ...userProfile,
        id: userProfile.id || authUserId,
        email: currentSession.user.email,
        family_code: userProfile.families?.family_code || 'FAM-NONE',
        family_created_at:
          userProfile.families?.created_at || userProfile.created_at || new Date().toISOString(),
      };
      setProfile(formatted);
      setCurrentUser(formatted.role || 'mom');
      AsyncStorage.setItem(cacheKey, JSON.stringify(formatted)).catch(() => {});

      // 활성 유저 지표(DAU/MAU) 및 접속 플랫폼 비동기 기록 (유효한 UUID 프로필일 때만)
      if (isValidUuid(formatted.id)) {
        Promise.resolve(
          supabase
            .from('profiles')
            .update({
              last_active_at: new Date().toISOString(),
              platform: Platform.OS,
              app_version: '1.0.4',
            })
            .eq('id', formatted.id)
        ).catch(() => {});
      }
    } catch (e) {
      console.log('Error fetching user profile from database', e);
    }
  };

  // 1. Authentication State Listener & System Config Initialization
  useEffect(() => {
    let isMounted = true;
    let authSubscription: { unsubscribe: () => void } | null = null;

    const initializeAuth = async () => {
      if (!isSupabaseReady) {
        // Load offline sandbox session
        try {
          const cachedSession = await AsyncStorage.getItem('MOCK_SESSION');
          const cachedProfile = await AsyncStorage.getItem('MOCK_PROFILE');
          if (cachedSession && cachedProfile && isMounted) {
            setSession(JSON.parse(cachedSession));
            const parsedProfile = JSON.parse(cachedProfile);
            setProfile(parsedProfile);
            setCurrentUser(parsedProfile.role || 'mom');
            // Load local mock database state
            await loadLocalMockStateRef.current();
          }
        } catch (e) {
          console.log('Error loading mock session', e);
        }
        if (isMounted) setAppLoading(false);
        return;
      }

      // Real Supabase Auth Setup
      try {
        const {
          data: { session: initialSession },
        } = await supabase.auth.getSession();
        if (initialSession && isMounted) {
          setSession(initialSession);
          await handleRealUserLogin(initialSession);
        }
      } catch (err) {
        console.log('Error checking supabase session', err);
      } finally {
        if (isMounted) setAppLoading(false);
      }

      if (!isMounted) return;

      // Auth change listener (INITIAL_SESSION 중복 실행 방지)
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange(async (event, currentSession) => {
        if (event === 'INITIAL_SESSION' || !isMounted) return;
        if (currentSession) {
          setSession(currentSession);
          await handleRealUserLogin(currentSession);
        } else {
          setSession(null);
          setProfile(null);
        }
      });

      authSubscription = subscription;
    };

    initializeAuth();
    fetchSystemConfig()
      .then((cfg) => {
        if (isMounted) setSystemConfig(cfg);
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      authSubscription?.unsubscribe();
    };
  }, []);

  // Push Notification Token Registration
  useEffect(() => {
    if (
      !isSupabaseReady ||
      !isValidUuid(session?.user?.id) ||
      !isValidUuid(profile?.family_id)
    ) {
      return;
    }
    let isCancelled = false;
    const userId = session!.user.id;
    registerForPushNotificationsAsync()
      .then(async (token) => {
        if (token && !isCancelled) {
          try {
            await (supabase
              .from('profiles')
              .update({ push_token: token })
              .eq('id', userId) as any);
          } catch (e) {
            console.log('Push token update error:', e);
          }
        }
      })
      .catch(() => {});
    return () => {
      isCancelled = true;
    };
  }, [session?.user?.id, profile?.family_id]);

  // Push Notification Tap Listener
  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const targetScreen = response?.notification?.request?.content?.data?.screen;
      if (typeof targetScreen === 'string') {
        setCurrentScreen(targetScreen);
      }
    });
    return () => subscription.remove();
  }, [setCurrentScreen]);

  // Auth Completed trigger from AuthScreen
  const handleAuthComplete = useStableCallback(async (newSession: any, newProfile: any) => {
    const resolvedId = newProfile?.id || newSession?.user?.id;
    const isReviewerMock = newProfile?.family_code === 'FAM-APPLE01';

    if (isSupabaseReady && !isReviewerMock && (!resolvedId || newProfile?.family_code === 'MOCKED-CODE')) {
      await supabase.auth.signOut().catch(() => {});
      setSession(null);
      setProfile(null);
      Alert.alert(
        '프로필 확인 필요',
        '유효한 프로필 정보를 불러오지 못했습니다. 다시 로그인해 주세요.'
      );
      return;
    }

    const safeProfile = newProfile
      ? {
          ...newProfile,
          id: resolvedId,
        }
      : null;

    setSession(newSession);
    setProfile(safeProfile);
    setCurrentUser(safeProfile?.role || 'mom');

    // 🍎 Apple Reviewer Account (FAM-APPLE01): 10 스몰톡 문답 및 5장 앨범 사진 사전 장전
    if (safeProfile?.family_code === 'FAM-APPLE01') {
      applyAppleReviewerSeedRef.current();
    }

    if (!isSupabaseReady) {
      await AsyncStorage.setItem('MOCK_SESSION', JSON.stringify(newSession));
      await AsyncStorage.setItem('MOCK_PROFILE', JSON.stringify(safeProfile));
      await loadLocalMockStateRef.current();
    }
  });

  const handleLogout = useStableCallback(async () => {
    if (isSupabaseReady) {
      await supabase.auth.signOut();
    } else {
      await AsyncStorage.removeItem('MOCK_SESSION');
      await AsyncStorage.removeItem('MOCK_PROFILE');
      setSession(null);
      setProfile(null);
    }
  });

  // Apple Guideline 5.1.1(v) 회원 탈퇴 (Account Deletion - auth.users & profiles 완전 삭제)
  const handleDeleteAccount = useStableCallback(async () => {
    if (isSupabaseReady && (profile?.id || session?.user?.id)) {
      try {
        // 1. delete_user_account RPC로 profiles + auth.users를 원자적으로 완전 삭제
        const { error: rpcError } = await supabase.rpc('delete_user_account');
        if (rpcError) {
          console.error('delete_user_account RPC failed:', rpcError);
          const isMissingRpc =
            rpcError.code === 'PGRST202' ||
            String(rpcError.message || '').toLowerCase().includes('could not find the function');
          showError(
            rpcError,
            isMissingRpc
              ? '회원 탈퇴 서버 기능(delete_user_account)이 아직 적용되지 않았습니다. 관리자에게 문의해 주세요.'
              : '회원 탈퇴 처리에 실패했습니다. 계정이 삭제되지 않았으니 잠시 후 다시 시도해 주세요.',
            'delete_account_rpc'
          );
          return;
        }

        // 2. RPC 성공 시에만 Auth 세션 로그아웃 및 로컬 캐시 정리
        await supabase.auth.signOut().catch(() => {});
        await AsyncStorage.clear();
        setSession(null);
        setProfile(null);
        Alert.alert(
          '탈퇴 완료',
          '회원 탈퇴 및 개인정보 삭제가 완료되었습니다. 그동안 FamLink를 이용해 주셔서 감사합니다.'
        );
      } catch (e) {
        console.error('Account deletion failed:', e);
        showError(e, '회원 탈퇴 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.', 'delete_account');
      }
    } else {
      // 로컬/시뮬레이션 모드 탈퇴
      await AsyncStorage.clear();
      setSession(null);
      setProfile(null);
      Alert.alert('탈퇴 완료', '회원 탈퇴 및 로컬 데이터가 모두 안전하게 삭제되었습니다.');
    }
  });

  const switchUser = useStableCallback(
    (memberOrKey: any, familyMembersList: FamilyMember[], onComplete?: () => void) => {
      if (typeof memberOrKey === 'object' && memberOrKey !== null) {
        setCurrentUser(memberOrKey.id || memberOrKey.role || 'mom');
        if (memberOrKey.name) {
          setProfile((prev) => (prev ? { ...prev, ...memberOrKey } : memberOrKey));
        }
      } else {
        setCurrentUser(memberOrKey);
        const match = familyMembersList.find(
          (m) => m.id === memberOrKey || m.role === memberOrKey
        );
        if (match) {
          setProfile((prev) => (prev ? { ...prev, ...match } : match));
        }
      }
      onComplete?.();
    }
  );

  return {
    session,
    setSession,
    profile,
    setProfile,
    appLoading,
    setAppLoading,
    currentUser,
    setCurrentUser,
    systemConfig,
    handleAuthComplete,
    handleLogout,
    handleDeleteAccount,
    switchUser,
  };
}
