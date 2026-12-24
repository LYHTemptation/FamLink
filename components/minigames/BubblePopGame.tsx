import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Modal,
  Alert,
  SafeAreaView,
  ScrollView,
} from 'react-native';
import { colors, WEB_APP_MAX_WIDTH } from '../../theme';
import { withKoreanParticle } from '../../utils/koreanParticles';
import {
  Trophy,
  Sparkles,
  X,
  RotateCcw,
  Check,
  Play,
  Gamepad2,
  Droplets,
  Volume2,
  VolumeX,
  Share2,
  Wand2,
  Flame,
  Timer,
  Infinity as InfinityIcon,
  ShieldAlert,
} from 'lucide-react-native';
import BubbleTierArtwork from './BubbleTierArtwork';
import {
  BUBBLE_TIERS,
  BubbleTier,
  BubbleGameStats,
  BubbleBridgeEvent,
  BubbleBridgeCommand,
  INITIAL_BUBBLE_STATS,
  calculateBubbleRewardExp,
  getBubbleGrade,
  formatElapsedTime,
} from './bubbleMergeConfig';
import { buildBubbleMergeHtml } from './bubbleMergeEngineHtml';
import {
  triggerGameHaptic,
  loadGameSoundMuted,
  setGameSoundMuted,
} from '../../utils/gameFeedback';
import {
  submitMinigameScore,
  SubmitScoreResult,
} from '../../services/minigameService';

// Re-export for compatibility with any external imports
export { BUBBLE_TIERS };
export type { BubbleTier };

export interface BubblePopGameProps {
  visible: boolean;
  character?: any;
  transparentUrl?: string | null;
  familyId?: string | null;
  currentUserProfile?: any;
  onClose: () => void;
  onGameComplete?: (result: any) => void;
  onShareRecordToChat?: (messageText: string) => void;
  canEarnReward?: boolean;
  remainingRewards?: number;
}

// Native-only lazy load so Web bundler never chokes on react-native-webview
const NativeWebView: any =
  Platform.OS !== 'web' ? require('react-native-webview').WebView : null;

export default function BubblePopGame({
  visible,
  character,
  familyId,
  currentUserProfile,
  onClose,
  onGameComplete,
  onShareRecordToChat,
  canEarnReward = true,
  remainingRewards = 1,
}: BubblePopGameProps) {
  const [gameState, setGameState] = useState<'ready' | 'playing' | 'gameover'>('ready');
  const [stats, setStats] = useState<BubbleGameStats>(INITIAL_BUBBLE_STATS);
  const [isMuted, setIsMuted] = useState(false);
  const [rankResult, setRankResult] = useState<SubmitScoreResult | null>(null);
  const [hasSharedRecord, setHasSharedRecord] = useState(false);
  const [engineReady, setEngineReady] = useState(false);

  const webViewRef = useRef<any>(null);
  const iframeRef = useRef<any>(null);
  const pendingStartRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(false);
  const hasClaimedRef = useRef<boolean>(false);
  const gameSessionIdRef = useRef<number>(0);
  isMutedRef.current = isMuted;

  // Build HTML once per modal open session (initial mute synced dynamically via command)
  const engineHtml = useMemo(() => buildBubbleMergeHtml(false), []);

  const sendCommandToEngine = useCallback((cmd: BubbleBridgeCommand) => {
    try {
      const payloadStr = JSON.stringify(cmd);
      if (Platform.OS === 'web') {
        iframeRef.current?.contentWindow?.postMessage(payloadStr, '*');
      } else if (webViewRef.current) {
        webViewRef.current.injectJavaScript(
          `window.__BUBBLE_CMD__ && window.__BUBBLE_CMD__(${payloadStr}); true;`
        );
      }
    } catch (_) {}
  }, []);

  // Load persisted mute setting and sync to engine
  useEffect(() => {
    loadGameSoundMuted()
      .then((muted) => {
        setIsMuted(muted);
        isMutedRef.current = muted;
        sendCommandToEngine({ type: 'setMuted', muted });
      })
      .catch(() => {});
  }, [sendCommandToEngine]);

  // Reset local modal UI state whenever modal closes
  useEffect(() => {
    if (!visible) {
      gameSessionIdRef.current += 1;
      hasClaimedRef.current = false;
      setGameState('ready');
      setStats(INITIAL_BUBBLE_STATS);
      setRankResult(null);
      setHasSharedRecord(false);
      setEngineReady(false);
      pendingStartRef.current = false;
    }
  }, [visible]);

  const handleToggleMute = useCallback(() => {
    const next = !isMutedRef.current;
    setIsMuted(next);
    isMutedRef.current = next;
    setGameSoundMuted(next).catch(() => {});
    sendCommandToEngine({ type: 'setMuted', muted: next });
  }, [sendCommandToEngine]);

  const startGame = useCallback(() => {
    gameSessionIdRef.current += 1;
    hasClaimedRef.current = false;
    setStats(INITIAL_BUBBLE_STATS);
    setRankResult(null);
    setHasSharedRecord(false);
    setGameState('playing');

    if (engineReady) {
      sendCommandToEngine({ type: 'start', muted: isMutedRef.current });
      if (Platform.OS === 'web') {
        try {
          iframeRef.current?.contentWindow?.focus();
        } catch (_) {}
      }
    } else {
      pendingStartRef.current = true;
    }
  }, [engineReady, sendCommandToEngine]);

  const handleUseRescue = useCallback(() => {
    if (gameState !== 'playing' || stats.rescueUsed || stats.bubbleCount === 0) return;
    sendCommandToEngine({ type: 'useRescue' });
  }, [gameState, stats.rescueUsed, stats.bubbleCount, sendCommandToEngine]);

  const handleGameOverFromEngine = useCallback(
    (finalStats: BubbleGameStats) => {
      const sessionId = gameSessionIdRef.current;
      hasClaimedRef.current = false;
      setStats(finalStats);
      setGameState('gameover');
      setHasSharedRecord(false);

      if (finalStats.score > 0) {
        submitMinigameScore({
          familyId,
          userId: currentUserProfile?.id,
          userName: currentUserProfile?.name || currentUserProfile?.role || '가족',
          userAvatar: currentUserProfile?.avatar || null,
          gameType: 'bubble_merge',
          score: finalStats.score,
        })
          .then((res) => {
            if (gameSessionIdRef.current !== sessionId) return;
            setRankResult(res);
            if (res.isNewFamilyRecord) {
              triggerGameHaptic('record');
            }
          })
          .catch(() => {});
      }
    },
    [familyId, currentUserProfile]
  );

  const handleBridgeMessage = useCallback(
    (rawData: string) => {
      if (!rawData || typeof rawData !== 'string') return;
      let msg: BubbleBridgeEvent;
      try {
        msg = JSON.parse(rawData);
      } catch (_) {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'ready':
          setEngineReady(true);
          sendCommandToEngine({ type: 'setMuted', muted: isMutedRef.current });
          if (pendingStartRef.current) {
            pendingStartRef.current = false;
            sendCommandToEngine({ type: 'start', muted: isMutedRef.current });
          }
          break;
        case 'hud':
          if (msg.payload) {
            setStats(msg.payload);
          }
          break;
        case 'haptic':
          if (msg.event) {
            triggerGameHaptic(msg.event);
          }
          break;
        case 'rescueUsed':
          // Visual + audio feedback already handled inside Canvas2D
          break;
        case 'gameOver':
          if (msg.payload) {
            handleGameOverFromEngine(msg.payload);
          }
          break;
      }
    },
    [sendCommandToEngine, handleGameOverFromEngine]
  );

  // Web iframe message listener (strictly scoped to our game iframe)
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onMessage = (e: MessageEvent) => {
      if (iframeRef.current?.contentWindow && e.source !== iframeRef.current.contentWindow) {
        return;
      }
      if (typeof e.data === 'string') {
        handleBridgeMessage(e.data);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [visible, handleBridgeMessage]);

  const handleExitPress = useCallback(() => {
    if (gameState === 'playing') {
      sendCommandToEngine({ type: 'pause' });
      Alert.alert(
        '게임 중단',
        '버블 머지 서바이벌을 그만두시겠습니까?\n지금 나가면 현재 기록과 보상이 저장되지 않습니다.',
        [
          {
            text: '계속하기',
            style: 'cancel',
            onPress: () => sendCommandToEngine({ type: 'resume' }),
          },
          {
            text: '나가기',
            style: 'destructive',
            onPress: () => {
              setGameState('ready');
              if (onClose) onClose();
            },
          },
        ]
      );
    } else {
      setGameState('ready');
      if (onClose) onClose();
    }
  }, [gameState, sendCommandToEngine, onClose]);

  const rewardExp = calculateBubbleRewardExp(
    stats.score,
    stats.highestLevel,
    stats.maxCombo,
    canEarnReward
  );

  const handleClaimAndClose = useCallback(() => {
    if (hasClaimedRef.current) return;
    hasClaimedRef.current = true;
    if (onGameComplete) {
      onGameComplete({
        score: stats.score,
        mergeCount: stats.mergeCount,
        cleanliness: stats.cleanliness,
        highestLevel: stats.highestLevel,
        maxCombo: stats.maxCombo,
        survivedSec: stats.survivedSec,
        exp: rewardExp,
        isPractice: !canEarnReward,
        difficulty: 'survival',
      });
    }
    if (onClose) onClose();
  }, [stats, rewardExp, canEarnReward, onGameComplete, onClose]);

  if (!visible) return null;

  const nextTier = BUBBLE_TIERS[Math.max(0, Math.min(BUBBLE_TIERS.length - 1, stats.nextLevel - 1))];
  const highestTier = BUBBLE_TIERS[Math.max(0, Math.min(BUBBLE_TIERS.length - 1, stats.highestLevel - 1))];
  const gradeInfo = getBubbleGrade(stats.score, stats.highestLevel);
  const isDangerNow = stats.dangerRatio > 0.1;
  const rescueDisabled = gameState !== 'playing' || stats.rescueUsed || stats.bubbleCount === 0;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={false}
      statusBarTranslucent={true}
      onRequestClose={handleExitPress}
    >
      <View style={styles.webOuter}>
      <SafeAreaView style={styles.container}>
        {/* --------------------------------------------------------- */}
        {/* TOP HUD BAR (Warm Cozy Living) */}
        {/* --------------------------------------------------------- */}
        <View style={styles.topHud}>
          {/* Score Pill */}
          <View style={styles.scorePill}>
            <Trophy size={15} color={colors.pointDark} />
            <Text style={styles.scoreText}>{stats.score.toLocaleString()}</Text>
          </View>

          {/* Survival Time or Active Combo Pill */}
          {stats.currentCombo >= 2 ? (
            <View style={styles.comboPill}>
              <Flame size={14} color={colors.text.inverse} />
              <Text style={styles.comboPillText}>{stats.currentCombo} COMBO</Text>
            </View>
          ) : (
            <View style={styles.timePill}>
              <Timer size={14} color={colors.text.secondary} />
              <Text style={styles.timePillText}>{formatElapsedTime(stats.survivedSec)}</Text>
            </View>
          )}

          {/* Next Bubble Preview */}
          <View style={styles.nextPill}>
            <Text style={styles.nextLabel}>NEXT</Text>
            <BubbleTierArtwork
              level={nextTier.level}
              radius={11}
              color={nextTier.color}
              stroke={nextTier.stroke}
            />
          </View>

          {/* Right Controls: Mute & Exit */}
          <View style={styles.hudActions}>
            <TouchableOpacity
              onPress={handleToggleMute}
              style={styles.iconBtn}
              activeOpacity={0.8}
              accessibilityLabel={isMuted ? '소리 켜기' : '음소거'}
            >
              {isMuted ? (
                <VolumeX size={17} color={colors.text.muted} />
              ) : (
                <Volume2 size={17} color={colors.primary} />
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleExitPress}
              style={styles.iconBtn}
              activeOpacity={0.8}
              accessibilityLabel="게임 닫기"
            >
              <X size={18} color={colors.text.primary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* --------------------------------------------------------- */}
        {/* 60FPS CANVAS2D PHYSICS ENGINE STAGE */}
        {/* --------------------------------------------------------- */}
        <View style={styles.canvasStage}>
          {Platform.OS === 'web' ? (
            React.createElement('iframe', {
              ref: iframeRef,
              title: 'FamLink Bubble Merge 60fps Canvas',
              srcDoc: engineHtml,
              style: {
                width: '100%',
                height: '100%',
                border: 'none',
                display: 'block',
                backgroundColor: colors.background,
              },
            })
          ) : NativeWebView ? (
            <NativeWebView
              ref={webViewRef}
              originWhitelist={['*']}
              source={{ html: engineHtml, baseUrl: 'https://localhost' }}
              onMessage={(e: any) => handleBridgeMessage(e?.nativeEvent?.data)}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              scrollEnabled={false}
              bounces={false}
              overScrollMode="never"
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}
              allowsInlineMediaPlayback={true}
              mediaPlaybackRequiresUserAction={false}
              style={styles.webView}
            />
          ) : null}
        </View>

        {/* --------------------------------------------------------- */}
        {/* BOTTOM ACTION BAR: 1x PER-GAME RESCUE ITEM */}
        {/* --------------------------------------------------------- */}
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={[
              styles.rescueBtn,
              isDangerNow && !stats.rescueUsed && styles.rescueBtnDanger,
              rescueDisabled && styles.rescueBtnDisabled,
            ]}
            onPress={handleUseRescue}
            disabled={rescueDisabled}
            activeOpacity={0.85}
          >
            {isDangerNow && !stats.rescueUsed ? (
              <ShieldAlert size={16} color={colors.text.inverse} />
            ) : (
              <Wand2
                size={16}
                color={rescueDisabled ? colors.text.muted : colors.text.inverse}
              />
            )}
            <Text
              style={[
                styles.rescueBtnText,
                rescueDisabled && styles.rescueBtnTextDisabled,
              ]}
            >
              {stats.rescueUsed
                ? '매직 팝 사용 완료 (0/1)'
                : isDangerNow
                ? '위기 탈출! 매직 팝 발동 (1/1)'
                : '매직 팝 — 소형 버블 정리 (1/1)'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* --------------------------------------------------------- */}
        {/* 1. READY OVERLAY */}
        {/* --------------------------------------------------------- */}
        {gameState === 'ready' && (
          <View style={styles.overlayBackdrop}>
            <View style={styles.modalCard}>
              <TouchableOpacity
                onPress={handleExitPress}
                style={styles.modalCloseBtn}
                activeOpacity={0.7}
              >
                <X size={18} color={colors.text.secondary} />
              </TouchableOpacity>

              <View style={styles.badgeRow}>
                <View style={styles.survivalBadge}>
                  <InfinityIcon size={13} color={colors.primary} />
                  <Text style={styles.survivalBadgeText}>무제한 서바이벌</Text>
                </View>
                <View style={styles.engineBadge}>
                  <Droplets size={13} color={colors.secondary} />
                  <Text style={styles.engineBadgeText}>60fps 젤리 물리</Text>
                </View>
              </View>

              <Text style={styles.readyTitle}>버블 머지 스파</Text>
              <Text style={styles.readySubtitle}>
                시간 제한 없이 버블을 합쳐 대왕 무지개까지 진화시켜 보세요!
              </Text>

              {/* Evolution Preview */}
              <View style={styles.evolutionBox}>
                <Text style={styles.evolutionTitle}>9단계 버블 진화 트리</Text>
                <View style={styles.evolutionRow}>
                  {BUBBLE_TIERS.slice(0, 5).map((t, idx) => (
                    <React.Fragment key={t.level}>
                      <View style={styles.evoNode}>
                        <BubbleTierArtwork
                          level={t.level}
                          radius={13}
                          color={t.color}
                          stroke={t.stroke}
                        />
                        <Text style={styles.evoLabel}>Lv.{t.level}</Text>
                      </View>
                      {idx < 4 && <Text style={styles.evoArrow}>→</Text>}
                    </React.Fragment>
                  ))}
                  <Text style={styles.evoArrow}>… Lv.9</Text>
                </View>
              </View>

              {/* Feature Highlights */}
              <View style={styles.guideList}>
                <View style={styles.guideItem}>
                  <Sparkles size={15} color={colors.primary} />
                  <Text style={styles.guideText}>
                    좌우로 드래그해 착지 가이드를 맞추고 손을 떼면 톡! 떨어집니다.
                  </Text>
                </View>
                <View style={styles.guideItem}>
                  <Flame size={15} color={colors.pointDark} />
                  <Text style={styles.guideText}>
                    연쇄 합체 시 콤보 보너스 점수와 화려한 파티클이 터져요!
                  </Text>
                </View>
                <View style={styles.guideItem}>
                  <Wand2 size={15} color={colors.secondary} />
                  <Text style={styles.guideText}>
                    판당 1회 [매직 팝]으로 소형 버블을 한 번에 정리해 위기를 탈출하세요.
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={startGame}
                activeOpacity={0.88}
              >
                <Play size={18} color={colors.text.inverse} fill={colors.text.inverse} />
                <Text style={styles.primaryBtnText}>서바이벌 시작하기</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* --------------------------------------------------------- */}
        {/* 2. GAME OVER / RESULT OVERLAY */}
        {/* --------------------------------------------------------- */}
        {gameState === 'gameover' && (
          <View style={styles.overlayBackdrop}>
            <ScrollView
              contentContainerStyle={styles.resultScrollContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.modalCard}>
                <View style={[styles.gradeCircle, { borderColor: gradeInfo.color }]}>
                  <Text style={[styles.gradeText, { color: gradeInfo.color }]}>
                    {gradeInfo.grade}
                  </Text>
                </View>

                <Text style={styles.resultTitle}>{gradeInfo.title}</Text>
                <Text style={styles.resultSubtitle}>
                  {withKoreanParticle(character?.name || '반려몽', '과/와')} {formatElapsedTime(stats.survivedSec)} 동안 함께 즐겼어요!
                </Text>

                {/* Stats Grid */}
                <View style={styles.statsRow}>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>최종 점수</Text>
                    <Text style={styles.statValue}>{stats.score.toLocaleString()}</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>최대 콤보</Text>
                    <Text style={[styles.statValue, { color: colors.primary }]}>
                      {stats.maxCombo}연쇄
                    </Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>최고 버블</Text>
                    <Text style={[styles.statValue, { color: colors.secondary }]}>
                      Lv.{highestTier.level}
                    </Text>
                  </View>
                </View>

                {/* Petmong Reward Box */}
                <View style={styles.rewardBox}>
                  <Text style={styles.rewardTitle}>
                    {canEarnReward ? '반려몽 성장 보상' : '자유 연습 모드 기록'}
                  </Text>
                  {canEarnReward ? (
                    <View style={styles.rewardPill}>
                      <Trophy size={16} color={colors.pointDark} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.rewardMainText}>
                          성장 경험치 +{rewardExp} EXP 획득!
                        </Text>
                        <Text style={styles.rewardSubText}>
                          오늘 내 남은 성장 보상: {remainingRewards}회
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <View style={[styles.rewardPill, styles.rewardPillPractice]}>
                      <Gamepad2 size={16} color={colors.text.secondary} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.rewardMainText, { color: colors.text.primary }]}>
                          자유 연습 모드 완료 (EXP +0)
                        </Text>
                        <Text style={[styles.rewardSubText, { color: colors.text.secondary }]}>
                          오늘의 성장 보상 한도를 모두 달성했습니다.
                        </Text>
                      </View>
                    </View>
                  )}
                </View>

                {/* Weekly Family Leaderboard */}
                {rankResult && rankResult.leaderboard.length > 0 && (
                  <View style={styles.rankBox}>
                    <View style={styles.rankHeader}>
                      <View style={styles.rankTitleRow}>
                        <Trophy size={14} color={colors.primary} />
                        <Text style={styles.rankTitle}>이번 주 우리 가족 TOP 3</Text>
                      </View>
                      {rankResult.isNewFamilyRecord && (
                        <View style={styles.newRecordBadge}>
                          <Text style={styles.newRecordText}>가족 신기록!</Text>
                        </View>
                      )}
                    </View>

                    {rankResult.leaderboard.slice(0, 3).map((entry) => (
                      <View key={entry.userId} style={styles.rankRow}>
                        <Text style={styles.rankMedal}>{entry.rank}위</Text>
                        <Text style={styles.rankName} numberOfLines={1}>
                          {entry.userName}
                        </Text>
                        <Text style={styles.rankScore}>
                          {entry.bestScore.toLocaleString()}점
                        </Text>
                      </View>
                    ))}

                    {onShareRecordToChat && stats.score > 0 && (
                      <TouchableOpacity
                        style={[
                          styles.shareBtn,
                          hasSharedRecord && styles.shareBtnDone,
                        ]}
                        disabled={hasSharedRecord}
                        onPress={() => {
                          const myName =
                            currentUserProfile?.name || currentUserProfile?.role || '가족';
                          const badgeText = rankResult.isNewFamilyRecord
                            ? `🏆 [버블 머지 가족 신기록!] ${myName}님이 ${stats.score.toLocaleString()}점(Lv.${highestTier.level}, ${stats.maxCombo}콤보)으로 이번 주 가족 1등에 올랐어요!`
                            : `🫧 [버블 머지 기록 공유] ${myName}님이 ${stats.score.toLocaleString()}점(이번 주 ${rankResult.myRank}위)을 달성했어요!`;
                          onShareRecordToChat(badgeText);
                          setHasSharedRecord(true);
                          Alert.alert(
                            '가족 피드에 공유 완료',
                            '가족 피드에 기록 축하 메시지를 올렸어요!'
                          );
                        }}
                        activeOpacity={0.85}
                      >
                        <Share2
                          size={13}
                          color={hasSharedRecord ? colors.text.secondary : colors.primary}
                        />
                        <Text
                          style={[
                            styles.shareBtnText,
                            hasSharedRecord && { color: colors.text.secondary },
                          ]}
                        >
                          {hasSharedRecord
                            ? '가족 피드에 자랑 완료 ✓'
                            : '가족 피드에 기록 자랑하기'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                {/* Action Buttons */}
                <View style={styles.resultBtnRow}>
                  <TouchableOpacity
                    style={styles.retryBtn}
                    onPress={startGame}
                    activeOpacity={0.85}
                  >
                    <RotateCcw size={16} color={colors.text.primary} />
                    <Text style={styles.retryBtnText}>다시하기</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.confirmBtn}
                    onPress={handleClaimAndClose}
                    activeOpacity={0.88}
                  >
                    <Check size={16} color={colors.text.inverse} />
                    <Text style={styles.confirmBtnText}>보상 받고 확인</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </ScrollView>
          </View>
        )}
      </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  webOuter: {
    flex: 1,
    width: '100%',
    backgroundColor: Platform.OS === 'web' ? '#F3EFE7' : colors.background,
    alignItems: Platform.OS === 'web' ? 'center' : 'stretch',
  },
  container: {
    flex: 1,
    width: '100%',
    backgroundColor: colors.background,
    ...(Platform.OS === 'web'
      ? {
          maxWidth: WEB_APP_MAX_WIDTH,
          borderLeftWidth: 1,
          borderRightWidth: 1,
          borderColor: '#EAE3D6',
          overflow: 'hidden' as const,
        }
      : {}),
  },
  topHud: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: Platform.OS === 'android' ? 32 : 8,
    paddingBottom: 8,
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 6,
    zIndex: 10,
  },
  scorePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.pointLight,
    borderWidth: 1,
    borderColor: colors.pointBorder,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 18,
    gap: 5,
  },
  scoreText: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.pointDark,
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderDark,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 18,
    gap: 4,
  },
  timePillText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text.secondary,
  },
  comboPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 18,
    gap: 4,
  },
  comboPillText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.text.inverse,
  },
  nextPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderDark,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 18,
    gap: 5,
  },
  nextLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.text.muted,
    letterSpacing: 0.4,
  },
  hudActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvasStage: {
    flex: 1,
    width: '100%',
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  webView: {
    flex: 1,
    backgroundColor: colors.background,
  },
  bottomBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    paddingBottom: Platform.OS === 'ios' ? 12 : 14,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rescueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.secondary,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    gap: 8,
    shadowColor: colors.secondary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 3,
  },
  rescueBtnDanger: {
    backgroundColor: colors.danger,
    shadowColor: colors.danger,
  },
  rescueBtnDisabled: {
    backgroundColor: colors.border,
    shadowOpacity: 0,
    elevation: 0,
  },
  rescueBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text.inverse,
  },
  rescueBtnTextDisabled: {
    color: colors.text.muted,
  },
  overlayBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlayDark,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    zIndex: 50,
  },
  resultScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#1C1917',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 8,
    alignItems: 'center',
  },
  modalCloseBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  survivalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  survivalBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primary,
  },
  engineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.secondaryLight,
    borderWidth: 1,
    borderColor: colors.secondaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  engineBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.secondary,
  },
  readyTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.text.primary,
    marginBottom: 6,
  },
  readySubtitle: {
    fontSize: 13,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 16,
  },
  evolutionBox: {
    width: '100%',
    backgroundColor: colors.background,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 14,
    alignItems: 'center',
  },
  evolutionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.text.secondary,
    marginBottom: 10,
  },
  evolutionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    flexWrap: 'wrap',
  },
  evoNode: {
    alignItems: 'center',
    gap: 3,
  },
  evoLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.text.muted,
  },
  evoArrow: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.text.muted,
    marginHorizontal: 1,
  },
  guideList: {
    width: '100%',
    gap: 9,
    marginBottom: 18,
  },
  guideItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  guideText: {
    flex: 1,
    fontSize: 12.5,
    color: colors.text.primary,
    lineHeight: 17,
  },
  primaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: 16,
    gap: 8,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.text.inverse,
  },
  gradeCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 3.5,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  gradeText: {
    fontSize: 28,
    fontWeight: '900',
  },
  resultTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: colors.text.primary,
    marginBottom: 4,
  },
  resultSubtitle: {
    fontSize: 13,
    color: colors.text.secondary,
    textAlign: 'center',
    marginBottom: 14,
  },
  statsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  statBox: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.text.muted,
    marginBottom: 3,
  },
  statValue: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.text.primary,
  },
  rewardBox: {
    width: '100%',
    marginBottom: 12,
  },
  rewardTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.text.secondary,
    marginBottom: 6,
  },
  rewardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.pointLight,
    borderWidth: 1,
    borderColor: colors.pointBorder,
    borderRadius: 14,
    padding: 11,
    gap: 9,
  },
  rewardPillPractice: {
    backgroundColor: colors.background,
    borderColor: colors.borderDark,
  },
  rewardMainText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.pointDark,
  },
  rewardSubText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.pointDark,
    marginTop: 2,
  },
  rankBox: {
    width: '100%',
    backgroundColor: colors.background,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 14,
  },
  rankHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  rankTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  rankTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: colors.text.primary,
  },
  newRecordBadge: {
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  newRecordText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.primary,
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    gap: 8,
  },
  rankMedal: {
    width: 28,
    fontSize: 12,
    fontWeight: '900',
    color: colors.primary,
  },
  rankName: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.text.primary,
  },
  rankScore: {
    fontSize: 12.5,
    fontWeight: '800',
    color: colors.text.secondary,
  },
  shareBtn: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    paddingVertical: 9,
    borderRadius: 12,
    gap: 6,
  },
  shareBtnDone: {
    backgroundColor: colors.border,
    borderColor: colors.borderDark,
  },
  shareBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: colors.primary,
  },
  resultBtnRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  retryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderDark,
    paddingVertical: 13,
    borderRadius: 14,
    gap: 6,
  },
  retryBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text.primary,
  },
  confirmBtn: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 13,
    borderRadius: 14,
    gap: 6,
  },
  confirmBtnText: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.text.inverse,
  },
});
