/**
 * FamLink 가족 피드 직렬화·파싱·타임라인·아카이브 순수 헬퍼
 * - colorChallengeConstants.ts(순수 상수/타입)에서 분리된 데이터 가공 계층
 */

import {
  WEEKLY_COLOR_PALETTE,
  FEED_HEART_EMOJI,
  getColorSpecById,
  getIsoWeekInfo,
  formatWeekKeyLabel,
  computeWeeklyCollageLimit,
  type WeeklyColorSpec,
  type ParsedColorMission,
  type ParsedFeedComment,
  type ParsedFeedMessage,
  type FeedCommentItem,
  type FeedPostItem,
  type WeeklyCollagePhotoItem,
  type WeeklyChallengeStats,
  type WeeklyColorArchiveStatus,
  type WeeklyArchiveMemoItem,
  type WeeklyColorArchiveEntry,
  type WeeklyColorArchiveSummary,
  type BuildWeeklyColorArchiveOptions,
  type FeedFilterType,
} from './colorChallengeConstants';

const REACT_SUFFIX_REGEX = /\n?\[\[REACT:(\{[\s\S]*?\})\]\]\s*$/;
const EDITED_SUFFIX_REGEX = /\n?\[\[EDITED\]\]\s*$/;
const COLOR_MISSION_REGEX = /^\[COLOR_MISSION:(\d{4}-W\d{2}):([a-z0-9_-]+)\](?:\s+([\s\S]*))?$/i;
const FEED_COMMENT_REGEX = /^\[FEED_COMMENT:([^\]]+)\](?:\s+([\s\S]*))?$/;

function hasValidPhotoUri(uri?: string | null): uri is string {
  return typeof uri === 'string' && uri.trim().length > 0;
}

/**
 * 컬러 챌린지 게시글 텍스트 직렬화
 * 예: [COLOR_MISSION:2026-W52:sunshine_yellow] 오늘 산책길 노란 꽃!
 */
export function serializeColorMissionText(
  weekKey: string,
  colorId: string,
  bodyText?: string | null
): string {
  const safeWeek = String(weekKey || getIsoWeekInfo().weekKey).trim();
  const safeColor = String(colorId || WEEKLY_COLOR_PALETTE[0].id).trim();
  const trimmedBody = typeof bodyText === 'string' ? bodyText.trim() : '';
  return trimmedBody
    ? `[COLOR_MISSION:${safeWeek}:${safeColor}] ${trimmedBody}`
    : `[COLOR_MISSION:${safeWeek}:${safeColor}]`;
}

/**
 * 컬러 챌린지 프리픽스 파싱
 */
export function parseColorMissionText(
  rawText?: string | null
): ParsedColorMission | null {
  if (!rawText || typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  const match = trimmed.match(COLOR_MISSION_REGEX);
  if (!match) return null;

  const weekKey = match[1].toUpperCase();
  const colorId = match[2];
  const bodyText = (match[3] || '').trim();
  return {
    weekKey,
    colorId,
    colorSpec: getColorSpecById(colorId),
    bodyText,
  };
}

/**
 * 피드 한 줄 댓글 직렬화
 * 예: [FEED_COMMENT:msg-123] 너무 예쁘다!
 */
export function serializeFeedCommentText(
  parentId: string | number,
  commentText: string
): string {
  const safeParent = String(parentId || '').trim();
  const trimmed = String(commentText || '').trim();
  return `[FEED_COMMENT:${safeParent}] ${trimmed}`;
}

/**
 * 피드 한 줄 댓글 파싱
 */
export function parseFeedCommentText(
  rawText?: string | null
): ParsedFeedComment | null {
  if (!rawText || typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  const match = trimmed.match(FEED_COMMENT_REGEX);
  if (!match) return null;

  const parentId = match[1].trim();
  const commentText = (match[2] || '').trim();
  if (!parentId || !commentText) return null;
  return {
    parentId,
    commentText,
  };
}

/**
 * 푸시 알림용 피드/컬러챌린지/댓글 미리보기 텍스트 포맷터
 * [COLOR_MISSION:...] / [FEED_COMMENT:...] 원시 프리픽스 노출을 방지합니다.
 */
export function formatFeedNotificationPreview(
  rawText?: string | null,
  hasImage?: boolean
): string {
  const trimmed = typeof rawText === 'string' ? rawText.trim() : '';
  const mission = parseColorMissionText(trimmed);
  if (mission) {
    const colorName = mission.colorSpec?.name || '이번 주 컬러';
    if (mission.bodyText) {
      return `[${colorName} 챌린지] ${mission.bodyText}`;
    }
    return `[${colorName} 챌린지] 사진을 올렸어요.`;
  }

  const comment = parseFeedCommentText(trimmed);
  if (comment) {
    return `피드 댓글: ${comment.commentText}`;
  }

  if (trimmed) return trimmed;
  return hasImage ? '새 사진을 올렸어요.' : '새 피드를 올렸어요.';
}

/**
 * 메시지 텍스트에서 [[REACT:...]] / [[EDITED]] 메타를 분리 (chatHelpers와 완전 호환)
 */
export function extractFeedReactions(rawText?: string | null): {
  cleanText: string;
  reactions: Record<string, string[]>;
  isEdited: boolean;
} {
  if (typeof rawText !== 'string') {
    return { cleanText: '', reactions: {}, isEdited: false };
  }

  let working = rawText;
  let reactions: Record<string, string[]> = {};

  const reactMatch = working.match(REACT_SUFFIX_REGEX);
  if (reactMatch && reactMatch[1]) {
    try {
      const parsed = JSON.parse(reactMatch[1]);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        reactions = parsed;
        working = working.slice(0, reactMatch.index ?? working.length);
      }
    } catch (_) {}
  }

  let isEdited = false;
  const editedMatch = working.match(EDITED_SUFFIX_REGEX);
  if (editedMatch) {
    isEdited = true;
    working = working.slice(0, editedMatch.index ?? working.length);
  }

  return { cleanText: working, reactions, isEdited };
}

function stripLegacyReplyHeader(text: string): string {
  if (!text.startsWith('[답장:')) return text;
  const closeIdx = text.indexOf(']');
  if (closeIdx === -1) return text;
  let rest = text.slice(closeIdx + 1);
  if (rest.startsWith('\r\n')) rest = rest.slice(2);
  else if (rest.startsWith('\n')) rest = rest.slice(1);
  return rest;
}

function formatLegacyRichCardSummary(text: string): string | null {
  if (text.startsWith('[포토북카드]') || text.startsWith('[포토북주문]')) {
    try {
      const data = JSON.parse(text.replace(/^\[포토북(?:카드|주문)\]\s*/, ''));
      const title = typeof data?.bookTitle === 'string' ? data.bookTitle : '우리 가족 이야기';
      // 과거 미니게임 기록 공유가 [포토북카드]로 잘못 감싸져 저장된 레거시 메시지 보정
      const isLegacyMiswrappedMinigame =
        !data?.volume &&
        !data?.orderNumber &&
        !data?.recipient &&
        data?.totalPrice === undefined &&
        /\[(과일 슬라이스|버블 머지)[^\]]*\]/.test(title);
      if (isLegacyMiswrappedMinigame) {
        return title;
      }
      return `포토북 주문: ${title}`;
    } catch (_) {
      return '포토북 주문이 접수되었어요.';
    }
  }
  if (text.startsWith('[집안일카드]') || text.startsWith('[장보기카드]')) {
    try {
      const data = JSON.parse(text.replace(/^\[(?:집안일|장보기)카드\]\s*/, ''));
      return `집안일 공유: ${data?.title || '새 할 일'}`;
    } catch (_) {
      return '집안일 카드를 공유했어요.';
    }
  }
  if (text.startsWith('[일정공유]')) {
    try {
      const data = JSON.parse(text.replace(/^\[일정공유\]\s*/, ''));
      return `일정 공유: ${data?.title || '가족 일정'}`;
    } catch (_) {
      return '캘린더 일정을 공유했어요.';
    }
  }
  if (text.startsWith('[가족투표]')) {
    try {
      const data = JSON.parse(text.replace(/^\[가족투표\]\s*/, ''));
      return `가족 투표: ${data?.title || '진행 중인 투표'}`;
    } catch (_) {
      return '가족 투표를 공유했어요.';
    }
  }
  if (text.startsWith('[위치공유]')) {
    try {
      const data = JSON.parse(text.replace(/^\[위치공유\]\s*/, ''));
      return `위치 공유: ${data?.title || '모임 장소'}`;
    } catch (_) {
      return '위치를 공유했어요.';
    }
  }
  if (text.startsWith('[음성메모]')) {
    try {
      const data = JSON.parse(text.replace(/^\[음성메모\]\s*/, ''));
      return `음성 메모 (${data?.duration || 3}초)`;
    } catch (_) {
      return '음성 메모를 보냈어요.';
    }
  }
  if (text.startsWith('[동영상]')) {
    try {
      const data = JSON.parse(text.replace(/^\[동영상\]\s*/, ''));
      return `동영상 공유: ${data?.name || '가족 영상'}`;
    } catch (_) {
      return '동영상을 공유했어요.';
    }
  }
  if (text.startsWith('[파일]')) {
    try {
      const data = JSON.parse(text.replace(/^\[파일\]\s*/, ''));
      return `파일 공유: ${data?.name || '첨부 문서'}`;
    } catch (_) {
      return '파일을 공유했어요.';
    }
  }
  return null;
}

/**
 * 단일 messages 레코드 텍스트를 피드 모델(게시글/댓글/시스템/삭제)로 파싱
 */
export function parseFeedMessage(
  rawText?: string | null,
  isDeletedFlag?: boolean
): ParsedFeedMessage {
  const { cleanText, reactions, isEdited } = extractFeedReactions(rawText);
  const hearts = Array.isArray(reactions[FEED_HEART_EMOJI])
    ? reactions[FEED_HEART_EMOJI].filter((v): v is string => typeof v === 'string' && v.length > 0)
    : [];

  const trimmed = cleanText.trim();
  if (isDeletedFlag || trimmed === '[삭제된 메시지입니다]') {
    return {
      kind: 'deleted',
      cleanText: '',
      bodyText: '',
      reactions,
      hearts,
      isEdited,
      colorMission: null,
      comment: null,
    };
  }

  const withoutReply = stripLegacyReplyHeader(trimmed).trim();
  if (
    withoutReply.startsWith('[공지설정]') ||
    withoutReply.startsWith('[공지해제]') ||
    withoutReply.startsWith('[공지등록]') ||
    withoutReply.startsWith('[방생성]')
  ) {
    return {
      kind: 'system',
      cleanText: withoutReply,
      bodyText: withoutReply,
      reactions,
      hearts,
      isEdited,
      colorMission: null,
      comment: null,
    };
  }

  // 빈 댓글 프리픽스([FEED_COMMENT:id] + 빈 본문)는 화면에 노출하지 않음
  if (FEED_COMMENT_REGEX.test(withoutReply)) {
    const comment = parseFeedCommentText(withoutReply);
    if (!comment) {
      return {
        kind: 'system',
        cleanText: '',
        bodyText: '',
        reactions,
        hearts,
        isEdited,
        colorMission: null,
        comment: null,
      };
    }
    return {
      kind: 'comment',
      cleanText: withoutReply,
      bodyText: comment.commentText,
      reactions,
      hearts,
      isEdited,
      colorMission: null,
      comment,
    };
  }

  const colorMission = parseColorMissionText(withoutReply);
  if (colorMission) {
    return {
      kind: 'post',
      cleanText: withoutReply,
      bodyText: colorMission.bodyText,
      reactions,
      hearts,
      isEdited,
      colorMission,
      comment: null,
    };
  }

  const legacySummary = formatLegacyRichCardSummary(withoutReply);
  if (legacySummary) {
    return {
      kind: 'post',
      cleanText: withoutReply,
      bodyText: legacySummary,
      reactions,
      hearts,
      isEdited,
      colorMission: null,
      comment: null,
    };
  }

  return {
    kind: 'post',
    cleanText: withoutReply,
    bodyText: withoutReply,
    reactions,
    hearts,
    isEdited,
    colorMission: null,
    comment: null,
  };
}

function resolveMessageSenderKey(msg: any): string {
  if (!msg) return 'unknown';
  return String(
    msg.profile_id ||
      msg.senderObj?.id ||
      msg.sender ||
      msg.senderName ||
      'unknown'
  );
}

function resolveMessageTimestampMs(msg: any, fallbackIndex: number): number {
  const raw = msg?.created_at || msg?.rawDate;
  if (raw) {
    const t = new Date(raw).getTime();
    if (!isNaN(t)) return t;
  }
  return fallbackIndex;
}

export interface BuildFeedTimelineOptions {
  currentWeekKey?: string;
  totalMembers?: number;
  roomId?: string;
}

/**
 * 기존 messages 배열을 피드 타임라인(최신순 게시글 + 게시글별 댓글 + 이번 주 컬러 챌린지 집계)으로 변환
 */
export function buildFeedTimeline(
  messages: any[] = [],
  options: BuildFeedTimelineOptions = {}
): {
  posts: FeedPostItem[];
  commentsByPostId: Record<string, FeedCommentItem[]>;
  weeklyChallengeStats: WeeklyChallengeStats;
} {
  const targetWeekKey = options.currentWeekKey || getIsoWeekInfo().weekKey;
  const totalMembers = Math.max(0, Number(options.totalMembers) || 0);
  const targetRoomId = options.roomId || 'family-group';

  const safeMessages = Array.isArray(messages) ? messages : [];
  const rawCommentsByPostId: Record<
    string,
    Array<{ item: FeedCommentItem; sortTime: number; orderIdx: number }>
  > = {};
  const rawPosts: Array<{ post: FeedPostItem; sortTime: number; orderIdx: number }> = [];

  for (let i = 0; i < safeMessages.length; i++) {
    const msg = safeMessages[i];
    if (!msg || typeof msg !== 'object') continue;

    // 1:1 비공개방이나 커스텀 방 메시지는 가족 피드(family-group)에 섞이지 않도록 분리
    const msgRoom = msg.room_id || 'family-group';
    if (msgRoom !== targetRoomId) continue;

    const rawText = typeof msg.text === 'string' ? msg.text : '';
    const parsed = parseFeedMessage(rawText, Boolean(msg.is_deleted));
    if (parsed.kind === 'system' || parsed.kind === 'deleted') continue;

    const imageUri =
      (typeof msg.image_url === 'string' && msg.image_url.trim()) ||
      (typeof msg.image === 'string' && msg.image.trim()) ||
      null;

    if (parsed.kind === 'comment' && parsed.comment) {
      const parentKey = parsed.comment.parentId;
      if (!rawCommentsByPostId[parentKey]) {
        rawCommentsByPostId[parentKey] = [];
      }
      rawCommentsByPostId[parentKey].push({
        sortTime: resolveMessageTimestampMs(msg, i),
        orderIdx: i,
        item: {
          id: String(msg.id ?? `comment-${i}`),
          parentId: parentKey,
          text: parsed.comment.commentText,
          senderKey: resolveMessageSenderKey(msg),
          profileId: msg.profile_id,
          sender: msg.sender,
          senderObj: msg.senderObj,
          senderName: msg.senderName,
          createdAt: msg.created_at || msg.rawDate,
          timestamp: msg.timestamp,
          rawMessage: msg,
        },
      });
      continue;
    }

    // 빈 텍스트 + 이미지 없음은 표시 생략
    if (!parsed.bodyText && !imageUri && !parsed.colorMission) continue;

    const postId = String(msg.id ?? `post-${i}`);
    rawPosts.push({
      sortTime: resolveMessageTimestampMs(msg, i),
      orderIdx: i,
      post: {
        id: postId,
        rawText,
        bodyText: parsed.bodyText,
        image: imageUri,
        colorMission: parsed.colorMission,
        reactions: parsed.reactions,
        hearts: parsed.hearts,
        comments: [],
        senderKey: resolveMessageSenderKey(msg),
        profileId: msg.profile_id,
        sender: msg.sender,
        senderObj: msg.senderObj,
        senderName: msg.senderName,
        createdAt: msg.created_at || msg.rawDate,
        timestamp: msg.timestamp,
        isEdited: Boolean(parsed.isEdited),
        isSending: Boolean(msg.isSending),
        rawMessage: msg,
      },
    });
  }

  // 댓글은 시간순(오래된 순) 정렬
  const commentsByPostId: Record<string, FeedCommentItem[]> = {};
  for (const parentKey of Object.keys(rawCommentsByPostId)) {
    rawCommentsByPostId[parentKey].sort((a, b) => {
      if (a.sortTime !== b.sortTime) return a.sortTime - b.sortTime;
      return a.orderIdx - b.orderIdx;
    });
    commentsByPostId[parentKey] = rawCommentsByPostId[parentKey].map((c) => c.item);
  }

  // 게시글은 최신순 정렬 (동일 타임스탬프면 뒤쪽 인덱스가 최신)
  rawPosts.sort((a, b) => {
    if (b.sortTime !== a.sortTime) return b.sortTime - a.sortTime;
    return b.orderIdx - a.orderIdx;
  });

  const participantSet = new Set<string>();
  const allMissionPhotoCandidates: WeeklyCollagePhotoItem[] = [];
  let missionPostsCount = 0;

  const posts: FeedPostItem[] = rawPosts.map(({ post }) => {
    const attachedComments = commentsByPostId[post.id] || [];
    const hydrated: FeedPostItem = {
      ...post,
      comments: attachedComments,
    };

    if (post.colorMission && post.colorMission.weekKey === targetWeekKey && hasValidPhotoUri(post.image)) {
      missionPostsCount += 1;
      if (post.senderKey && post.senderKey !== 'unknown') {
        participantSet.add(post.senderKey);
      }
      allMissionPhotoCandidates.push({
        postId: post.id,
        uri: post.image,
        senderKey: post.senderKey,
        senderName: post.senderName || post.senderObj?.name || null,
        createdAt: post.createdAt,
      });
    }

    return hydrated;
  });

  const participantKeys = Array.from(participantSet);
  const participantCount = participantKeys.length;
  const effectiveTotalMembers = Math.max(totalMembers, participantCount);
  const collageLimit = computeWeeklyCollageLimit(
    effectiveTotalMembers,
    participantCount
  );

  // 적응형 컬러 콜라주(최대 10장): 서로 다른 가족 구성원의 최신 사진을 우선 1장씩 배치한 뒤, 남는 칸을 추가 사진으로 채움
  const collagePhotos = selectWeeklyCollagePhotos(
    allMissionPhotoCandidates,
    collageLimit
  );

  return {
    posts,
    commentsByPostId,
    weeklyChallengeStats: {
      weekKey: targetWeekKey,
      participantKeys,
      participantCount,
      totalMembers: effectiveTotalMembers,
      // 가족 수(totalMembers)가 아직 로드되지 않은 0 상태에서는 전원 참여로 오판하지 않음
      isAllParticipated: totalMembers > 0 && participantCount >= totalMembers,
      missionPostsCount,
      collagePhotos,
    },
  };
}

/**
 * 2×2 콜라주 사진 선별 순수 헬퍼
 * 구성원별 최신 사진 1장씩 우선 배치한 뒤, 남는 칸을 추가 최신 사진으로 채웁니다.
 */
function selectWeeklyCollagePhotos(
  candidates: WeeklyCollagePhotoItem[],
  maxCount = 4
): WeeklyCollagePhotoItem[] {
  const result: WeeklyCollagePhotoItem[] = [];
  const pickedPostIds = new Set<string>();
  const pickedSenders = new Set<string>();

  for (const photo of candidates) {
    if (result.length >= maxCount) break;
    if (photo.senderKey && photo.senderKey !== 'unknown' && !pickedSenders.has(photo.senderKey)) {
      pickedSenders.add(photo.senderKey);
      pickedPostIds.add(photo.postId);
      result.push(photo);
    }
  }
  for (const photo of candidates) {
    if (result.length >= maxCount) break;
    if (!pickedPostIds.has(photo.postId)) {
      pickedPostIds.add(photo.postId);
      result.push(photo);
    }
  }
  return result;
}

function resolvePostTimestampMs(post: FeedPostItem): number | null {
  const raw = post?.createdAt || post?.rawMessage?.created_at || post?.rawMessage?.rawDate;
  if (raw) {
    const t = new Date(raw).getTime();
    if (!isNaN(t)) return t;
  }
  return null;
}


/**
 * 주차별 컬러 엽서 아카이브 & 12색 컬러 도감 집계 순수 함수
 * - 모든 [COLOR_MISSION:YYYY-Www:colorId] 게시글을 주차별(최신순)로 그룹핑
 * - 12색 수집 현황 (collectedColorIds, collectedCount / 12)
 * - 주차별 상태 판정 ('completed' | 'in_progress' | 'archived')
 * - 구성원별 최신 사진 1장 우선 2×2 콜라주 + 참여자별 한 줄 메모 목록 반환
 */
export function buildWeeklyColorArchive(
  posts: FeedPostItem[] = [],
  options: BuildWeeklyColorArchiveOptions = {}
): WeeklyColorArchiveSummary {
  const targetWeekKey = (options.currentWeekKey || getIsoWeekInfo().weekKey).toUpperCase();
  const totalMembers = Math.max(0, Number(options.totalMembers) || 0);
  const safePosts = Array.isArray(posts) ? posts : [];

  const groupedByWeek = new Map<
    string,
    Array<{ post: FeedPostItem; sortTime: number | null; orderIdx: number }>
  >();

  for (let i = 0; i < safePosts.length; i++) {
    const post = safePosts[i];
    if (!post || !post.colorMission || !post.colorMission.weekKey || !hasValidPhotoUri(post.image)) continue;
    const weekKey = String(post.colorMission.weekKey).trim().toUpperCase();
    if (!weekKey) continue;

    let bucket = groupedByWeek.get(weekKey);
    if (!bucket) {
      bucket = [];
      groupedByWeek.set(weekKey, bucket);
    }
    bucket.push({
      post,
      sortTime: resolvePostTimestampMs(post),
      orderIdx: i,
    });
  }

  // 주차 키 최신순 정렬 ('2027-W01' > '2026-W53' > '2026-W16' > '2026-W02')
  const sortedWeekKeys = Array.from(groupedByWeek.keys()).sort((a, b) =>
    b.localeCompare(a)
  );

  const collectedSet = new Set<string>();
  const collectedWeekByColorId: Record<string, string> = {};
  const collectedCountByColorId: Record<string, number> = {};
  const entries: WeeklyColorArchiveEntry[] = [];

  for (const weekKey of sortedWeekKeys) {
    const bucket = groupedByWeek.get(weekKey) || [];
    // 같은 주차 내 게시글은 최신순 정렬 (타임스탬프가 없거나 동일하면 입력 순서 유지)
    bucket.sort((a, b) => {
      if (a.sortTime !== null && b.sortTime !== null && b.sortTime !== a.sortTime) {
        return b.sortTime - a.sortTime;
      }
      if (a.sortTime !== null && b.sortTime === null) return -1;
      if (a.sortTime === null && b.sortTime !== null) return 1;
      return a.orderIdx - b.orderIdx;
    });

    let resolvedColorId = '';
    let resolvedColorSpec: WeeklyColorSpec | null = null;
    const participantSet = new Set<string>();
    const photoCandidates: WeeklyCollagePhotoItem[] = [];

    // 참여자별 한 줄 메모: 구성원당 최신 non-empty 메모 우선, 텍스트 없는 사진만 올린 경우 최신 포스트로 폴백
    const memoBySender = new Map<string, WeeklyArchiveMemoItem>();
    const memoOrderKeys: string[] = [];

    const weekColorIdsSeen = new Set<string>();

    for (const { post } of bucket) {
      const mission = post.colorMission;
      if (mission) {
        if (!resolvedColorId && mission.colorId) {
          resolvedColorId = mission.colorId;
        }
        const spec = mission.colorSpec || getColorSpecById(mission.colorId);
        if (!resolvedColorSpec && spec) {
          resolvedColorSpec = spec;
          resolvedColorId = spec.id;
        }
        if (spec) {
          collectedSet.add(spec.id);
          if (!collectedWeekByColorId[spec.id]) {
            collectedWeekByColorId[spec.id] = weekKey;
          }
          if (!weekColorIdsSeen.has(spec.id)) {
            weekColorIdsSeen.add(spec.id);
            collectedCountByColorId[spec.id] = (collectedCountByColorId[spec.id] || 0) + 1;
          }
        }
      }

      if (post.senderKey && post.senderKey !== 'unknown') {
        participantSet.add(post.senderKey);
      }

      if (post.image) {
        photoCandidates.push({
          postId: post.id,
          uri: post.image,
          senderKey: post.senderKey,
          senderName: post.senderName || post.senderObj?.name || null,
          createdAt: post.createdAt,
        });
      }

      const memoSenderGroupKey =
        post.senderKey && post.senderKey !== 'unknown'
          ? post.senderKey
          : `post:${post.id}`;
      const trimmedBody = typeof post.bodyText === 'string' ? post.bodyText.trim() : '';
      const existingMemo = memoBySender.get(memoSenderGroupKey);

      if (!existingMemo) {
        memoOrderKeys.push(memoSenderGroupKey);
        memoBySender.set(memoSenderGroupKey, {
          postId: post.id,
          senderKey: post.senderKey,
          profileId: post.profileId,
          sender: post.sender,
          senderObj: post.senderObj,
          senderName: post.senderName,
          text: trimmedBody,
          image: post.image,
          createdAt: post.createdAt,
          timestamp: post.timestamp,
        });
      } else if (!existingMemo.text && trimmedBody) {
        // 최신 포스트가 사진 전용이었다면 이전 포스트의 한 줄 메모를 보충
        memoBySender.set(memoSenderGroupKey, {
          ...existingMemo,
          text: trimmedBody,
        });
      }
    }

    const participantKeys = Array.from(participantSet);
    const participantCount = participantKeys.length;
    const effectiveTotalMembers = Math.max(totalMembers, participantCount);
    const isCurrentWeek = weekKey === targetWeekKey;
    const isAllParticipated =
      totalMembers > 0 && participantCount >= totalMembers;

    const status: WeeklyColorArchiveStatus = isAllParticipated
      ? 'completed'
      : isCurrentWeek
        ? 'in_progress'
        : 'archived';

    const collageLimit = computeWeeklyCollageLimit(
      effectiveTotalMembers,
      participantCount
    );
    const collagePhotos = selectWeeklyCollagePhotos(photoCandidates, collageLimit);
    const memos = memoOrderKeys
      .map((k) => memoBySender.get(k))
      .filter((m): m is WeeklyArchiveMemoItem => Boolean(m));

    entries.push({
      weekKey,
      weekLabel: formatWeekKeyLabel(weekKey),
      colorId: resolvedColorId,
      colorSpec: resolvedColorSpec,
      status,
      isCurrentWeek,
      isAllParticipated,
      participantKeys,
      participantCount,
      totalMembers: effectiveTotalMembers,
      missionPostsCount: bucket.length,
      collagePhotos,
      memos,
      latestCreatedAt: bucket[0]?.post?.createdAt,
    });
  }

  // 12색 팔레트 정의 순서대로 수집된 colorId 목록 생성 + 회차(시즌) 완주 집계
  const collectedColorIds = WEEKLY_COLOR_PALETTE.map((c) => c.id).filter((id) =>
    collectedSet.has(id)
  );
  const completedRounds = WEEKLY_COLOR_PALETTE.reduce(
    (minCount, c) => Math.min(minCount, collectedCountByColorId[c.id] || 0),
    Infinity
  );
  const safeCompletedRounds = Number.isFinite(completedRounds) ? completedRounds : 0;
  const currentRound = safeCompletedRounds + 1;
  const currentRoundCollectedCount = WEEKLY_COLOR_PALETTE.filter(
    (c) => (collectedCountByColorId[c.id] || 0) >= currentRound
  ).length;

  return {
    collectedColorIds,
    collectedCount: collectedColorIds.length,
    totalPaletteCount: WEEKLY_COLOR_PALETTE.length,
    collectedWeekByColorId,
    collectedCountByColorId,
    completedRounds: safeCompletedRounds,
    currentRound,
    currentRoundCollectedCount,
    entries,
  };
}

/**
 * 상단 필터 칩 ('전체' | '이번 주 컬러' | '사진만') 적용 순수 함수
 */
export function filterFeedPosts(
  posts: FeedPostItem[],
  filter: FeedFilterType,
  currentWeekKey?: string
): FeedPostItem[] {
  if (!Array.isArray(posts)) return [];
  if (filter === 'all') return posts;
  if (filter === 'photos') {
    return posts.filter((p) => Boolean(p.image));
  }
  const targetWeek = currentWeekKey || getIsoWeekInfo().weekKey;
  return posts.filter(
    (p) =>
      Boolean(
        p.colorMission &&
          p.colorMission.weekKey === targetWeek &&
          hasValidPhotoUri(p.image)
      )
  );
}

/**
 * 본인 게시글 본문 수정 직렬화 순수 함수
 * - 기존 [COLOR_MISSION:YYYY-Www:colorId] 프리픽스 100% 보존
 * - 기존 [[REACT:{...}]] 하트 리액션 메타데이터 100% 보존
 * - 본문만 새 텍스트로 교체하고 [[EDITED]] 태그를 안전하게 부여
 */
export function serializeEditedFeedPostText(
  originalRawText: string | null | undefined,
  newBodyText: string
): string {
  const { cleanText, reactions } = extractFeedReactions(originalRawText);
  const existingMission = parseColorMissionText(cleanText);
  const trimmedBody = typeof newBodyText === 'string' ? newBodyText.trim() : '';

  const nextCore = existingMission
    ? serializeColorMissionText(
        existingMission.weekKey,
        existingMission.colorId,
        trimmedBody
      )
    : trimmedBody;

  const withEdited = nextCore ? `${nextCore}\n[[EDITED]]` : '[[EDITED]]';

  const activeReactions: Record<string, string[]> = {};
  for (const key of Object.keys(reactions)) {
    if (Array.isArray(reactions[key]) && reactions[key].length > 0) {
      activeReactions[key] = reactions[key];
    }
  }

  if (Object.keys(activeReactions).length === 0) {
    return withEdited;
  }

  return `${withEdited}\n[[REACT:${JSON.stringify(activeReactions)}]]`;
}

/**
 * 주간 컬러 챌린지 배너 기본 접힘(슬림 1줄 요약) 여부 판정 순수 함수
 * - 가족 전원 참여 완료 상태이거나, 현재 사용자가 이번 주 챌린지에 이미 참여했다면 true
 * - 미참여 상태이면 전체 배너를 펼쳐 참여를 유도(false)
 */
export function shouldCollapseChallengeBannerByDefault(
  stats: WeeklyChallengeStats | null | undefined,
  myParticipantKeys: readonly (string | null | undefined)[] = []
): boolean {
  if (!stats) return false;
  if (stats.isAllParticipated) return true;

  const normalizedMyKeys = new Set(
    myParticipantKeys
      .map((k) => (typeof k === 'string' ? k.trim().toLowerCase() : ''))
      .filter((k) => k.length > 0)
  );
  if (normalizedMyKeys.size === 0) return false;

  const participantKeys = Array.isArray(stats.participantKeys)
    ? stats.participantKeys
    : [];

  return participantKeys.some((pk) => {
    const norm = typeof pk === 'string' ? pk.trim().toLowerCase() : '';
    return norm.length > 0 && normalizedMyKeys.has(norm);
  });
}
