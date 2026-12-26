import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  TextInput,
  Alert,
} from 'react-native';
import { Heart, MessageCircle, Trash2, Send, Pencil, BookOpen } from 'lucide-react-native';
import UserAvatar from '../UserAvatar';
import { colors } from '../../theme';
import { scaleHomeFont, type StoredHomeMode } from '../../utils/homeMode';
import { formatChatRoomTime } from '../../utils/messageHelpers';
import { FeedPostItem, FeedCommentItem } from './colorChallengeConstants';
import styles from './FeedStyles';

export interface ResolvedSenderInfo {
  name: string;
  avatar: string;
  color: string;
}

export interface FeedPostCardProps {
  post: FeedPostItem;
  senderInfo: ResolvedSenderInfo;
  isMine: boolean;
  myActorName: string;
  homeMode?: StoredHomeMode;
  resolveCommentSender: (comment: FeedCommentItem) => ResolvedSenderInfo;
  onToggleHeart: (post: FeedPostItem) => void;
  onSubmitComment: (postId: string, commentText: string) => void;
  onEditPost?: (post: FeedPostItem) => void;
  onDeletePost: (post: FeedPostItem) => void;
  onAddToPhotobook?: (post: FeedPostItem) => void;
  onPressPhoto?: (post: FeedPostItem, senderInfo: ResolvedSenderInfo) => void;
}

function FeedPostCard({
  post,
  senderInfo,
  isMine,
  myActorName,
  homeMode = 'default',
  resolveCommentSender,
  onToggleHeart,
  onSubmitComment,
  onEditPost,
  onDeletePost,
  onAddToPhotobook,
  onPressPhoto,
}: FeedPostCardProps): React.ReactElement {
  const [commentInputOpen, setCommentInputOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const fs = (size: number) => scaleHomeFont(size, homeMode);

  const colorSpec = post.colorMission?.colorSpec || null;
  const isHeartedByMe = post.hearts.includes(myActorName);
  const heartCount = post.hearts.length;
  const commentCount = post.comments.length;
  const formattedTime = formatChatRoomTime(post.createdAt, post.timestamp);
  const isSyncing = Boolean(post.isSending || post.id.startsWith('temp-'));

  const handleConfirmDelete = useCallback(() => {
    if (isSyncing) return;
    Alert.alert('기록 삭제', '이 피드 기록을 가족 모두에게서 삭제할까요?', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: () => onDeletePost(post),
      },
    ]);
  }, [isSyncing, onDeletePost, post]);

  const handleSendComment = useCallback(() => {
    if (isSyncing) return;
    const trimmed = commentDraft.trim();
    if (!trimmed) return;
    onSubmitComment(post.id, trimmed);
    setCommentDraft('');
  }, [isSyncing, commentDraft, onSubmitComment, post.id]);

  const heartSummaryLabel =
    heartCount > 0
      ? post.hearts.length <= 2
        ? `${post.hearts.join(', ')}님 공감`
        : `${post.hearts.slice(0, 2).join(', ')} 외 ${post.hearts.length - 2}명`
      : '';

  const showCommentsArea = commentCount > 0 || commentInputOpen;

  return (
    <View
      style={[
        styles.postCard,
        colorSpec && styles.postCardColorMission,
        colorSpec && { borderColor: colorSpec.borderHex },
      ]}
    >
      {/* 작성자 헤더 */}
      <View style={styles.postHeaderRow}>
        <View style={styles.postAuthorRow}>
          <UserAvatar avatar={senderInfo.avatar} size={38} />
          <View style={styles.postAuthorMeta}>
            <View style={styles.postAuthorNameRow}>
              <Text style={[styles.postAuthorName, { fontSize: fs(15) }]} numberOfLines={1}>
                {senderInfo.name}
              </Text>
              {colorSpec && (
                <View
                  style={[
                    styles.postColorBadge,
                    {
                      backgroundColor: colorSpec.softBg,
                      borderColor: colorSpec.borderHex,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.postColorDot,
                      { backgroundColor: colorSpec.hex },
                    ]}
                  />
                  <Text
                    style={[
                      styles.postColorBadgeText,
                      { color: colorSpec.accentTextHex, fontSize: fs(11) },
                    ]}
                  >
                    {colorSpec.shortTag}
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.postTimeText, { fontSize: fs(12) }]}>
              {post.isSending
                ? '올리는 중...'
                : post.isEdited
                  ? `${formattedTime} · 수정됨`
                  : formattedTime}
            </Text>
          </View>
        </View>

        {isMine && !isSyncing && (
          <View style={styles.postOwnerActionsRow}>
            {onEditPost && (
              <TouchableOpacity
                style={styles.editIconBtn}
                onPress={() => onEditPost(post)}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="내 피드 기록 수정"
              >
                <Pencil size={14} color={colors.text.secondary} />
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.deleteIconBtn}
              onPress={handleConfirmDelete}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="내 피드 기록 삭제"
            >
              <Trash2 size={15} color={colors.text.secondary} />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* 사진 영역 (컬러 챌린지 시 컬러 프레임 적용) */}
      {post.image ? (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => onPressPhoto?.(post, senderInfo)}
          style={[
            styles.postPhotoFrame,
            colorSpec && styles.postPhotoFrameColor,
            colorSpec && { borderColor: colorSpec.hex },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${senderInfo.name}님의 사진 크게 보기`}
        >
          <Image
            source={{ uri: post.image }}
            style={styles.postPhoto}
            resizeMode="cover"
          />
        </TouchableOpacity>
      ) : null}

      {/* 한 줄 기록 본문 */}
      {post.bodyText ? (
        <Text
          style={[
            styles.postBodyText,
            { fontSize: fs(15), lineHeight: fs(22) },
          ]}
        >
          {post.bodyText}
        </Text>
      ) : null}

      {/* 하트 공감 & 한 줄 댓글 액션 바 */}
      <View style={styles.postActionBar}>
        <View style={styles.postActionLeft}>
          <TouchableOpacity
            style={[
              styles.actionPillBtn,
              isHeartedByMe && styles.actionPillBtnHearted,
              isSyncing && { opacity: 0.5 },
            ]}
            onPress={() => !isSyncing && onToggleHeart(post)}
            disabled={isSyncing}
            activeOpacity={0.78}
            accessibilityRole="button"
            accessibilityLabel={isHeartedByMe ? '하트 공감 취소' : '하트 공감'}
          >
            <Heart
              size={15}
              color={isHeartedByMe ? '#DC2626' : colors.text.secondary}
              fill={isHeartedByMe ? '#EF4444' : 'none'}
            />
            <Text
              style={[
                styles.actionPillText,
                { fontSize: fs(13) },
                isHeartedByMe && styles.actionPillTextHearted,
              ]}
            >
              공감 {heartCount > 0 ? heartCount : ''}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionPillBtn, isSyncing && { opacity: 0.5 }]}
            onPress={() => !isSyncing && setCommentInputOpen((prev) => !prev)}
            disabled={isSyncing}
            activeOpacity={0.78}
            accessibilityRole="button"
            accessibilityLabel="한 줄 댓글 열기"
          >
            <MessageCircle size={15} color={colors.text.secondary} />
            <Text style={[styles.actionPillText, { fontSize: fs(13) }]}>
              댓글 {commentCount > 0 ? commentCount : ''}
            </Text>
          </TouchableOpacity>

          {post.image && onAddToPhotobook && (
            <TouchableOpacity
              style={[
                styles.actionPillBtn,
                styles.actionPillBtnPhotobook,
                isSyncing && { opacity: 0.5 },
              ]}
              onPress={() => !isSyncing && onAddToPhotobook(post)}
              disabled={isSyncing}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityLabel="이 사진을 포토북에 담기"
            >
              <BookOpen size={14} color={colors.primaryText} />
              <Text
                style={[
                  styles.actionPillText,
                  styles.actionPillTextPhotobook,
                  { fontSize: fs(12.5) },
                ]}
              >
                포토북에 담기
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {heartSummaryLabel ? (
          <Text style={[styles.heartNamesText, { fontSize: fs(12) }]} numberOfLines={1}>
            {heartSummaryLabel}
          </Text>
        ) : null}
      </View>

      {/* 한 줄 댓글 목록 & 입력창 */}
      {showCommentsArea && (
        <View style={styles.commentsBox}>
          {post.comments.map((comment) => {
            const cSender = resolveCommentSender(comment);
            const cTime = formatChatRoomTime(comment.createdAt, comment.timestamp);
            return (
              <View key={comment.id} style={styles.commentItemRow}>
                <UserAvatar avatar={cSender.avatar} size={24} />
                <View style={styles.commentContentCol}>
                  <View style={styles.commentMetaRow}>
                    <Text style={[styles.commentAuthorName, { fontSize: fs(12) }]} numberOfLines={1}>
                      {cSender.name}
                    </Text>
                    <Text style={[styles.commentTimeText, { fontSize: fs(11) }]}>{cTime}</Text>
                  </View>
                  <Text
                    style={[
                      styles.commentBodyText,
                      { fontSize: fs(13), lineHeight: fs(19) },
                    ]}
                  >
                    {comment.text}
                  </Text>
                </View>
              </View>
            );
          })}

          {commentInputOpen && (
            <View style={styles.commentInputRow}>
              <TextInput
                style={[styles.commentInput, { fontSize: fs(13) }]}
                value={commentDraft}
                onChangeText={setCommentDraft}
                placeholder="따뜻한 한 줄 댓글을 남겨보세요"
                placeholderTextColor={colors.text.subtle}
                returnKeyType="send"
                onSubmitEditing={handleSendComment}
                maxLength={200}
              />
              <TouchableOpacity
                style={[
                  styles.commentSendBtn,
                  !commentDraft.trim() && styles.commentSendBtnDisabled,
                ]}
                onPress={handleSendComment}
                disabled={!commentDraft.trim()}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="댓글 등록"
              >
                <Send
                  size={15}
                  color={
                    commentDraft.trim()
                      ? colors.text.inverse
                      : colors.text.secondary
                  }
                />
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

export default React.memo(FeedPostCard);
