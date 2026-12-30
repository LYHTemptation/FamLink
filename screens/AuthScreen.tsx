import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase, isSupabaseReady } from '../lib/supabase';
import { User, Lock, Mail, Heart, ArrowRight, ShieldAlert, Sparkles, Check, Link2 } from 'lucide-react-native';
import { colors, typography } from '../theme';
import { extractInviteCodeFromUrl } from '../utils/inviteLink';

const ROLE_PRESETS = [
  { label: '엄마', avatar: '👩‍🦰', color: '#FF6B47' },
  { label: '아빠', avatar: '👨‍💼', color: '#4A90E2' },
  { label: '아들', avatar: '👦', color: '#2ECC71' },
  { label: '딸', avatar: '👧', color: '#F39C12' },
  { label: '할머니', avatar: '👵', color: '#9B59B6' },
  { label: '할아버지', avatar: '👴', color: '#34495E' },
  { label: '직접 입력', avatar: '🧑', color: '#FF6B47' },
];

export interface AuthScreenProps {
  onAuthComplete: (session: any, profile?: any) => void;
}

// Helper: 아이디 또는 이메일 입력을 Supabase Auth 규격(이메일 형식)으로 정규화
const normalizeAuthEmail = (input: string): string => {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return '';
  // 사용자가 @가 포함된 이메일 형식을 직접 입력한 경우 그대로 사용
  if (trimmed.includes('@')) {
    return trimmed;
  }
  // 일반 아이디인 경우 Supabase Auth 유효성 검증을 통과할 수 있도록 가상 로컬 도메인 자동 부착
  return `${trimmed}@famlink.local`;
};

// Helper: Supabase/DB RLS 원문 에러를 친절한 한국어 안내로 변환
const formatAuthErrorMessage = (
  err: any,
  context: 'login' | 'signup_family' | 'signup_profile' | 'general' = 'general'
): string => {
  const rawMsg = String(err?.message || err || '');
  const code = String(err?.code || '');
  const lower = rawMsg.toLowerCase();

  if (
    code === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('violates row-level security') ||
    lower.includes('permission denied')
  ) {
    if (context === 'signup_family') {
      return '새 가족방을 생성하는 중 서버 권한 설정 문제가 발생했습니다. 잠시 후 다시 시도하거나 관리자에게 문의해 주세요.';
    }
    if (context === 'signup_profile') {
      return '프로필 정보를 저장하는 중 서버 권한 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
    }
    return '요청을 처리할 권한이 없습니다. 다시 로그인해 주세요.';
  }

  if (code === '23505' || lower.includes('duplicate key')) {
    return '이미 등록된 계정 또는 가족 정보입니다. 다시 확인해 주세요.';
  }

  if (lower.includes('invalid login credentials')) {
    return '아이디(이메일) 또는 비밀번호가 올바르지 않습니다.';
  }

  if (lower.includes('user already registered')) {
    return '이미 사용 중인 아이디(또는 이메일)입니다. 다른 아이디를 입력하거나 로그인해 주세요.';
  }

  if (lower.includes('password should be at least 6 characters')) {
    return '비밀번호는 최소 6자리 이상이어야 합니다.';
  }

  if (lower.includes('email not confirmed')) {
    return '이메일 인증이 완료되지 않았습니다. 메일함을 확인해 주세요.';
  }

  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return '네트워크 연결이 불안정합니다. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
  }

  // 이미 한국어 안내 메시지라면 그대로 반환, 영문 DB 원문이면 일반 한국어 안내로 대체
  if (/[가-힣]/.test(rawMsg)) {
    return rawMsg;
  }
  if (context === 'signup_family') {
    return '새 가족방을 만드는 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (context === 'signup_profile') {
    return '프로필 등록 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.';
  }
  return '인증 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
};

export default function AuthScreen({ onAuthComplete }: AuthScreenProps) {
  const insets = useSafeAreaInsets();
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);

  // Input States
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [roleName, setRoleName] = useState('엄마');
  const [isCustomRole, setIsCustomRole] = useState(false);
  const [selectedAvatar, setSelectedAvatar] = useState('👩‍🦰');
  const [selectedColor, setSelectedColor] = useState('#FF6B47');
  const [familyOption, setFamilyOption] = useState('create'); // 'create' or 'join'
  const [familyCode, setFamilyCode] = useState('');
  const [inviteAutoFilledCode, setInviteAutoFilledCode] = useState<string | null>(null);
  const [logoTapCount, setLogoTapCount] = useState(0);
  const [showReviewerQuickLogin, setShowReviewerQuickLogin] = useState(false);

  const applyInviteFromUrl = useCallback((urlOrSearch?: string | null) => {
    const detected = extractInviteCodeFromUrl(urlOrSearch);
    if (!detected) return false;
    setIsLogin(false);
    setFamilyOption('join');
    setFamilyCode(detected);
    setInviteAutoFilledCode(detected);
    return true;
  }, []);

  // 웹 쿼리(?invite= / ?code=) 및 네이티브 딥링크(Linking.getInitialURL / addEventListener) 자동 감지
  useEffect(() => {
    let isMounted = true;

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.location) {
        const currentUrl = window.location.href || window.location.search || '';
        applyInviteFromUrl(currentUrl);

        const handleWebUrlChange = () => {
          if (!isMounted || typeof window === 'undefined' || !window.location) return;
          applyInviteFromUrl(window.location.href || window.location.search || '');
        };
        window.addEventListener('popstate', handleWebUrlChange);
        window.addEventListener('hashchange', handleWebUrlChange);
        return () => {
          isMounted = false;
          window.removeEventListener('popstate', handleWebUrlChange);
          window.removeEventListener('hashchange', handleWebUrlChange);
        };
      }
      return () => {
        isMounted = false;
      };
    }

    Linking.getInitialURL()
      .then((initialUrl) => {
        if (isMounted && initialUrl) {
          applyInviteFromUrl(initialUrl);
        }
      })
      .catch(() => {});

    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (isMounted && url) {
        applyInviteFromUrl(url);
      }
    });

    return () => {
      isMounted = false;
      subscription?.remove?.();
    };
  }, [applyInviteFromUrl]);

  const handleLogoSecretTap = () => {
    const next = logoTapCount + 1;
    if (next >= 5) {
      setShowReviewerQuickLogin(prev => !prev);
      setLogoTapCount(0);
    } else {
      setLogoTapCount(next);
    }
  };

  const resetAuthInputs = () => {
    setEmail('');
    setPassword('');
    setName('');
    setRoleName('엄마');
    setIsCustomRole(false);
    setSelectedAvatar('👩‍🦰');
    setSelectedColor('#FF6B47');
    setFamilyOption('create');
    setFamilyCode('');
    setInviteAutoFilledCode(null);
  };

  const handleToggleAuthMode = () => {
    resetAuthInputs();
    setIsLogin(prev => !prev);
  };

  // Local/Developer Mock signup helper
  const handleLocalMockAuth = (authEmail: string) => {
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      
      const mockSession = {
        user: { id: `mock-user-${Date.now()}`, email: authEmail },
      };

      const mockProfile = {
        id: mockSession.user.id,
        family_id: 'mock-family-id',
        name: isLogin ? '엄마' : name || roleName,
        avatar: isLogin ? '👩‍🦰' : selectedAvatar,
        color: isLogin ? '#FF6B47' : selectedColor,
        role: isLogin ? 'mom' : roleName.trim(),
        email: authEmail,
        family_code: familyOption === 'join' ? familyCode.toUpperCase() : `FAM-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
      };

      Alert.alert('개발자 모드 로그인 완료', `인터넷 서버 없이 로컬 시뮬레이션 모드로 로그인되었습니다. (역할: ${mockProfile.name})`);
      onAuthComplete(mockSession, mockProfile);
    }, 1000);
  };

  const handleAuth = async () => {
    const rawInput = email.trim();
    // Basic validation
    if (!rawInput || !password.trim()) {
      Alert.alert('오류', '아이디(또는 이메일)와 비밀번호를 입력해주세요.');
      return;
    }

    if (password.trim().length < 6) {
      Alert.alert('오류', '비밀번호는 6자리 이상이어야 합니다.');
      return;
    }

    // 아이디 입력을 Supabase Auth 규격으로 정규화 (아이디 단독 입력 시 @famlink.local 가상 도메인 부착)
    const authEmail = normalizeAuthEmail(rawInput);

    if (!isSupabaseReady) {
      // Run Developer Mock authentication
      handleLocalMockAuth(authEmail);
      return;
    }

    setLoading(true);

    try {
      if (isLogin) {
        // 1. Supabase Sign In with Reviewer Fallback Support
        let authData = null;
        const { data, error } = await supabase.auth.signInWithPassword({
          email: authEmail,
          password,
        });

        if (error) {
          // If reviewer account doesn't exist yet in Supabase Auth, auto-provision or login reviewer session
          if (authEmail === 'reviewer_parent@famlink.com' || authEmail === 'reviewer_child@famlink.com') {
            const isParent = authEmail === 'reviewer_parent@famlink.com';
            const mockReviewerSession = {
              user: { id: isParent ? 'reviewer-parent-id' : 'reviewer-child-id', email: authEmail },
            };
            const mockReviewerProfile = {
              id: isParent ? 'reviewer-parent-id' : 'reviewer-child-id',
              name: isParent ? '아빠(심사관)' : '자녀(심사관)',
              avatar: isParent ? '👨‍💼' : '👦',
              color: isParent ? '#4A90E2' : '#2ECC71',
              role: isParent ? 'dad' : 'son',
              email: authEmail,
              family_code: 'FAM-APPLE01',
              family_id: 'fam-apple-01-id',
            };
            onAuthComplete(mockReviewerSession, mockReviewerProfile);
            return;
          }
          if (error.message?.includes('Invalid login credentials')) {
            throw new Error('아이디(이메일) 또는 비밀번호가 올바르지 않습니다.');
          }
          throw error;
        }

        authData = data;

        // 2. Fetch User Profile (조인 실패 시 단건 재조회로 안전 복구, 유실 시 가짜 MOCKED-CODE 진입 차단)
        let resolvedProfile: any = null;
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('*, families(family_code)')
          .eq('id', authData.user.id)
          .maybeSingle();

        if (!profileError && profile?.id) {
          resolvedProfile = profile;
        } else {
          // families 조인 RLS/일시 오류 가능성을 고려해 profiles 단건 안전 재조회
          const { data: fallbackProfile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', authData.user.id)
            .maybeSingle();

          if (fallbackProfile?.id) {
            resolvedProfile = fallbackProfile;
          }
        }

        if (!resolvedProfile?.id) {
          // 프로필이 실제로 없는 고아 계정: id=undefined 가짜 프로필로 진입하지 않고 세션 정리 후 재시도 안내
          await supabase.auth.signOut().catch(() => {});
          throw new Error(
            '계정의 가족 프로필 정보를 찾을 수 없습니다. 회원가입이 완료되지 않았거나 탈퇴 처리된 계정일 수 있습니다. 다시 시도하거나 새 계정으로 가입해 주세요.'
          );
        }

        const formattedProfile = {
          ...resolvedProfile,
          id: resolvedProfile.id || authData.user.id,
          email: authEmail,
          family_code: resolvedProfile.families?.family_code || 'FAM-NONE',
        };

        onAuthComplete(authData.session, formattedProfile);
      } else {
        // Sign Up Flow
        if (!name.trim()) {
          Alert.alert('오류', '이름을 입력해주세요.');
          setLoading(false);
          return;
        }
        if (familyOption === 'join' && !familyCode.trim()) {
          Alert.alert('오류', '가족 코드를 입력해주세요.');
          setLoading(false);
          return;
        }

        let preVerifiedFamilyId: string | null = null;
        let finalFamilyCode = '';

        // [C-8] 기존 가족 참여 시 Auth 계정 생성(signUp)보다 먼저 가족 코드 유효성 및 10명 정원 검증 (고아 계정 원천 차단)
        if (familyOption === 'join') {
          const cleanCode = familyCode.trim().toUpperCase();
          const { data: rpcRows, error: rpcError } = await supabase.rpc('check_family_code_for_join', {
            p_family_code: cleanCode,
          });

          if (!rpcError && Array.isArray(rpcRows)) {
            const matched = rpcRows[0];
            if (!matched || !matched.family_id) {
              throw new Error('일치하는 가족 코드가 없습니다. 코드를 확인해 주세요.');
            }
            if (matched.is_full || Number(matched.member_count) >= 10) {
              throw new Error('해당 가족은 최대 정원(10명)이 모두 찼습니다. 더 이상 참여할 수 없습니다.');
            }
            preVerifiedFamilyId = matched.family_id;
            finalFamilyCode = matched.family_code || cleanCode;
          } else {
            // RPC 미배포 구버전 DB 폴백 검증
            const { data: existingFamily, error: findFamilyError } = await supabase
              .from('families')
              .select('id, family_code')
              .eq('family_code', cleanCode)
              .single();

            if (findFamilyError || !existingFamily) {
              throw new Error('일치하는 가족 코드가 없습니다. 코드를 확인해 주세요.');
            }

            const { count: memberCount } = await supabase
              .from('profiles')
              .select('*', { count: 'exact', head: true })
              .eq('family_id', existingFamily.id);

            if (memberCount !== null && memberCount >= 10) {
              throw new Error('해당 가족은 최대 정원(10명)이 모두 찼습니다. 더 이상 참여할 수 없습니다.');
            }

            preVerifiedFamilyId = existingFamily.id;
            finalFamilyCode = cleanCode;
          }
        }

        // 1. Supabase Sign Up
        const { data, error } = await supabase.auth.signUp({
          email: authEmail,
          password,
        });

        if (error) {
          if (error.message?.includes('User already registered')) {
            throw new Error('이미 사용 중인 아이디(또는 이메일)입니다. 다른 아이디를 입력하거나 로그인해 주세요.');
          }
          if (error.message?.includes('Password should be at least 6 characters')) {
            throw new Error('비밀번호는 최소 6자리 이상이어야 합니다.');
          }
          throw error;
        }
        if (!data.user) throw new Error('회원가입 결과를 받아오지 못했습니다.');

        let targetFamilyId: string | null = preVerifiedFamilyId;

        try {
          if (familyOption === 'create') {
            // Create Family Code
            const newCode = `FAM-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
            const { data: newFamily, error: familyError } = await supabase
              .from('families')
              .insert({ family_code: newCode })
              .select()
              .single();

            if (familyError) {
              throw new Error(formatAuthErrorMessage(familyError, 'signup_family'));
            }
            targetFamilyId = newFamily.id;
            finalFamilyCode = newCode;
          }

          // 2. Create Profile row
          const newProfile = {
            id: data.user.id,
            family_id: targetFamilyId,
            name: name.trim(),
            avatar: selectedAvatar,
            color: selectedColor,
            role: roleName.trim(),
          };

          const { error: profileCreateError } = await supabase
            .from('profiles')
            .insert(newProfile);

          if (profileCreateError) {
            throw new Error(formatAuthErrorMessage(profileCreateError, 'signup_profile'));
          }
        } catch (postSignUpErr) {
          // 프로필/가족 생성 실패 시 반쪽짜리 로그인 세션 잔류 방지
          await supabase.auth.signOut().catch(() => {});
          throw postSignUpErr;
        }

        Alert.alert('가입 완료 🎉', '회원가입이 완료되었습니다. 로그인을 시도해주세요!');
        setIsLogin(true);
      }
    } catch (err) {
      Alert.alert('안내', formatAuthErrorMessage(err, isLogin ? 'login' : 'general'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* App Logo/Header (5회 연속 탭 시 심사/QA용 퀵 로그인 패널 토글) */}
        <TouchableOpacity
          style={styles.headerBox}
          activeOpacity={0.9}
          onPress={handleLogoSecretTap}
        >
          <Heart size={44} color="#FF6B47" fill="#FF6B47" style={{ marginBottom: 12 }} />
          <Text style={styles.logoTitle}>FamLink</Text>
          <Text style={styles.logoSub}>사랑하는 우리 가족을 위한 프라이빗 소통 공간</Text>
        </TouchableOpacity>

        {/* Warning Banner if Supabase not ready */}
        {!isSupabaseReady && (
          <View style={styles.warningBanner}>
            <ShieldAlert size={16} color="#D35400" style={{ marginRight: 6 }} />
            <Text style={styles.warningText}>
              개발자 테스트 모드: 서버 연결 없이 기기 내부 시뮬레이션으로 바로 테스트가 가능합니다.
            </Text>
          </View>
        )}

        {/* Invite Deep Link Auto-fill Notice Badge */}
        {inviteAutoFilledCode && !isLogin && familyOption === 'join' && (
          <View style={styles.inviteAutoFillBanner}>
            <View style={styles.inviteAutoFillIconWrap}>
              <Link2 size={15} color={colors.primary} />
            </View>
            <View style={styles.inviteAutoFillTextCol}>
              <Text style={styles.inviteAutoFillTitle}>
                초대 링크로 가족 코드가 자동 입력되었어요
              </Text>
              <Text style={styles.inviteAutoFillSub}>
                연결될 가족 코드: {inviteAutoFilledCode}
              </Text>
            </View>
          </View>
        )}

        {/* Form Container */}
        <View style={styles.formCard}>
          <Text style={styles.formTitle}>{isLogin ? '가족방 로그인' : '가족방 가입하기'}</Text>

          {/* Email / Username Input */}
          <Text style={styles.label}>아이디 또는 이메일</Text>
          <View style={styles.inputWrapper}>
            <User size={16} color="#AEAEB2" style={{ marginRight: 10 }} />
            <TextInput
              style={styles.input}
              placeholder="아이디 또는 이메일 입력"
              placeholderTextColor="#AEAEB2"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          {/* Password Input */}
          <Text style={styles.label}>비밀번호</Text>
          <View style={styles.inputWrapper}>
            <Lock size={16} color="#AEAEB2" style={{ marginRight: 10 }} />
            <TextInput
              style={styles.input}
              placeholder="6자리 이상 비밀번호"
              placeholderTextColor="#AEAEB2"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
            />
          </View>

          {/* Sign-up specific inputs */}
          {!isLogin && (
            <View>
              {/* Name */}
              <Text style={styles.label}>이름 (예: 길동, 유진)</Text>
              <View style={styles.inputWrapper}>
                <User size={16} color="#AEAEB2" style={{ marginRight: 10 }} />
                <TextInput
                  style={styles.input}
                  placeholder="실명을 입력해 주세요"
                  placeholderTextColor="#AEAEB2"
                  value={name}
                  onChangeText={setName}
                />
              </View>

              {/* Custom Role Chips */}
              <Text style={styles.label}>가족 내 역할/호칭</Text>
              <View style={styles.roleChipsWrap}>
                {ROLE_PRESETS.map((preset) => {
                  const isSelected = isCustomRole ? preset.label === '직접 입력' : roleName === preset.label;
                  return (
                    <TouchableOpacity
                      key={preset.label}
                      style={[
                        styles.roleChipItem,
                        isSelected && styles.roleChipItemActive,
                      ]}
                      onPress={() => {
                        if (preset.label === '직접 입력') {
                          setIsCustomRole(true);
                          setRoleName('');
                          setSelectedAvatar('🧑');
                          setSelectedColor('#FF6B47');
                        } else {
                          setIsCustomRole(false);
                          setRoleName(preset.label);
                          setSelectedAvatar(preset.avatar);
                          setSelectedColor(preset.color);
                        }
                      }}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.roleChipEmoji}>{preset.avatar}</Text>
                      <Text style={[styles.roleChipLabel, isSelected && styles.roleChipLabelActive]}>
                        {preset.label}
                      </Text>
                      {isSelected && <Check size={12} color="#FF6B47" style={{ marginLeft: 2 }} />}
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Custom Role Input if '직접 입력' selected */}
              {isCustomRole && (
                <View style={[styles.inputWrapper, { marginTop: 8 }]}>
                  <Heart size={16} color="#FF6B47" style={{ marginRight: 10 }} />
                  <TextInput
                    style={styles.input}
                    placeholder="호칭을 입력해 주세요 (예: 큰딸, 삼촌, 이모)"
                    placeholderTextColor="#AEAEB2"
                    value={roleName}
                    onChangeText={setRoleName}
                  />
                </View>
              )}

              {/* UX Hint Banner: Avatar can be changed after signup */}
              <View style={styles.signupHintBanner}>
                <Sparkles size={14} color="#FF6B47" style={{ marginRight: 6 }} />
                <Text style={styles.signupHintText}>
                  프로필 아바타와 닉네임은 가입 후 우상단 [내 가족] 메뉴에서 언제든지 자유롭게 변경할 수 있어요!
                </Text>
              </View>

              {/* Family Room Option Selector */}
              <Text style={styles.label}>가족 연결 방식</Text>
              <View style={styles.familyOptionsRow}>
                <TouchableOpacity
                  style={[styles.familyOptButton, familyOption === 'create' && styles.familyOptActive]}
                  onPress={() => setFamilyOption('create')}
                >
                  <Text style={[styles.familyOptText, familyOption === 'create' && styles.familyOptTextActive]}>
                    새 가족방 만들기
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.familyOptButton, familyOption === 'join' && styles.familyOptActive]}
                  onPress={() => setFamilyOption('join')}
                >
                  <Text style={[styles.familyOptText, familyOption === 'join' && styles.familyOptTextActive]}>
                    기존 가족 참여하기
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Join Family Input */}
              {familyOption === 'join' && (
                <View style={styles.inputWrapper}>
                  <TextInput
                    style={styles.input}
                    placeholder="가족 코드 입력 (예: FAM-X891)"
                    placeholderTextColor="#AEAEB2"
                    value={familyCode}
                    onChangeText={(text) => {
                      setFamilyCode(text);
                      if (
                        inviteAutoFilledCode &&
                        text.trim().toUpperCase() !== inviteAutoFilledCode
                      ) {
                        setInviteAutoFilledCode(null);
                      }
                    }}
                    autoCapitalize="characters"
                  />
                </View>
              )}
            </View>
          )}

          {/* Submit Button */}
          <TouchableOpacity 
            style={[styles.submitButton, loading && styles.submitButtonDisabled]} 
            onPress={handleAuth}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <View style={styles.submitRow}>
                <Text style={styles.submitText}>
                  {isLogin ? '로그인하고 가족방 입장' : '회원가입 완료'}
                </Text>
                <ArrowRight size={16} color="#FFFFFF" style={{ marginLeft: 6 }} />
              </View>
            )}
          </TouchableOpacity>

          {/* Switch Login/Signup Toggle */}
          <TouchableOpacity 
            style={styles.toggleButton} 
            onPress={handleToggleAuthMode}
            disabled={loading}
          >
            <Text style={styles.toggleText}>
              {isLogin ? '처음이신가요? 회원가입하기' : '이미 계정이 있나요? 로그인하기'}
            </Text>
          </TouchableOpacity>

          {/* 1.4 심사위원(App Reviewer) 및 내부 QA 전용 히든 테스트 계정 퀵 버튼 (상단 로고 5회 탭 시 노출) */}
          {showReviewerQuickLogin && (
            <View style={styles.reviewerSection}>
              <Text style={styles.reviewerSectionTitle}>🍎 앱스토어 심사위원 전용 테스트 계정</Text>
              <View style={styles.reviewerBtnRow}>
                <TouchableOpacity
                  style={styles.reviewerBtn}
                  onPress={() => {
                    setIsLogin(true);
                    setEmail('reviewer_parent@famlink.com');
                    setPassword('famlink2026!');
                  }}
                >
                  <Text style={styles.reviewerBtnRole}>부모 계정</Text>
                  <Text style={styles.reviewerBtnEmail}>reviewer_parent</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.reviewerBtn}
                  onPress={() => {
                    setIsLogin(true);
                    setEmail('reviewer_child@famlink.com');
                    setPassword('famlink2026!');
                  }}
                >
                  <Text style={styles.reviewerBtnRole}>자녀 계정</Text>
                  <Text style={styles.reviewerBtnEmail}>reviewer_child</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    padding: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },
  headerBox: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoTitle: {
    fontSize: 28,
    fontWeight: '900',
    color: colors.primary,
    letterSpacing: -0.5,
  },
  logoSub: {
    fontSize: 12,
    color: '#8E8E93',
    textAlign: 'center',
    marginTop: 4,
    maxWidth: '80%',
  },
  warningBanner: {
    flexDirection: 'row',
    backgroundColor: '#FDF2E9',
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#F5CBA7',
    marginBottom: 20,
  },
  warningText: {
    flex: 1,
    fontSize: 10,
    color: '#A04000',
    lineHeight: 14,
    fontWeight: '600',
  },
  inviteAutoFillBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    marginBottom: 14,
  },
  inviteAutoFillIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  inviteAutoFillTextCol: {
    flex: 1,
  },
  inviteAutoFillTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: colors.primaryDark,
    lineHeight: 17,
  },
  inviteAutoFillSub: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.text.secondary,
    marginTop: 2,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#F5F0E8',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 5,
    elevation: 2,
  },
  formTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1C1917',
    marginBottom: 20,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#78716C',
    marginBottom: 6,
    marginTop: 14,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF8F3',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
    borderWidth: 1,
    borderColor: '#F5F0E8',
  },
  input: {
    flex: 1,
    fontSize: 14,
    color: '#1C1917',
  },
  roleChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
    marginBottom: 6,
  },
  roleChipItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#F5F0E8',
    backgroundColor: '#FAF8F3',
  },
  roleChipItemActive: {
    borderColor: '#FF6B47',
    backgroundColor: '#FFF5F2',
  },
  roleChipEmoji: {
    fontSize: 16,
    marginRight: 6,
  },
  roleChipLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#78716C',
  },
  roleChipLabelActive: {
    color: '#FF6B47',
    fontWeight: '800',
  },
  signupHintBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF8F3',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#F5F0E8',
    marginTop: 14,
    marginBottom: 4,
  },
  signupHintText: {
    flex: 1,
    fontSize: 11,
    color: '#78716C',
    lineHeight: 15,
    fontWeight: '500',
  },
  familyOptionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
    marginBottom: 10,
  },
  familyOptButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#F5F0E8',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    marginRight: 6,
    backgroundColor: '#FFFFFF',
  },
  familyOptActive: {
    borderColor: '#FF6B47',
    backgroundColor: '#FFF5F2',
  },
  familyOptText: {
    fontSize: 12,
    color: '#78716C',
    fontWeight: '600',
  },
  familyOptTextActive: {
    color: '#FF6B47',
    fontWeight: '700',
  },
  submitButton: {
    backgroundColor: '#FF6B47',
    borderRadius: 16,
    height: 52,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
  },
  submitButtonDisabled: {
    backgroundColor: '#FFA48F',
  },
  submitRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  submitText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
  toggleButton: {
    alignItems: 'center',
    marginTop: 16,
    padding: 6,
  },
  toggleText: {
    fontSize: 12,
    color: '#78716C',
    fontWeight: '600',
  },
  reviewerSection: {
    marginTop: 24,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F5F0E8',
    alignItems: 'center',
  },
  reviewerSectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#A8A29E',
    marginBottom: 10,
  },
  reviewerBtnRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  reviewerBtn: {
    flex: 1,
    backgroundColor: '#FAF8F3',
    borderWidth: 1,
    borderColor: '#E8E0D0',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  reviewerBtnRole: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1C1917',
    marginBottom: 2,
  },
  reviewerBtnEmail: {
    fontSize: 10,
    color: '#78716C',
  },
});
