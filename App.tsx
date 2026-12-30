import './utils/setupFontScalingLock';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Text,
  View,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
} from 'react-native';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { setupWebAlertPolyfill } from './utils/webAlertPolyfill';
setupWebAlertPolyfill();
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

// Screens & Shell
import HomeScreen from './components/HomeScreen';
import FeedScreen from './components/FeedScreen';
import CalendarScreen from './components/CalendarScreen';
import SmallTalkScreen from './components/SmallTalkScreen';
import FamilyScreen from './components/FamilyScreen';
import ShoppingListScreen from './components/ShoppingListScreen';
import PhotoAlbumScreen from './components/PhotoAlbumScreen';
import InteriorScreen from './components/InteriorScreen';
import AuthScreen from './screens/AuthScreen';
import { isSupabaseReady } from './lib/supabase';
import { AppErrorBoundary } from './components/app/AppErrorBoundary';
import {
  AppTopNavbar,
  AppBottomTabbar,
  AppGlobalModals,
} from './components/app/AppNavigationShell';
import styles from './components/app/AppStyles';

// Domain Hooks
import { useAuthAndSystem } from './hooks/useAuthAndSystem';
import { useFamilyRealtimeSync } from './hooks/useFamilyRealtimeSync';
import { useFamilyActions } from './hooks/useFamilyActions';

// React.memo 래핑으로 루트 상태 변경 시 무관한 화면 리렌더링 전파 차단
const MemoHomeScreen = React.memo(HomeScreen);
const MemoFeedScreen = React.memo(FeedScreen);
const MemoInteriorScreen = React.memo(InteriorScreen);
const MemoSmallTalkScreen = React.memo(SmallTalkScreen);
const MemoCalendarScreen = React.memo(CalendarScreen);
const MemoPhotoAlbumScreen = React.memo(PhotoAlbumScreen);
const MemoFamilyScreen = React.memo(FamilyScreen);
const MemoShoppingListScreen = React.memo(ShoppingListScreen);
const MemoAppTopNavbar = React.memo(AppTopNavbar);
const MemoAppBottomTabbar = React.memo(AppBottomTabbar);
const MemoAppGlobalModals = React.memo(AppGlobalModals);

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<string>('home'); // home, chat, interior, smalltalk, calendar, album, family
  const [visitedScreens, setVisitedScreens] = useState<Set<string>>(
    () => new Set(['home', 'chat', 'interior'])
  );
  const [pendingPhotobookPhoto, setPendingPhotobookPhoto] = useState<{
    uri: string;
    token: number;
  } | null>(null);

  const handleAddFeedPhotoToPhotobook = useCallback((photoUri: string) => {
    if (!photoUri) return;
    setPendingPhotobookPhoto({ uri: photoUri, token: Date.now() });
    setCurrentScreen('album');
  }, []);

  const handleConsumePendingPhotobookPhoto = useCallback(() => {
    setPendingPhotobookPhoto(null);
  }, []);
  const [userModalVisible, setUserModalVisible] = useState<boolean>(false);
  const [celebrationVisible, setCelebrationVisible] = useState<boolean>(false);

  // 오프라인 목업 로드 및 Apple 심사관 시드 브릿지 Ref
  const loadLocalMockStateRef = useRef<() => Promise<void>>(async () => {});
  const applyAppleReviewerSeedRef = useRef<() => void>(() => {});

  // ① 인증·프로필·시스템 설정 로드
  const auth = useAuthAndSystem({
    currentScreen,
    setCurrentScreen,
    onLoadLocalMockState: () => loadLocalMockStateRef.current(),
    onApplyAppleReviewerSeed: () => applyAppleReviewerSeedRef.current(),
  });

  // ② 가족 데이터 동기화 및 통합 Realtime 구독 관리
  const sync = useFamilyRealtimeSync({
    session: auth.session,
    profile: auth.profile,
    currentUser: auth.currentUser,
    currentScreen,
    setAppLoading: auth.setAppLoading,
  });

  loadLocalMockStateRef.current = sync.loadLocalMockState;
  applyAppleReviewerSeedRef.current = sync.applyAppleReviewerSeed;

  // ③ 채팅·캘린더·집안일·포인트·반려몽 액션 핸들러
  const actions = useFamilyActions({
    session: auth.session,
    profile: auth.profile,
    setProfile: auth.setProfile,
    currentUser: auth.currentUser,
    familyMembersList: sync.familyMembersList,
    setFamilyMembersList: sync.setFamilyMembersList,
    points: sync.points,
    setPoints: sync.setPoints,
    messages: sync.messages,
    setMessages: sync.setMessages,
    events: sync.events,
    setEvents: sync.setEvents,
    shoppingItems: sync.shoppingItems,
    setShoppingItems: sync.setShoppingItems,
    pointHistory: sync.pointHistory,
    setPointHistory: sync.setPointHistory,
    petmongCharacters: sync.petmongCharacters,
    setPetmongCharacters: sync.setPetmongCharacters,
    setPetVitals: sync.setPetVitals,
    smallTalk: sync.smallTalk,
    setSmallTalk: sync.setSmallTalk,
    setCelebrationVisible,
    petmongOptimisticGuardRef: sync.petmongOptimisticGuardRef,
    saveLocalState: sync.saveLocalState,
  });

  useEffect(() => {
    if (currentScreen) {
      setVisitedScreens((prev) => {
        if (prev.has(currentScreen)) return prev;
        const next = new Set(prev);
        next.add(currentScreen);
        return next;
      });
    }
  }, [currentScreen]);

  const handleNavigateFamily = useCallback(() => setCurrentScreen('family'), []);
  const handleNavigateCalendar = useCallback(() => setCurrentScreen('calendar'), []);
  const handleResetToHome = useCallback(() => setCurrentScreen('home'), []);
  const handleSwitchUser = useCallback(
    (memberOrKey: any) => {
      auth.switchUser(memberOrKey, sync.familyMembersList, () => setUserModalVisible(false));
    },
    [auth.switchUser, sync.familyMembersList]
  );

  const noticeBannerText = useMemo(
    () =>
      auth.systemConfig.notice_banner_enabled
        ? auth.systemConfig.notice_banner_text
        : '',
    [auth.systemConfig.notice_banner_enabled, auth.systemConfig.notice_banner_text]
  );

  const primaryPetCharacter = useMemo(
    () =>
      sync.petmongCharacters && sync.petmongCharacters.length > 0
        ? sync.petmongCharacters[0]
        : null,
    [sync.petmongCharacters]
  );

  const activeMember = useMemo(
    () => auth.profile || { name: auth.currentUser, avatar: '👦', color: '#8E8E93' },
    [auth.profile, auth.currentUser]
  );

  const homeModeUserId = useMemo(
    () => auth.profile?.id || auth.profile?.role || auth.currentUser || null,
    [auth.profile?.id, auth.profile?.role, auth.currentUser]
  );

  // Loading indicator for database syncing
  if (auth.appLoading) {
    return (
      <SafeAreaProvider>
        <View style={styles.webViewportOuter}>
          <View style={[styles.container, styles.loadingContainer]}>
            <ActivityIndicator size="large" color="#FF6B47" />
            <Text style={styles.loadingText}>가족 데이터를 동기화하는 중...</Text>
          </View>
        </View>
      </SafeAreaProvider>
    );
  }

  // Not authenticated screen routing
  if (!auth.session || !auth.profile) {
    return (
      <SafeAreaProvider>
        <View style={styles.webViewportOuter}>
          <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
            <AuthScreen onAuthComplete={auth.handleAuthComplete} />
          </SafeAreaView>
        </View>
      </SafeAreaProvider>
    );
  }

  // 원격 긴급 점검 모드 제어 (관리자 계정은 점검 중에도 통과)
  if (auth.systemConfig.maintenance_mode && auth.profile.role !== 'admin') {
    return (
      <SafeAreaProvider>
        <View style={styles.webViewportOuter}>
          <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
            <View style={[styles.loadingContainer, { paddingHorizontal: 28 }]}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: '#1C1917', marginBottom: 10 }}>
                시스템 점검 안내 🛠️
              </Text>
              <Text style={{ fontSize: 14, color: '#78716C', textAlign: 'center', lineHeight: 21 }}>
                {auth.systemConfig.maintenance_message ||
                  '현재 서비스 안정화를 위한 시스템 점검 중입니다. 잠시 후 다시 이용해 주세요.'}
              </Text>
            </View>
          </SafeAreaView>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <View style={styles.webViewportOuter}>
        <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        <ExpoStatusBar style="dark" />

        {/* Top Navbar */}
        <MemoAppTopNavbar
          points={sync.points}
          isSupabaseReady={isSupabaseReady}
          activeMember={activeMember}
          profileName={auth.profile.name}
          userId={homeModeUserId}
          currentScreen={currentScreen}
          onPressLogo={handleResetToHome}
          onPressCalendar={handleNavigateCalendar}
          onPressProfile={handleNavigateFamily}
        />

        {/* 본문 영역만 KeyboardAvoidingView로 감싸고 하단 탭바(Footer)는 외부로 분리 */}
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={0}
          style={styles.flexOne}
        >
          <View style={styles.screenArea}>
            <AppErrorBoundary onReset={handleResetToHome}>
              <View style={styles.flexOne}>
                {visitedScreens.has('home') && (
                  <View
                    style={[
                      styles.screenLayer,
                      currentScreen === 'home' ? styles.screenLayerVisible : styles.screenLayerHidden,
                    ]}
                    pointerEvents={currentScreen === 'home' ? 'auto' : 'none'}
                  >
                    <MemoHomeScreen
                      points={sync.points}
                      events={sync.events}
                      messages={sync.messages}
                      currentUser={auth.currentUser}
                      currentUserProfile={auth.profile}
                      familyMembers={sync.familyMembersList}
                      shoppingItems={sync.shoppingItems}
                      petmongCharacters={sync.petmongCharacters}
                      petVitals={sync.petVitals}
                      smallTalkState={sync.smallTalk}
                      noticeBannerText={noticeBannerText}
                      onNavigateScreen={setCurrentScreen}
                      onToggleQuest={actions.handleToggleItem}
                      onAwardPoints={actions.handleAwardFamilyPoints}
                      onAddResponse={actions.handleAddResponse}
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
                    <MemoFeedScreen
                      isActive={currentScreen === 'chat'}
                      isLoading={!sync.isMessagesReady}
                      messages={sync.messages}
                      currentUser={auth.currentUser}
                      currentUserProfile={auth.profile}
                      onSendMessage={actions.handleSendMessage}
                      onMarkAsRead={actions.handleMarkMessagesAsRead}
                      memberCount={sync.familyMembersList.length}
                      familyMembers={sync.familyMembersList}
                      onUpdateMessageVote={actions.handleUpdateMessageVote}
                      onEditMessage={actions.handleEditMessage}
                      onToggleMessageReaction={actions.handleToggleMessageReaction}
                      onDeleteMessage={actions.handleDeleteMessage}
                      onAddToPhotobook={handleAddFeedPhotoToPhotobook}
                      onAwardPoints={actions.handleAwardFamilyPoints}
                      onSyncPointsBalance={actions.handleSyncAtomicPointBalance}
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
                    <MemoInteriorScreen
                      points={sync.points}
                      onDeductPoints={actions.handleDeductPoints}
                      onAwardPoints={actions.handleAwardFamilyPoints}
                      currentUser={auth.currentUser}
                      currentUserProfile={auth.profile}
                      familyId={auth.profile?.family_id}
                      petmongCharacters={sync.petmongCharacters}
                      setPetmongCharacters={sync.setPetmongCharacters}
                      isPetmongLoading={!sync.isPetmongReady}
                      onAwardExp={actions.handleAwardPetmongExp}
                      familyMembers={sync.familyMembersList}
                      petVitals={sync.petVitals}
                      onUpdateVitals={actions.handleUpdatePetVitals}
                      messages={sync.messages}
                      smallTalkState={sync.smallTalk}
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
                    <MemoSmallTalkScreen
                      smallTalkState={sync.smallTalk}
                      currentUser={auth.currentUser}
                      currentUserProfile={auth.profile}
                      points={sync.points}
                      pointHistory={sync.pointHistory}
                      onAddResponse={actions.handleAddResponse}
                      familyMembers={sync.familyMembersList}
                      messages={sync.messages}
                      onSendMessage={actions.handleSendMessage}
                      onSendOrderNotice={actions.handleSendOrderNotice}
                      shoppingItems={sync.shoppingItems}
                      onAddItem={actions.handleAddItem}
                      onToggleItem={actions.handleToggleItem}
                      onDeleteItem={actions.handleDeleteItem}
                      onClearCompleted={actions.handleClearCompletedItems}
                      onToggleRepeat={actions.handleToggleRepeat}
                      petCharacter={primaryPetCharacter}
                      onAwardPetExp={actions.handleAwardPetmongExp}
                      onAwardPoints={actions.handleAwardFamilyPoints}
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
                    <MemoCalendarScreen
                      events={sync.events}
                      currentUser={auth.currentUser}
                      currentUserProfile={auth.profile}
                      familyMembers={sync.familyMembersList}
                      onAddEvent={actions.handleAddEvent}
                      onUpdateEvent={actions.handleUpdateEvent}
                      onDeleteEvent={actions.handleDeleteEvent}
                      onNavigateScreen={setCurrentScreen}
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
                    <MemoPhotoAlbumScreen
                      currentUser={auth.currentUser}
                      familyMembers={sync.familyMembersList}
                      messages={sync.messages}
                      smallTalkState={sync.smallTalk}
                      shoppingItems={sync.shoppingItems}
                      currentUserProfile={auth.profile}
                      onSendOrderNotice={actions.handleSendOrderNotice}
                      points={sync.points}
                      onDeductPoints={actions.handleDeductPoints}
                      onSyncPointsBalance={actions.handleSyncAtomicPointBalance}
                      petmongCharacters={sync.petmongCharacters}
                      pendingPhotobookPhoto={pendingPhotobookPhoto}
                      onConsumePendingPhotobookPhoto={handleConsumePendingPhotobookPhoto}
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
                    <MemoFamilyScreen
                      familyCode={auth.profile?.family_code}
                      familyMembersList={sync.familyMembersList}
                      currentUserProfile={auth.profile}
                      currentUser={auth.currentUser}
                      onUpdateMood={actions.handleUpdateMood}
                      onUpdateProfile={actions.handleUpdateProfile}
                      onlineUsers={sync.onlineUsers}
                      onLogout={auth.handleLogout}
                      onDeleteAccount={auth.handleDeleteAccount}
                      onNavigateScreen={setCurrentScreen}
                      onAwardPoints={actions.handleAwardFamilyPoints}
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
                    <MemoShoppingListScreen
                      shoppingItems={sync.shoppingItems}
                      currentUserProfile={auth.profile}
                      familyMembers={sync.familyMembersList}
                      onAddItem={actions.handleAddItem}
                      onToggleItem={actions.handleToggleItem}
                      onDeleteItem={actions.handleDeleteItem}
                      onClearCompleted={actions.handleClearCompletedItems}
                      onToggleRepeat={actions.handleToggleRepeat}
                    />
                  </View>
                )}
              </View>
            </AppErrorBoundary>
          </View>
        </KeyboardAvoidingView>

        <MemoAppBottomTabbar
          currentScreen={currentScreen}
          onSelectScreen={setCurrentScreen}
          userId={homeModeUserId}
        />

        {/* Global Simulator User Switcher & Mission Complete Celebration Modals */}
        <MemoAppGlobalModals
          userModalVisible={userModalVisible}
          setUserModalVisible={setUserModalVisible}
          familyMembersList={sync.familyMembersList}
          profile={auth.profile}
          currentUser={auth.currentUser}
          switchUser={handleSwitchUser}
          handleResetData={actions.handleResetData}
          celebrationVisible={celebrationVisible}
          setCelebrationVisible={setCelebrationVisible}
        />
        </SafeAreaView>
      </View>
    </SafeAreaProvider>
  );
}
