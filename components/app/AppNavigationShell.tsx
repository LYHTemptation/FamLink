import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Keyboard,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Trophy, RotateCcw, Calendar } from 'lucide-react-native';
import {
  TabHomeIcon,
  TabQuestIcon,
  TabPetIcon,
  TabFeedIcon,
  TabBookIcon,
} from '../icons';
import UserAvatar from '../UserAvatar';
import { colors } from '../../theme';
import {
  getHomeModeStorageKey,
  normalizeHomeModeUserId,
  parseStoredHomeMode,
  subscribeHomeModeChanges,
  type StoredHomeMode,
} from '../../utils/homeMode';
import styles from './AppStyles';

const inFlightShellModeReads = new Map<string, Promise<StoredHomeMode>>();

function readStoredHomeModeShared(storageKey: string): Promise<StoredHomeMode> {
  const existing = inFlightShellModeReads.get(storageKey);
  if (existing) return existing;

  const promise = AsyncStorage.getItem(storageKey)
    .then((saved) => parseStoredHomeMode(saved) || 'default')
    .catch((): StoredHomeMode => 'default')
    .finally(() => {
      inFlightShellModeReads.delete(storageKey);
    });

  inFlightShellModeReads.set(storageKey, promise);
  return promise;
}

function useShellHomeMode(userId?: string | null): StoredHomeMode {
  const normalizedUserId = useMemo(
    () => normalizeHomeModeUserId(userId),
    [userId]
  );
  const storageKey = useMemo(
    () => getHomeModeStorageKey(normalizedUserId),
    [normalizedUserId]
  );
  const [homeMode, setHomeMode] = useState<StoredHomeMode>('default');

  useEffect(() => {
    let isMounted = true;
    let hasNewerModeUpdate = false;

    const unsubscribe = subscribeHomeModeChanges((changedUserId, nextMode) => {
      if (isMounted && changedUserId === normalizedUserId) {
        hasNewerModeUpdate = true;
        setHomeMode(nextMode);
      }
    });

    readStoredHomeModeShared(storageKey).then((resolved) => {
      if (!isMounted || hasNewerModeUpdate) return;
      setHomeMode(resolved);
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [storageKey, normalizedUserId]);

  return homeMode;
}

export interface AppTopNavbarProps {
  points: number;
  isSupabaseReady: boolean;
  activeMember: {
    id?: string;
    role?: string;
    name?: string;
    avatar?: string;
    color?: string;
  };
  profileName?: string;
  userId?: string | null;
  currentScreen?: string;
  onPressLogo?: () => void;
  onPressCalendar?: () => void;
  onPressProfile: () => void;
}

export function AppTopNavbar({
  points,
  isSupabaseReady,
  activeMember,
  profileName,
  userId,
  currentScreen,
  onPressLogo,
  onPressCalendar,
  onPressProfile,
}: AppTopNavbarProps): React.ReactElement {
  const resolvedUserId = userId ?? activeMember?.id ?? activeMember?.role ?? null;
  const homeMode = useShellHomeMode(resolvedUserId);
  const isParentsMode = homeMode === 'parents';
  const isFamilyActive = currentScreen === 'family';
  const isCalendarActive = currentScreen === 'calendar';
  const displayName = !isSupabaseReady
    ? `${activeMember.name} (시뮬)`
    : profileName || activeMember.name;

  return (
    <View style={[styles.topNavbar, isParentsMode && styles.topNavbarParents]}>
      <TouchableOpacity
        style={styles.logoRow}
        onPress={onPressLogo}
        disabled={!onPressLogo}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel="FamLink 홈으로 이동"
      >
        <Text style={[styles.logoText, isParentsMode && { fontSize: 22 }]}>
          FamLink
        </Text>
      </TouchableOpacity>

      <View style={styles.topRightControls}>
        {onPressCalendar && (
          <TouchableOpacity
            style={[
              styles.calendarHeaderBtn,
              isCalendarActive && styles.calendarHeaderBtnActive,
            ]}
            onPress={onPressCalendar}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="가족 공유 캘린더 열기"
          >
            <Calendar
              size={isParentsMode ? 17 : 15}
              color={isCalendarActive ? colors.primaryText : colors.text.secondary}
            />
          </TouchableOpacity>
        )}

        <View style={styles.pointIndicator}>
          <Trophy size={isParentsMode ? 15 : 14} color="#B45309" style={{ marginRight: 4 }} />
          <Text
            style={[
              styles.pointIndicatorText,
              isParentsMode && { fontSize: 13.5 },
            ]}
          >
            {points} P
          </Text>
        </View>

        <TouchableOpacity
          style={[
            !isSupabaseReady ? styles.userSwitcherButton : styles.userBadge,
            {
              borderColor: isFamilyActive
                ? colors.primaryText
                : activeMember.color || colors.primary,
            },
            isFamilyActive && { backgroundColor: colors.primaryLight },
          ]}
          onPress={onPressProfile}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="내 가족 메뉴 · 가족 코드, 초대, 설정"
        >
          <UserAvatar
            avatar={activeMember.avatar}
            size={isParentsMode ? 24 : 22}
            style={{ marginRight: 5 }}
          />
          <Text
            style={[
              styles.switcherName,
              isParentsMode && { fontSize: 14 },
            ]}
            numberOfLines={1}
          >
            {displayName}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export interface AppBottomTabbarProps {
  currentScreen: string;
  onSelectScreen: (screen: string) => void;
  hidden?: boolean;
  userId?: string | null;
}

export function AppBottomTabbar({
  currentScreen,
  onSelectScreen,
  hidden = false,
  userId,
}: AppBottomTabbarProps): React.ReactElement | null {
  const [keyboardOpen, setKeyboardOpen] = useState<boolean>(false);
  const homeMode = useShellHomeMode(userId);
  const isParentsMode = homeMode === 'parents';
  const tabIconSize = isParentsMode ? 22 : 20;

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  if (hidden || keyboardOpen) {
    return null;
  }

  return (
    <SafeAreaView edges={['bottom']} style={styles.tabbarContainer}>
      <View style={styles.tabbar}>
        <TouchableOpacity
          style={[
            styles.tabItem,
            isParentsMode && { paddingVertical: 6 },
            currentScreen === 'home' && styles.tabItemActive,
          ]}
          onPress={() => onSelectScreen('home')}
          activeOpacity={0.8}
        >
          <TabHomeIcon
            size={tabIconSize}
            color={currentScreen === 'home' ? colors.primaryText : colors.text.secondary}
            focused={currentScreen === 'home'}
          />
          <Text
            style={[
              styles.tabLabel,
              isParentsMode && styles.tabLabelParents,
              currentScreen === 'home' && styles.tabLabelActive,
            ]}
          >
            홈
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.tabItem,
            isParentsMode && { paddingVertical: 6 },
            currentScreen === 'smalltalk' && styles.tabItemActive,
          ]}
          onPress={() => onSelectScreen('smalltalk')}
          activeOpacity={0.8}
        >
          <TabQuestIcon
            size={tabIconSize}
            color={
              currentScreen === 'smalltalk' ? colors.primaryText : colors.text.secondary
            }
            focused={currentScreen === 'smalltalk'}
          />
          <Text
            style={[
              styles.tabLabel,
              isParentsMode && styles.tabLabelParents,
              currentScreen === 'smalltalk' && styles.tabLabelActive,
            ]}
          >
            함께
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.tabItem,
            isParentsMode && { paddingVertical: 6 },
            currentScreen === 'interior' && styles.tabItemActive,
          ]}
          onPress={() => onSelectScreen('interior')}
          activeOpacity={0.8}
        >
          <TabPetIcon
            size={tabIconSize}
            color={
              currentScreen === 'interior' ? colors.primaryText : colors.text.secondary
            }
            focused={currentScreen === 'interior'}
          />
          <Text
            style={[
              styles.tabLabel,
              isParentsMode && styles.tabLabelParents,
              currentScreen === 'interior' && styles.tabLabelActive,
            ]}
          >
            반려몽
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.tabItem,
            isParentsMode && { paddingVertical: 6 },
            currentScreen === 'chat' && styles.tabItemActive,
          ]}
          onPress={() => onSelectScreen('chat')}
          activeOpacity={0.8}
          accessibilityRole="tab"
          accessibilityLabel="가족 피드 및 주간 컬러 챌린지"
        >
          <TabFeedIcon
            size={tabIconSize}
            color={currentScreen === 'chat' ? colors.primaryText : colors.text.secondary}
            focused={currentScreen === 'chat'}
          />
          <Text
            style={[
              styles.tabLabel,
              isParentsMode && styles.tabLabelParents,
              currentScreen === 'chat' && styles.tabLabelActive,
            ]}
          >
            피드
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.tabItem,
            isParentsMode && { paddingVertical: 6 },
            currentScreen === 'album' && styles.tabItemActive,
          ]}
          onPress={() => onSelectScreen('album')}
          activeOpacity={0.8}
        >
          <TabBookIcon
            size={tabIconSize}
            color={currentScreen === 'album' ? colors.primaryText : colors.text.secondary}
            focused={currentScreen === 'album'}
          />
          <Text
            style={[
              styles.tabLabel,
              isParentsMode && styles.tabLabelParents,
              currentScreen === 'album' && styles.tabLabelActive,
            ]}
          >
            앨범
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

export interface AppGlobalModalsProps {
  userModalVisible: boolean;
  setUserModalVisible: (visible: boolean) => void;
  familyMembersList: any[];
  profile: any;
  currentUser: string;
  switchUser: (member: any) => void;
  handleResetData: () => void;
  celebrationVisible: boolean;
  setCelebrationVisible: (visible: boolean) => void;
}

export function AppGlobalModals({
  userModalVisible,
  setUserModalVisible,
  familyMembersList,
  profile,
  currentUser,
  switchUser,
  handleResetData,
  celebrationVisible,
  setCelebrationVisible,
}: AppGlobalModalsProps): React.ReactElement {
  return (
    <>
      <Modal
        animationType="fade"
        transparent={true}
        visible={userModalVisible}
        onRequestClose={() => setUserModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setUserModalVisible(false)}
        >
          <View style={styles.switcherModal}>
            <Text style={styles.switcherModalTitle}>시뮬레이터 계정 전환</Text>
            <Text style={styles.switcherModalDesc}>
              가족 역할을 바꾸며 테스트해 보세요.
            </Text>

            <View style={styles.membersGrid}>
              {familyMembersList.map((member) => {
                const isCurrent =
                  profile?.id && member.id
                    ? profile.id === member.id
                    : currentUser === member.id || currentUser === member.role;
                return (
                  <TouchableOpacity
                    key={member.id || member.role}
                    style={[
                      styles.memberSelectCard,
                      { borderColor: isCurrent ? member.color : '#EBEBEB' },
                      isCurrent && { backgroundColor: member.color + '10' },
                    ]}
                    onPress={() => switchUser(member)}
                  >
                    <UserAvatar
                      avatar={member.avatar}
                      size={36}
                      style={{ marginBottom: 4 }}
                    />
                    <Text
                      style={[
                        styles.memberSelectName,
                        isCurrent && {
                          fontWeight: 'bold',
                          color: member.color,
                        },
                      ]}
                    >
                      {member.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity style={styles.resetButton} onPress={handleResetData}>
              <RotateCcw size={13} color="#E74C3C" style={{ marginRight: 6 }} />
              <Text style={styles.resetButtonText}>목업 데이터 리셋</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.closeButton}
              onPress={() => setUserModalVisible(false)}
            >
              <Text style={styles.closeButtonText}>닫기</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal
        animationType="fade"
        transparent={true}
        visible={celebrationVisible}
        onRequestClose={() => setCelebrationVisible(false)}
      >
        <View style={styles.celebrationOverlay}>
          <View style={styles.celebrationCard}>
            <Text style={styles.celebrationEmoji}>🎉🏆🎉</Text>
            <Text style={styles.celebrationTitle}>가족 전원 답변 완료!</Text>
            <Text style={styles.celebrationText}>
              오늘의 스몰톡 미션이 완료되었습니다.
            </Text>
            <Text style={styles.celebrationPoints}>+30 포인트 적립!</Text>
            <Text style={styles.celebrationSub}>
              차곡차곡 모아 가족 포토북을 발주해보세요 ✨
            </Text>

            <TouchableOpacity
              style={styles.celebrationCloseButton}
              onPress={() => setCelebrationVisible(false)}
            >
              <Text style={styles.celebrationCloseText}>신난다!</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}
