import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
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
import {
  ChatMessage,
  UserProfile,
  FamilyMember,
  SmallTalkState,
} from '../types/domain';
import {
  parseReplyHeader,
  parsePhotobookOrderData,
  formatChatRoomTime,
  parseKoreanTimeToMs,
  toggleMessageReactionText,
} from './chat/chatHelpers';
import ChatImageViewerModal, {
  ViewerImageState,
} from './chat/ChatImageViewerModal';
import {
  getWeeklyColorChallenge,
  buildFeedTimeline,
  buildWeeklyColorArchive,
  filterFeedPosts,
  serializeColorMissionText,
  serializeFeedCommentText,
  FEED_HEART_EMOJI,
  COLOR_CHALLENGE_ALL_PARTICIPATED_POINTS,
  FeedFilterType,
  FeedPostItem,
  FeedCommentItem,
  WeeklyCollagePhotoItem,
} from './feed/colorChallengeConstants';
import ColorChallengeBanner from './feed/ColorChallengeBanner';
import ColorArchiveModal from './feed/ColorArchiveModal';
import FeedPostCard, { ResolvedSenderInfo } from './feed/FeedPostCard';
import FeedComposerModal, {
  FeedComposerSubmitPayload,
} from './feed/FeedComposerModal';
import styles from './feed/FeedStyles';

// 기존 호출부(hooks/useFamilyActions.ts 등)와의 하위 호환 재수출 유지
export {
  parseReplyHeader,
  parsePhotobookOrderData,
  formatChatRoomTime,
  parseKoreanTimeToMs,
};

export interface ChatScreenProps {
  isActive?: boolean;
  messages?: ChatMessage[];
  currentUser?: any;
  currentUserProfile?: UserProfile | null;
  onSendMessage?: (msg: any) => Promise<void> | void;
  onMarkAsRead?: (roomId?: string) => void;
  memberCount?: number;
  familyMembers?: FamilyMember[];
  smallTalk?: SmallTalkState | any;
  onNavigateScreen?: ((screenName: string, params?: any) => void) | null;
  customRooms?: any[];
  onCreateCustomRoom?: (room: any) => void;
  onAddEvent?: (event: any) => void;
  onAddShoppingItem?: (item: any) => void;
  onAddChore?: (chore: any) => void;
  onUpdateMessageVote?: (msgId: any, voteData: any) => void;
  onDeleteMessage?: (msgId: any, deleteType?: any) => void;
  onAwardPoints?: (amount: number, reason?: string) => Promise<boolean> | void;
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

export default function ChatScreen({
  isActive = true,
  messages = [],
  currentUser,
  currentUserProfile,
  onSendMessage,
  onMarkAsRead,
  memberCount = 0,
  familyMembers = [],
  onUpdateMessageVote,
  onDeleteMessage,
  onAwardPoints,
}: ChatScreenProps): React.ReactElement {
  const insets = useSafeAreaInsets();
  const [activeFilter, setActiveFilter] = useState<FeedFilterType>('all');
  const [composerVisible, setComposerVisible] = useState(false);
  const [composerInitialChallenge, setComposerInitialChallenge] = useState(false);
  const [archiveVisible, setArchiveVisible] = useState(false);
  const [viewerImage, setViewerImage] = useState<ViewerImageState | null>(null);
  const [weekRefreshTick, setWeekRefreshTick] = useState(0);

  const rewardedWeeksRef = useRef<Set<string>>(new Set());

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
  useEffect(() => {
    if (!weeklyChallengeStats.isAllParticipated || !onAwardPoints) return;
    const familyKey = currentUserProfile?.family_id || 'local';
    const rewardKey = `@famlink_color_challenge_reward_${familyKey}_${weeklyChallenge.weekKey}`;
    if (rewardedWeeksRef.current.has(rewardKey)) return;

    let cancelled = false;
    AsyncStorage.getItem(rewardKey)
      .then((alreadyRewarded) => {
        if (cancelled || alreadyRewarded) {
          rewardedWeeksRef.current.add(rewardKey);
          return;
        }
        rewardedWeeksRef.current.add(rewardKey);
        AsyncStorage.setItem(rewardKey, new Date().toISOString()).catch(() => {});
        onAwardPoints(
          COLOR_CHALLENGE_ALL_PARTICIPATED_POINTS,
          `주간 컬러 챌린지 전원 달성 (${weeklyChallenge.color.name})`
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    weeklyChallengeStats.isAllParticipated,
    onAwardPoints,
    currentUserProfile?.family_id,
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
        !onUpdateMessageVote ||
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
      onUpdateMessageVote(post.id, updatedRaw);
    },
    [onUpdateMessageVote, myActorName]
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
          resolveCommentSender={resolveCommentSender}
          onToggleHeart={handleToggleHeart}
          onSubmitComment={handleSubmitComment}
          onDeletePost={handleDeletePost}
          onPressPhoto={handlePressPhoto}
        />
      );
    },
    [
      resolveSender,
      isPostMine,
      myActorName,
      resolveCommentSender,
      handleToggleHeart,
      handleSubmitComment,
      handleDeletePost,
      handlePressPhoto,
    ]
  );

  const renderListHeader = useCallback(
    () => (
      <ColorChallengeBanner
        challenge={weeklyChallenge}
        stats={weeklyChallengeStats}
        onPressJoinChallenge={() => handleOpenComposer(true)}
        onPressCollagePhoto={handlePressCollagePhoto}
      />
    ),
    [
      weeklyChallenge,
      weeklyChallengeStats,
      handleOpenComposer,
      handlePressCollagePhoto,
    ]
  );

  const renderEmptyComponent = useCallback(() => {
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
        <Text style={styles.emptyTitle}>
          {isWeeklyFilter
            ? `아직 ${weeklyChallenge.color.name} 기록이 없어요`
            : isPhotosFilter
              ? '아직 올라온 가족 사진이 없어요'
              : '가족의 첫 번째 피드를 남겨보세요'}
        </Text>
        <Text style={styles.emptySub}>
          {isWeeklyFilter
            ? `${weeklyChallenge.color.hint}`
            : '오늘의 소소한 사진과 한 줄 기록이 모여 가족 포토북과 반려몽 온기가 자라나요.'}
        </Text>
      </View>
    );
  }, [activeFilter, weeklyChallenge]);

  return (
    <View style={styles.screenContainer}>
      {/* 상단 피드 헤더 & 필터 칩 */}
      <View style={styles.headerArea}>
        <View style={styles.headerTitleRow}>
          <View style={styles.headerTitleGroup}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              가족 피드
            </Text>
            <View style={styles.headerCountBadge}>
              <Text style={styles.headerCountText} numberOfLines={1}>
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
            <Text style={styles.headerArchiveBtnText} numberOfLines={1}>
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

      {/* 우하단 플로팅 '+ 기록 올리기' 버튼 */}
      <TouchableOpacity
        style={styles.fabButton}
        onPress={() => handleOpenComposer(false)}
        activeOpacity={0.88}
        accessibilityRole="button"
        accessibilityLabel="새 피드 기록 올리기"
      >
        <Plus size={18} color={colors.text.inverse} />
        <Text style={styles.fabButtonText}>기록 올리기</Text>
      </TouchableOpacity>

      {/* 기록 작성 모달 */}
      <FeedComposerModal
        visible={composerVisible}
        challenge={weeklyChallenge}
        initialColorChallenge={composerInitialChallenge}
        onClose={() => setComposerVisible(false)}
        onSubmit={handleSubmitPost}
      />

      {/* 12색 컬러 도감 & 주차별 컬러 엽서 아카이브 모달 */}
      <ColorArchiveModal
        visible={archiveVisible}
        archive={colorArchive}
        resolveSender={resolveSender}
        onClose={() => setArchiveVisible(false)}
        onPressStartChallenge={() => {
          setArchiveVisible(false);
          handleOpenComposer(true);
        }}
      />

      {/* 전체화면 사진 뷰어 */}
      <ChatImageViewerModal
        viewerImage={viewerImage}
        onCloseViewer={() => setViewerImage(null)}
        mediaDrawerVisible={false}
        onCloseMediaDrawer={() => {}}
        roomMessages={messages}
        onSelectPhotoFromDrawer={(photo) => setViewerImage(photo)}
        insetsTop={insets.top}
        insetsBottom={insets.bottom}
      />
    </View>
  );
}
