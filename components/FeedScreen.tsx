import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Plus,
  Camera,
  Palette,
  Image as ImageIcon,
} from 'lucide-react-native';
import { colors } from '../theme';
import { supabase, isSupabaseReady } from '../lib/supabase';
import {
  awardWeeklyColorChallengePointsWithFallback,
  buildWeeklyColorChallengeRewardReason,
} from '../services/atomicRpcService';
import {
  getHomeModeStorageKey,
  normalizeHomeModeUserId,
  parseStoredHomeMode,
  scaleHomeFont,
  subscribeHomeModeChanges,
  type StoredHomeMode,
} from '../utils/homeMode';
import {
  ChatMessage,
  UserProfile,
  FamilyMember,
} from '../types/domain';
import {
  formatChatRoomTime,
  toggleMessageReactionText,
} from '../utils/messageHelpers';
import FeedImageViewerModal, {
  ViewerImageState,
} from './feed/FeedImageViewerModal';
import {
  getWeeklyColorChallenge,
  FEED_HEART_EMOJI,
  COLOR_CHALLENGE_ALL_PARTICIPATED_POINTS,
  FeedFilterType,
  FeedPostItem,
  FeedCommentItem,
  WeeklyCollagePhotoItem,
} from './feed/colorChallengeConstants';
import {
  buildFeedTimeline,
  buildWeeklyColorArchive,
  filterFeedPosts,
  serializeColorMissionText,
  serializeFeedCommentText,
  serializeEditedFeedPostText,
  shouldCollapseChallengeBannerByDefault,
} from './feed/feedTimelineHelpers';
import ColorChallengeBanner from './feed/ColorChallengeBanner';
import ColorArchiveModal from './feed/ColorArchiveModal';
import FeedPostCard, { ResolvedSenderInfo } from './feed/FeedPostCard';
import FeedComposerModal, {
  FeedComposerSubmitPayload,
} from './feed/FeedComposerModal';
import styles from './feed/FeedStyles';

export interface FeedScreenProps {
  isActive?: boolean;
  isLoading?: boolean;
  messages?: ChatMessage[];
  currentUser?: any;
  currentUserProfile?: UserProfile | null;
  onSendMessage?: (msg: any) => Promise<void> | void;
  onMarkAsRead?: (roomId?: string) => void;
  memberCount?: number;
  familyMembers?: FamilyMember[];
  onUpdateMessageVote?: (msgId: any, voteData: any) => void;
  onEditMessage?: (
    msgId: any,
    nextText: string,
    previousText?: string
  ) => Promise<boolean> | void;
  onToggleMessageReaction?: (
    msgId: any,
    emoji: string,
    actorName: string,
    optimisticNextText: string,
    previousText?: string
  ) => Promise<void> | void;
  onDeleteMessage?: (msgId: any, deleteType?: any) => void;
  onAddToPhotobook?: (photoUri: string) => void;
  onAwardPoints?: (amount: number, reason?: string) => Promise<boolean> | void;
  onSyncPointsBalance?: (
    newBalance: number,
    txMeta?: { type?: 'earn' | 'spend'; amount: number; reason: string; category?: string }
  ) => void;
}

const DEFAULT_MEMBERS: Record<string, ResolvedSenderInfo> = {
  mom: { name: '엄마', avatar: '👩‍🦰', color: '#FF6B47' },
  dad: { name: '아빠', avatar: '👨‍💼', color: '#3B82F6' },
  son: { name: '아들', avatar: '👦', color: '#10B981' },
  daughter: { name: '딸', avatar: '👧', color: '#F59E0B' },
};

const FILTER_OPTIONS: ReadonlyArray<{
  key: FeedFilterType;
  label: string;
}> = [
  { key: 'all', label: '전체' },
  { key: 'weekly_color', label: '이번 주 컬러' },
  { key: 'photos', label: '사진만' },
];

export default function FeedScreen({
  isActive = true,
  isLoading = false,
  messages = [],
  currentUser,
  currentUserProfile,
  onSendMessage,
  onMarkAsRead,
  memberCount = 0,
  familyMembers = [],
  onUpdateMessageVote,
  onEditMessage,
  onToggleMessageReaction,
  onDeleteMessage,
  onAddToPhotobook,
  onAwardPoints,
  onSyncPointsBalance,
}: FeedScreenProps): React.ReactElement {
  const insets = useSafeAreaInsets();
  const [activeFilter, setActiveFilter] = useState<FeedFilterType>('all');
  const [composerVisible, setComposerVisible] = useState(false);
  const [composerInitialChallenge, setComposerInitialChallenge] = useState(false);
  const [editingPost, setEditingPost] = useState<FeedPostItem | null>(null);
  const [archiveVisible, setArchiveVisible] = useState(false);
  const [viewerImage, setViewerImage] = useState<ViewerImageState | null>(null);
  const [weekRefreshTick, setWeekRefreshTick] = useState(0);
  const [homeMode, setHomeMode] = useState<StoredHomeMode>('default');

  const rewardedWeeksRef = useRef<Set<string>>(new Set());

  const homeModeUserId = useMemo(
    () =>
      normalizeHomeModeUserId(
        currentUserProfile?.id || currentUserProfile?.role || currentUser || null
      ),
    [currentUserProfile?.id, currentUserProfile?.role, currentUser]
  );

  useEffect(() => {
    let isMounted = true;
    let hasNewerModeUpdate = false;
    const storageKey = getHomeModeStorageKey(homeModeUserId);

    const unsubscribe = subscribeHomeModeChanges((changedUserId, nextMode) => {
      if (isMounted && changedUserId === homeModeUserId) {
        hasNewerModeUpdate = true;
        setHomeMode(nextMode);
      }
    });

    AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (!isMounted || hasNewerModeUpdate) return;
        setHomeMode(parseStoredHomeMode(raw) || 'default');
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [homeModeUserId]);

  const fs = useCallback(
    (size: number) => scaleHomeFont(size, homeMode),
    [homeMode]
  );

  // 탭 재진입 시 월요일 자정 주차 전환을 자동 반영
  useEffect(() => {
    if (isActive) {
      setWeekRefreshTick((t) => t + 1);
    }
  }, [isActive]);

  // 매주 월요일 ISO 주차 기준 12색 중 1개 자동 선정
  const weeklyChallenge = useMemo(
    () => getWeeklyColorChallenge(),
    [weekRefreshTick]
  );

  // O(1) 가족 구성원 조회 맵 (id / role 동시 매핑)
  const memberLookupMap = useMemo(() => {
    const map = new Map<string, FamilyMember>();
    if (Array.isArray(familyMembers)) {
      for (let i = 0; i < familyMembers.length; i++) {
        const m = familyMembers[i];
        if (!m || typeof m !== 'object') continue;
        if (m.id) map.set(String(m.id), m);
        if (m.role && !map.has(String(m.role))) {
          map.set(String(m.role), m);
        }
      }
    }
    return map;
  }, [familyMembers]);

  const resolveSender = useCallback(
    (
      profileId?: string,
      senderRole?: string,
      senderObj?: any,
      senderName?: string | null
    ): ResolvedSenderInfo => {
      if (senderObj && typeof senderObj === 'object' && senderObj.name) {
        return {
          name: senderObj.name,
          avatar: senderObj.avatar || '👦',
          color: senderObj.color || colors.primary,
        };
      }
      if (profileId) {
        const byId = memberLookupMap.get(String(profileId));
        if (byId) {
          return {
            name: byId.name,
            avatar: byId.avatar || '👦',
            color: byId.color || colors.primary,
          };
        }
      }
      if (senderRole) {
        const byRole = memberLookupMap.get(String(senderRole));
        if (byRole) {
          return {
            name: byRole.name,
            avatar: byRole.avatar || '👦',
            color: byRole.color || colors.primary,
          };
        }
      }
      const roleKey = String(senderRole || profileId || '');
      if (DEFAULT_MEMBERS[roleKey]) {
        return DEFAULT_MEMBERS[roleKey];
      }
      const looksLikeUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          roleKey
        );
      return {
        name: senderName || (looksLikeUuid ? '가족' : roleKey) || '가족',
        avatar: '👦',
        color: colors.text.secondary,
      };
    },
    [memberLookupMap]
  );

  const myActorName = useMemo(() => {
    if (currentUserProfile?.name) return currentUserProfile.name;
    const matched = memberLookupMap.get(String(currentUser || ''));
    if (matched?.name) return matched.name;
    return DEFAULT_MEMBERS[String(currentUser || '')]?.name || '가족';
  }, [currentUserProfile?.name, currentUser, memberLookupMap]);

  const totalFamilyMembers = useMemo(() => {
    const listLen = Array.isArray(familyMembers) ? familyMembers.length : 0;
    return Math.max(listLen, Number(memberCount) || 0);
  }, [familyMembers, memberCount]);

  // 기존 messages 배열을 피드 타임라인 + 이번 주 컬러 챌린지 집계로 변환
  const { posts, weeklyChallengeStats } = useMemo(
    () =>
      buildFeedTimeline(messages, {
        currentWeekKey: weeklyChallenge.weekKey,
        totalMembers: totalFamilyMembers,
        roomId: 'family-group',
      }),
    [messages, weeklyChallenge.weekKey, totalFamilyMembers]
  );

  const filteredPosts = useMemo(
    () => filterFeedPosts(posts, activeFilter, weeklyChallenge.weekKey),
    [posts, activeFilter, weeklyChallenge.weekKey]
  );

  // 12색 컬러 도감 & 주차별 컬러 엽서 아카이브 집계
  const colorArchive = useMemo(
    () =>
      buildWeeklyColorArchive(posts, {
        currentWeekKey: weeklyChallenge.weekKey,
        totalMembers: totalFamilyMembers,
      }),
    [posts, weeklyChallenge.weekKey, totalFamilyMembers]
  );

  // 피드 탭 활성화 시 읽음 처리 동기화
  useEffect(() => {
    if (isActive && onMarkAsRead) {
      onMarkAsRead('family-group');
    }
  }, [isActive, messages?.length, onMarkAsRead]);

  // 가족 전원 컬러 챌린지 참여 달성 시 주당 1회 포인트 보너스 자동 연동
  // (로컬 AsyncStorage + Supabase 서버 RPC/point_transactions 이중 검증으로 다중 기기 중복 지급 차단)
  useEffect(() => {
    if (!weeklyChallengeStats.isAllParticipated || (!onAwardPoints && !onSyncPointsBalance)) {
      return;
    }
    const familyId = currentUserProfile?.family_id || null;
    const familyKey = familyId || 'local';
    const rewardKey = `@famlink_color_challenge_reward_${familyKey}_${weeklyChallenge.weekKey}`;
    if (rewardedWeeksRef.current.has(rewardKey)) return;

    let cancelled = false;
    (async () => {
      try {
        const alreadyRewardedLocally = await AsyncStorage.getItem(rewardKey);
        if (cancelled) return;
        if (alreadyRewardedLocally) {
          rewardedWeeksRef.current.add(rewardKey);
          return;
        }

        rewardedWeeksRef.current.add(rewardKey);

        if (isSupabaseReady && familyId) {
          const result = await awardWeeklyColorChallengePointsWithFallback(supabase, {
            familyId,
            weekKey: weeklyChallenge.weekKey,
            colorName: weeklyChallenge.color.name,
            points: COLOR_CHALLENGE_ALL_PARTICIPATED_POINTS,
            userName: myActorName,
            onFallbackAward: onAwardPoints
              ? (pts, reason) => onAwardPoints(pts, reason)
              : undefined,
          });

          if (result.ok) {
            AsyncStorage.setItem(rewardKey, new Date().toISOString()).catch(() => {});
            if (
              !cancelled &&
              result.usedRpc &&
              !result.alreadyAwarded &&
              result.appliedDelta > 0 &&
              typeof result.newBalance === 'number' &&
              onSyncPointsBalance
            ) {
              onSyncPointsBalance(result.newBalance, {
                type: 'earn',
                amount: result.appliedDelta,
                reason: result.reason,
                category: 'color_challenge',
              });
            }
          } else {
            // 일시적 네트워크/서버 실패 시 (effect가 취소되었더라도) 다음 진입 때 재시도 가능하도록 잠금 해제
            rewardedWeeksRef.current.delete(rewardKey);
          }
        } else if (onAwardPoints) {
          const reason = buildWeeklyColorChallengeRewardReason(
            weeklyChallenge.weekKey,
            weeklyChallenge.color.name
          );
          const awarded = await onAwardPoints(COLOR_CHALLENGE_ALL_PARTICIPATED_POINTS, reason);
          if (awarded === false) {
            rewardedWeeksRef.current.delete(rewardKey);
          } else {
            AsyncStorage.setItem(rewardKey, new Date().toISOString()).catch(() => {});
          }
        }
      } catch (_) {
        rewardedWeeksRef.current.delete(rewardKey);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    weeklyChallengeStats.isAllParticipated,
    onAwardPoints,
    onSyncPointsBalance,
    currentUserProfile?.family_id,
    myActorName,
    weeklyChallenge.weekKey,
    weeklyChallenge.color.name,
  ]);

  const handleOpenComposer = useCallback((withColorChallenge: boolean) => {
    setComposerInitialChallenge(withColorChallenge);
    setComposerVisible(true);
  }, []);

  const handleSubmitPost = useCallback(
    async (payload: FeedComposerSubmitPayload) => {
      if (!onSendMessage) return;
      const serializedText = payload.isColorChallenge
        ? serializeColorMissionText(
            weeklyChallenge.weekKey,
            weeklyChallenge.color.id,
            payload.text
          )
        : payload.text;

      await onSendMessage({
        text: serializedText,
        image: payload.image,
        roomId: 'family-group',
      });
    },
    [onSendMessage, weeklyChallenge.weekKey, weeklyChallenge.color.id]
  );

  const handleToggleHeart = useCallback(
    (post: FeedPostItem) => {
      if (
        (!onToggleMessageReaction && !onUpdateMessageVote) ||
        !post.id ||
        post.isSending ||
        post.id.startsWith('temp-')
      ) {
        return;
      }
      const updatedRaw = toggleMessageReactionText(
        post.rawText,
        FEED_HEART_EMOJI,
        myActorName
      );
      if (onToggleMessageReaction) {
        onToggleMessageReaction(
          post.id,
          FEED_HEART_EMOJI,
          myActorName,
          updatedRaw,
          post.rawText
        );
      } else if (onUpdateMessageVote) {
        onUpdateMessageVote(post.id, updatedRaw);
      }
    },
    [onToggleMessageReaction, onUpdateMessageVote, myActorName]
  );

  const handleSubmitComment = useCallback(
    (postId: string, commentText: string) => {
      if (
        !onSendMessage ||
        !postId ||
        postId.startsWith('temp-') ||
        !commentText.trim()
      ) {
        return;
      }
      const payloadText = serializeFeedCommentText(postId, commentText);
      onSendMessage({
        text: payloadText,
        image: null,
        roomId: 'family-group',
      });
    },
    [onSendMessage]
  );

  const handleDeletePost = useCallback(
    (post: FeedPostItem) => {
      if (
        !onDeleteMessage ||
        !post.id ||
        post.isSending ||
        post.id.startsWith('temp-')
      ) {
        return;
      }
      onDeleteMessage(post.id, 'all');
    },
    [onDeleteMessage]
  );

  const handleOpenEditModal = useCallback((post: FeedPostItem) => {
    if (!post.id || post.isSending || post.id.startsWith('temp-')) return;
    setEditingPost(post);
    setComposerInitialChallenge(Boolean(post.colorMission));
    setComposerVisible(true);
  }, []);

  const handleSubmitEdit = useCallback(
    async (post: FeedPostItem, nextBodyText: string) => {
      if (!post.id || post.isSending || post.id.startsWith('temp-')) return;
      const nextRaw = serializeEditedFeedPostText(post.rawText, nextBodyText);
      if (onEditMessage) {
        await onEditMessage(post.id, nextRaw, post.rawText);
      } else if (onUpdateMessageVote) {
        onUpdateMessageVote(post.id, nextRaw);
      }
    },
    [onEditMessage, onUpdateMessageVote]
  );

  const handleAddToPhotobook = useCallback(
    (post: FeedPostItem) => {
      if (!post.image || !onAddToPhotobook) return;
      onAddToPhotobook(post.image);
    },
    [onAddToPhotobook]
  );

  const handlePressPhoto = useCallback(
    (post: FeedPostItem, senderInfo: ResolvedSenderInfo) => {
      if (!post.image) return;
      setViewerImage({
        uri: post.image,
        senderName: senderInfo.name,
        timestamp: formatChatRoomTime(post.createdAt, post.timestamp),
      });
    },
    []
  );

  const handlePressCollagePhoto = useCallback(
    (photo: WeeklyCollagePhotoItem) => {
      const sender = resolveSender(
        photo.senderKey,
        photo.senderKey,
        null,
        photo.senderName
      );
      setViewerImage({
        uri: photo.uri,
        senderName: sender.name,
        timestamp: formatChatRoomTime(photo.createdAt, '이번 주'),
      });
    },
    [resolveSender]
  );

  const resolveCommentSender = useCallback(
    (comment: FeedCommentItem): ResolvedSenderInfo =>
      resolveSender(
        comment.profileId,
        comment.sender,
        comment.senderObj,
        comment.senderName
      ),
    [resolveSender]
  );

  const isPostMine = useCallback(
    (post: FeedPostItem): boolean => {
      if (currentUserProfile?.id && post.profileId) {
        return String(post.profileId) === String(currentUserProfile.id);
      }
      if (currentUser && post.sender) {
        return String(post.sender) === String(currentUser);
      }
      return false;
    },
    [currentUserProfile?.id, currentUser]
  );

  const renderPostItem = useCallback(
    ({ item }: { item: FeedPostItem }) => {
      const senderInfo = resolveSender(
        item.profileId,
        item.sender,
        item.senderObj,
        item.senderName
      );
      return (
        <FeedPostCard
          post={item}
          senderInfo={senderInfo}
          isMine={isPostMine(item)}
          myActorName={myActorName}
          homeMode={homeMode}
          resolveCommentSender={resolveCommentSender}
          onToggleHeart={handleToggleHeart}
          onSubmitComment={handleSubmitComment}
          onEditPost={handleOpenEditModal}
          onDeletePost={handleDeletePost}
          onAddToPhotobook={onAddToPhotobook ? handleAddToPhotobook : undefined}
          onPressPhoto={handlePressPhoto}
        />
      );
    },
    [
      resolveSender,
      isPostMine,
      myActorName,
      homeMode,
      resolveCommentSender,
      handleToggleHeart,
      handleSubmitComment,
      handleOpenEditModal,
      handleDeletePost,
      onAddToPhotobook,
      handleAddToPhotobook,
      handlePressPhoto,
    ]
  );

  const isBannerCollapsedByDefault = useMemo(
    () =>
      shouldCollapseChallengeBannerByDefault(weeklyChallengeStats, [
        currentUserProfile?.id,
        currentUserProfile?.role,
        typeof currentUser === 'string' ? currentUser : null,
      ]),
    [weeklyChallengeStats, currentUserProfile?.id, currentUserProfile?.role, currentUser]
  );

  const renderListHeader = useCallback(
    () => (
      <ColorChallengeBanner
        challenge={weeklyChallenge}
        stats={weeklyChallengeStats}
        homeMode={homeMode}
        defaultCollapsed={isBannerCollapsedByDefault}
        onPressJoinChallenge={() => {
          setEditingPost(null);
          handleOpenComposer(true);
        }}
        onPressCollagePhoto={handlePressCollagePhoto}
      />
    ),
    [
      weeklyChallenge,
      weeklyChallengeStats,
      homeMode,
      isBannerCollapsedByDefault,
      handleOpenComposer,
      handlePressCollagePhoto,
    ]
  );

  const renderEmptyComponent = useCallback(() => {
    if (isLoading && posts.length === 0) {
      return (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIconCircle}>
            <ActivityIndicator size="small" color={colors.primaryCta} />
          </View>
          <Text style={[styles.emptyTitle, { fontSize: fs(16) }]}>
            가족 피드를 불러오는 중이에요...
          </Text>
          <Text style={[styles.emptySub, { fontSize: fs(13), lineHeight: fs(19) }]}>
            우리 가족의 소중한 사진과 컬러 챌린지 기록을 가져오고 있어요.
          </Text>
        </View>
      );
    }

    const isWeeklyFilter = activeFilter === 'weekly_color';
    const isPhotosFilter = activeFilter === 'photos';
    return (
      <View style={styles.emptyCard}>
        <View style={styles.emptyIconCircle}>
          {isWeeklyFilter ? (
            <Palette size={26} color={colors.primaryText} />
          ) : isPhotosFilter ? (
            <ImageIcon size={26} color={colors.primaryText} />
          ) : (
            <Camera size={26} color={colors.primaryText} />
          )}
        </View>
        <Text style={[styles.emptyTitle, { fontSize: fs(16) }]}>
          {isWeeklyFilter
            ? `아직 ${weeklyChallenge.color.name} 기록이 없어요`
            : isPhotosFilter
              ? '아직 올라온 가족 사진이 없어요'
              : '가족의 첫 번째 피드를 남겨보세요'}
        </Text>
        <Text style={[styles.emptySub, { fontSize: fs(13), lineHeight: fs(19) }]}>
          {isWeeklyFilter
            ? `${weeklyChallenge.color.hint}`
            : '오늘의 소소한 사진과 한 줄 기록이 모여 가족 포토북과 반려몽 온기가 자라나요.'}
        </Text>
        <TouchableOpacity
          style={styles.emptyCtaBtn}
          onPress={() => {
            setEditingPost(null);
            handleOpenComposer(isWeeklyFilter);
          }}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={
            isWeeklyFilter ? '이번 주 컬러 참여하기' : '첫 사진·기록 올리기'
          }
        >
          <Plus size={16} color={colors.text.inverse} />
          <Text style={[styles.emptyCtaBtnText, { fontSize: fs(14) }]}>
            {isWeeklyFilter ? '이번 주 컬러 참여하기' : '첫 사진·기록 올리기'}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }, [isLoading, posts.length, activeFilter, weeklyChallenge, fs, handleOpenComposer]);

  return (
    <View style={styles.screenContainer}>
      {/* 상단 피드 헤더 & 필터 칩 */}
      <View style={styles.headerArea}>
        <View style={styles.headerTitleRow}>
          <View style={styles.headerTitleGroup}>
            <Text style={[styles.headerTitle, { fontSize: fs(20) }]} numberOfLines={1}>
              가족 피드
            </Text>
            <View style={styles.headerCountBadge}>
              <Text style={[styles.headerCountText, { fontSize: fs(12) }]} numberOfLines={1}>
                추억 {posts.length}개
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.headerArchiveBtn}
            onPress={() => setArchiveVisible(true)}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel={`컬러 도감 열기 (${colorArchive.collectedCount}/${colorArchive.totalPaletteCount})`}
          >
            <Palette size={14} color={colors.primaryText} />
            <Text style={[styles.headerArchiveBtnText, { fontSize: fs(12) }]} numberOfLines={1}>
              컬러 도감 ({colorArchive.collectedCount}/{colorArchive.totalPaletteCount})
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.filterRow}>
          {FILTER_OPTIONS.map((opt) => {
            const active = activeFilter === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                style={[
                  styles.filterChip,
                  active && styles.filterChipActive,
                ]}
                onPress={() => setActiveFilter(opt.key)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                {opt.key === 'weekly_color' && (
                  <View
                    style={[
                      styles.postColorDot,
                      {
                        backgroundColor: active
                          ? colors.text.inverse
                          : weeklyChallenge.color.hex,
                      },
                    ]}
                  />
                )}
                <Text
                  style={[
                    styles.filterChipText,
                    { fontSize: fs(13) },
                    active && styles.filterChipTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 가족 피드 타임라인 */}
      <FlatList
        data={filteredPosts}
        keyExtractor={(item) => item.id}
        renderItem={renderPostItem}
        ListHeaderComponent={renderListHeader}
        ListEmptyComponent={renderEmptyComponent}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      />

      {/* 우하단 플로팅 '+ 기록 올리기' 버튼 (빈 피드에서는 빈 상태 카드 CTA와 중복 방지) */}
      {filteredPosts.length > 0 && (
        <TouchableOpacity
          style={styles.fabButton}
          onPress={() => {
            setEditingPost(null);
            handleOpenComposer(false);
          }}
          activeOpacity={0.88}
          accessibilityRole="button"
          accessibilityLabel="새 피드 기록 올리기"
        >
          <Plus size={18} color={colors.text.inverse} />
          <Text style={[styles.fabButtonText, { fontSize: fs(14) }]}>기록 올리기</Text>
        </TouchableOpacity>
      )}

      {/* 기록 작성 / 수정 모달 */}
      <FeedComposerModal
        visible={composerVisible}
        challenge={weeklyChallenge}
        initialColorChallenge={composerInitialChallenge}
        editingPost={editingPost}
        onClose={() => {
          setComposerVisible(false);
          setEditingPost(null);
        }}
        onSubmit={handleSubmitPost}
        onSubmitEdit={handleSubmitEdit}
      />

      {/* 12색 컬러 도감 & 주차별 컬러 엽서 아카이브 모달 */}
      <ColorArchiveModal
        visible={archiveVisible}
        archive={colorArchive}
        resolveSender={resolveSender}
        onClose={() => setArchiveVisible(false)}
        onPressStartChallenge={() => {
          setArchiveVisible(false);
          setEditingPost(null);
          handleOpenComposer(true);
        }}
      />

      {/* 전체화면 사진 뷰어 */}
      <FeedImageViewerModal
        viewerImage={viewerImage}
        onCloseViewer={() => setViewerImage(null)}
        insetsTop={insets.top}
        insetsBottom={insets.bottom}
      />
    </View>
  );
}
