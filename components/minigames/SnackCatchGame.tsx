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
  Heart,
  X,
  Flame,
  RotateCcw,
  Check,
  Play,
  Gamepad2,
  Sword,
  Snowflake,
  Bomb,
  Volume2,
  VolumeX,
  Share2,
  Timer,
} from 'lucide-react-native';
import {
  FruitSliceStats,
  FruitSliceBridgeEvent,
  FruitSliceBridgeCommand,
  INITIAL_FRUIT_SLICE_STATS,
  calculateFruitSliceRewardExp,
  getFruitSliceGrade,
  formatSliceTime,
} from './fruitSliceConfig';
import { buildFruitSliceHtml } from './fruitSliceEngineHtml';
import {
  triggerGameHaptic,
  loadGameSoundMuted,
  setGameSoundMuted,
} from '../../utils/gameFeedback';
import {
  submitMinigameScore,
  SubmitScoreResult,
} from '../../services/minigameService';

export interface SnackCatchGameProps {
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

export default function SnackCatchGame({
  visible,
  character,
  familyId,
  currentUserProfile,
  onClose,
  onGameComplete,
  onShareRecordToChat,
  canEarnReward = true,
  remainingRewards = 1,
}: SnackCatchGameProps) {
  const [gameState, setGameState] = useState<'ready' | 'playing' | 'gameover'>('ready');
  const [stats, setStats] = useState<FruitSliceStats>(INITIAL_FRUIT_SLICE_STATS);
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

  // Build HTML once (mute state synced dynamically via command)
  const engineHtml = useMemo(() => buildFruitSliceHtml(false), []);

  const sendCommandToEngine = useCallback((cmd: FruitSliceBridgeCommand) => {
    try {
      const payloadStr = JSON.stringify(cmd);
      if (Platform.OS === 'web') {
        iframeRef.current?.contentWindow?.postMessage(payloadStr, '*');
      } else if (webViewRef.current) {
        webViewRef.current.injectJavaScript(
          `window.__FRUIT_SLICE_CMD__ && window.__FRUIT_SLICE_CMD__(${payloadStr}); true;`
        );
      }
    } catch (_) {}
  }, []);

  // Load persisted mute setting whenever modal opens and sync to engine
  useEffect(() => {
    if (!visible) return;
    loadGameSoundMuted()
      .then((muted) => {
        setIsMuted(muted);
        isMutedRef.current = muted;
        sendCommandToEngine({ type: 'setMuted', muted });
      })
      .catch(() => {});
  }, [visible, sendCommandToEngine]);

  // Reset modal state whenever modal closes
  useEffect(() => {
    if (!visible) {
      gameSessionIdRef.current += 1;
      hasClaimedRef.current = false;
      setGameState('ready');
      setStats(INITIAL_FRUIT_SLICE_STATS);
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
    setStats(INITIAL_FRUIT_SLICE_STATS);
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

  const handleGameOverFromEngine = useCallback(
    (finalStats: FruitSliceStats) => {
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
          gameType: 'fruit_slice',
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
      let msg: FruitSliceBridgeEvent;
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
        '과일 슬라이스 서바이벌을 그만두시겠습니까?\n지금 나가면 현재 기록과 보상이 저장되지 않습니다.',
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

  const rewardExp = calculateFruitSliceRewardExp(
    stats.score,
    stats.maxCombo,
    stats.slicedCount,
    canEarnReward
  );

  const handleClaimAndClose = useCallback(() => {
    if (hasClaimedRef.current) return;
    hasClaimedRef.current = true;
    if (onGameComplete) {
      onGameComplete({
        score: stats.score,
        slicedCount: stats.slicedCount,
        maxCombo: stats.maxCombo,
        survivedSec: stats.survivedSec,
        goldenCount: stats.goldenCount,
        iceCount: stats.iceCount,
        exp: rewardExp,
        isPractice: !canEarnReward,
        difficulty: 'survival',
      });
    }
    if (onClose) onClose();
  }, [stats, rewardExp, canEarnReward, onGameComplete, onClose]);

  if (!visible) return null;

  const gradeInfo = getFruitSliceGrade(stats.score, stats.maxCombo);
  const isFever = stats.feverRemaining > 0;
  const isFreeze = stats.freezeRemaining > 0;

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

          {/* Dynamic Buff / Combo / Wave Pill */}
          {isFever ? (
            <View style={[styles.feverPill, { flexShrink: 1 }]}>
              <Sparkles size={13} color={colors.text.inverse} />
              <Text style={styles.buffPillText} numberOfLines={1}>
                FEVER x2 · {stats.feverRemaining.toFixed(1)}s
              </Text>
            </View>
          ) : isFreeze ? (
            <View style={[styles.freezePill, { flexShrink: 1 }]}>
              <Snowflake size={13} color={colors.text.inverse} />
              <Text style={styles.buffPillText} numberOfLines={1}>
                FREEZE · {stats.freezeRemaining.toFixed(1)}s
              </Text>
            </View>
          ) : stats.currentCombo >= 3 ? (
            <View style={[styles.comboPill, { flexShrink: 1 }]}>
              <Flame size={13} color={colors.text.inverse} />
              <Text style={styles.buffPillText} numberOfLines={1}>
                {stats.currentCombo}x COMBO
              </Text>
            </View>
          ) : (
            <View style={[styles.timePill, { flexShrink: 1 }]}>
              <Timer size={13} color={colors.text.secondary} />
              <Text style={styles.timePillText} numberOfLines={1}>
                W{stats.waveLevel} · {formatSliceTime(stats.survivedSec)}
              </Text>
            </View>
          )}

          {/* 3 Hearts Survival Indicator */}
          <View style={styles.heartsPill}>
            {Array.from({ length: stats.maxLives }).map((_, idx) => {
              const alive = idx < stats.lives;
              return (
                <Heart
                  key={idx}
                  size={15}
                  color={alive ? colors.danger : colors.text.light}
                  fill={alive ? colors.danger : 'transparent'}
                />
              );
            })}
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
        {/* 60FPS CANVAS2D FRUIT SLICE ENGINE STAGE */}
        {/* --------------------------------------------------------- */}
        <View style={styles.canvasStage}>
          {Platform.OS === 'web' ? (
            React.createElement('iframe', {
              ref: iframeRef,
              title: 'FamLink Fruit Slice 60fps Canvas',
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
        {/* BOTTOM STATUS BAR */}
        {/* --------------------------------------------------------- */}
        <View
          style={[
            styles.bottomBar,
            isFever && styles.bottomBarFever,
            !isFever && isFreeze && styles.bottomBarFreeze,
          ]}
        >
          {isFever ? (
            <>
              <Sparkles size={15} color={colors.pointDark} />
              <Text style={[styles.bottomBarText, { color: colors.pointDark }]}>
                황금 피버 발동! 2배 점수 & 과일 폭포수!
              </Text>
            </>
          ) : isFreeze ? (
            <>
              <Snowflake size={15} color="#0284C7" />
              <Text style={[styles.bottomBarText, { color: '#0284C7' }]}>
                얼음 슬로우모션! 한 번의 스와이프로 멀티 콤보를 노리세요!
              </Text>
            </>
          ) : (
            <>
              <Sword size={15} color={colors.primary} />
              <Text style={styles.bottomBarText}>
                3개 이상 동시 슬라이스 시 MULTI COMBO 발동 · 폭탄 주의!
              </Text>
            </>
          )}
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
                  <Heart size={12} color={colors.primary} fill={colors.primary} />
                  <Text style={styles.survivalBadgeText}>하트 3개 서바이벌</Text>
                </View>
                <View style={styles.engineBadge}>
                  <Sword size={12} color={colors.secondary} />
                  <Text style={styles.engineBadgeText}>60fps 닌자 엔진</Text>
                </View>
              </View>

              <Text style={styles.readyTitle}>과일 슬라이스</Text>
              <Text style={styles.readySubtitle}>
                솟구치는 과일을 칼날 스와이프로 베어 멀티 콤보에 도전하세요!
              </Text>

              <View style={styles.guideList}>
                <View style={styles.guideItem}>
                  <Flame size={15} color={colors.primary} />
                  <Text style={styles.guideText}>
                    한 번의 스와이프로 3개 이상 동시 베기 시 MULTI COMBO 슬로우모션!
                  </Text>
                </View>
                <View style={styles.guideItem}>
                  <Sparkles size={15} color={colors.pointDark} />
                  <Text style={styles.guideText}>
                    황금 과일은 5초 피버 폭포수(2배 점수), 얼음 과일은 4초 슬로우모션!
                  </Text>
                </View>
                <View style={styles.guideItem}>
                  <Bomb size={15} color={colors.danger} />
                  <Text style={styles.guideText}>
                    과일을 놓치거나 폭탄을 베면 하트 -1! 점수가 오를수록 웨이브가 빨라집니다.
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
                  {withKoreanParticle(character?.name || '반려몽', '과/와')} {formatSliceTime(stats.survivedSec)} 동안 과일을 베었어요!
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
                      {stats.maxCombo}연속
                    </Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>벤 과일</Text>
                    <Text style={[styles.statValue, { color: colors.secondary }]}>
                      {stats.slicedCount}개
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
                            ? `🏆 [과일 슬라이스 가족 신기록!] ${myName}님이 ${stats.score.toLocaleString()}점(최대 ${stats.maxCombo}콤보, ${stats.slicedCount}개 슬라이스)으로 이번 주 가족 1등에 올랐어요!`
                            : `🍉 [과일 슬라이스 기록 공유] ${myName}님이 ${stats.score.toLocaleString()}점(이번 주 ${rankResult.myRank}위)을 달성했어요!`;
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
    paddingHorizontal: 12,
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
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 18,
    gap: 4,
  },
  scoreText: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.pointDark,
  },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderDark,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 18,
    gap: 4,
  },
  timePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text.secondary,
  },
  feverPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.warning,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 18,
    gap: 4,
  },
  freezePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0284C7',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 18,
    gap: 4,
  },
  comboPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 18,
    gap: 4,
  },
  buffPillText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: colors.text.inverse,
  },
  heartsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderDark,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 18,
    gap: 3,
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
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  webView: {
    flex: 1,
    backgroundColor: colors.background,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.cardWarm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 6,
  },
  bottomBarFever: {
    backgroundColor: colors.warningLight,
    borderTopColor: colors.warningBorder,
  },
  bottomBarFreeze: {
    backgroundColor: '#F0F9FF',
    borderTopColor: '#BAE6FD',
  },
  bottomBarText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.text.secondary,
  },
  overlayBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
    zIndex: 50,
  },
  resultScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 370,
    backgroundColor: colors.card,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#1C1917',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 20,
    elevation: 10,
    position: 'relative',
  },
  modalCloseBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  survivalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    paddingHorizontal: 9,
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
    paddingHorizontal: 9,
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
    fontSize: 24,
    fontWeight: '900',
    color: colors.text.primary,
    marginBottom: 4,
  },
  readySubtitle: {
    fontSize: 13.5,
    color: colors.text.secondary,
    lineHeight: 19,
    marginBottom: 16,
  },
  guideList: {
    backgroundColor: colors.background,
    borderRadius: 16,
    padding: 13,
    gap: 10,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  guideItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  guideText: {
    flex: 1,
    fontSize: 12.5,
    color: colors.text.primary,
    lineHeight: 18,
    fontWeight: '600',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: 16,
    gap: 8,
  },
  primaryBtnText: {
    fontSize: 15.5,
    fontWeight: '900',
    color: colors.text.inverse,
  },
  gradeCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 10,
    backgroundColor: colors.cardWarm,
  },
  gradeText: {
    fontSize: 30,
    fontWeight: '900',
  },
  resultTitle: {
    fontSize: 21,
    fontWeight: '900',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 4,
  },
  resultSubtitle: {
    fontSize: 13,
    color: colors.text.secondary,
    textAlign: 'center',
    marginBottom: 14,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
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
    color: colors.text.secondary,
    marginBottom: 3,
  },
  statValue: {
    fontSize: 15.5,
    fontWeight: '900',
    color: colors.text.primary,
  },
  rewardBox: {
    marginBottom: 14,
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
    gap: 10,
  },
  rewardPillPractice: {
    backgroundColor: colors.background,
    borderColor: colors.borderDark,
  },
  rewardMainText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.pointDark,
  },
  rewardSubText: {
    fontSize: 11.5,
    color: colors.pointDark,
    marginTop: 2,
    opacity: 0.85,
  },
  rankBox: {
    backgroundColor: colors.background,
    borderRadius: 16,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.border,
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
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  newRecordText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: colors.primary,
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  rankMedal: {
    width: 30,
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
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryLight,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    borderRadius: 12,
    paddingVertical: 9,
    gap: 6,
  },
  shareBtnDone: {
    backgroundColor: colors.card,
    borderColor: colors.borderDark,
  },
  shareBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: colors.primary,
  },
  resultBtnRow: {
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
    flex: 1.35,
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
