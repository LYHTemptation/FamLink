/**
 * FamLink Weekly Family Magazine & Digest Service (TypeScript)
 *
 * 매주 가족의 Color Hunting 사진(1~10장), 스몰톡 문답, 집안일 참여 기록을
 * ISO 주차별로 자동 집계하여 「우리 가족 주간 잡지 (제1호, 제2호...)」를 생성합니다.
 * - 모든 AI 호출은 services/geminiService.ts 경유 (컴포넌트/서비스 내 직접 fetch 금지)
 * - 주차별 AsyncStorage 캐시로 신문 1면 카피 및 4컷 동화 무료 재열람 지원
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  WEEKLY_COLOR_PALETTE,
  MAX_COLOR_COLLAGE_PHOTOS,
  getColorSpecById,
  getIsoWeekInfo,
  getWeeklyColorChallenge,
  formatWeekKeyLabel,
  computeWeeklyCollageLimit,
  type WeeklyColorSpec,
  type WeeklyCollagePhotoItem,
} from '../components/feed/colorChallengeConstants';
import { buildFeedTimeline } from '../components/feed/feedTimelineHelpers';
import {
  generateGeminiText,
  generateImageWithGeminiModels,
} from './geminiService';
import { AI_SYSTEM_PROMPTS } from '../lib/aiSystemPrompts';
import { stripEmojis } from '../utils/topics';
import { withKoreanParticle } from '../utils/koreanParticles';
import type {
  ChatMessage,
  FamilyMember,
  ShoppingItem,
  SmallTalkArchiveItem,
  SmallTalkState,
} from '../types/domain';

const NEWSPAPER_CACHE_PREFIX = '@famlink_weekly_newspaper_copy_v1_';
const FOUR_CUT_COMIC_CACHE_PREFIX = '@famlink_weekly_comic_v1_';

export interface WeeklyDigestStorageLike {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
}

export interface WeeklyMvpBreakdown {
  colorPhotos: number;
  feedPosts: number;
  smallTalkAnswers: number;
  completedChores: number;
}

export interface WeeklyMvpInfo {
  memberId: string;
  name: string;
  avatar: string;
  score: number;
  summaryText: string;
  breakdown: WeeklyMvpBreakdown;
}

export interface WeeklyBestSmallTalkAnswer {
  name: string;
  avatar: string;
  text: string;
}

export interface WeeklyBestSmallTalk {
  topic: string;
  dateLabel: string;
  answeredCount: number;
  answers: WeeklyBestSmallTalkAnswer[];
}

export interface WeeklyMagazineIssue {
  issueNumber: number;
  issueLabel: string; // e.g. '제1호'
  weekKey: string; // e.g. '2026-W52'
  weekLabel: string; // e.g. '2026년 52주차'
  isCurrentWeek: boolean;
  colorSpec: WeeklyColorSpec;
  photos: WeeklyCollagePhotoItem[];
  photoCount: number;
  colorPhotoCount: number;
  feedPostCount: number;
  smallTalkAnsweredCount: number;
  completedChoresCount: number;
  participantCount: number;
  totalMembers: number;
  mvp: WeeklyMvpInfo | null;
  bestSmallTalk: WeeklyBestSmallTalk | null;
  memos: Array<{ authorName: string; text: string }>;
}

export interface WeeklyMagazineDigest {
  issues: WeeklyMagazineIssue[]; // 최신순 (index 0 = 최신호)
  totalIssues: number;
  collectedColors: WeeklyColorSpec[];
  latestIssue: WeeklyMagazineIssue | null;
  yearLabel: string;
  currentWeekKey: string;
}

export interface WeeklyNewspaperCopy {
  weekKey: string;
  headline: string;
  editorialLines: [string, string, string];
  quoteOfTheWeek: string;
  generatedAt: string;
  isFallback: boolean;
}

export interface WeeklyFourCutComic {
  weekKey: string;
  storyTitle: string;
  imageDataUrl: string;
  panelCaptions: [string, string, string, string];
  createdAt: string;
  isFallback: boolean;
  unlockMethod: 'points' | 'ad' | 'cached';
}

export interface BuildWeeklyMagazineInput {
  messages?: ChatMessage[];
  smallTalkState?: SmallTalkState | null;
  smallTalkArchiveList?: SmallTalkArchiveItem[];
  chores?: ShoppingItem[];
  familyMembers?: FamilyMember[];
  now?: Date;
  includeCurrentWeekIfEmpty?: boolean;
}

export interface WeeklyDigestAiDeps {
  storage?: WeeklyDigestStorageLike;
  generateText?: typeof generateGeminiText;
  generateImage?: typeof generateImageWithGeminiModels;
}

function getStorage(deps?: WeeklyDigestAiDeps): WeeklyDigestStorageLike {
  return deps?.storage || AsyncStorage;
}

function normalizeFamilyScope(familyKey?: string | null): string {
  const safe = String(familyKey || 'default').trim();
  return safe || 'default';
}

export function buildNewspaperCacheKey(familyKey: string | undefined, weekKey: string): string {
  return `${NEWSPAPER_CACHE_PREFIX}${normalizeFamilyScope(familyKey)}_${weekKey.toUpperCase()}`;
}

export function buildFourCutComicCacheKey(familyKey: string | undefined, weekKey: string): string {
  return `${FOUR_CUT_COMIC_CACHE_PREFIX}${normalizeFamilyScope(familyKey)}_${weekKey.toUpperCase()}`;
}

/**
 * ISO 주차 키('2026-W16')로부터 해당 주의 결정론적 12색 테마를 계산합니다.
 */
export function getWeeklyColorSpecForWeekKey(weekKey: string): WeeklyColorSpec {
  const match = String(weekKey || '').trim().match(/^(\d{4})-W(\d{2})$/i);
  if (!match) {
    return getWeeklyColorChallenge().color;
  }
  const isoYear = Number(match[1]);
  const isoWeek = Number(match[2]);
  // ISO 8601: Jan 4 is always in week 1
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1MondayMs = jan4.getTime() - (jan4Day - 1) * 86_400_000;
  const targetThursday = new Date(week1MondayMs + (isoWeek - 1) * 7 * 86_400_000 + 3 * 86_400_000);
  return getWeeklyColorChallenge(targetThursday).color;
}

interface MemberResolver {
  resolve: (key?: string | null, fallbackName?: string | null, fallbackAvatar?: string | null) => {
    id: string;
    name: string;
    avatar: string;
  };
}

function createMemberResolver(familyMembers: FamilyMember[] = []): MemberResolver {
  const byKey = new Map<string, FamilyMember>();
  for (const m of familyMembers) {
    if (!m) continue;
    if (m.id) byKey.set(String(m.id).toLowerCase(), m);
    if (m.name) byKey.set(String(m.name).trim().toLowerCase(), m);
    if (m.role) byKey.set(String(m.role).trim().toLowerCase(), m);
  }

  return {
    resolve(key, fallbackName, fallbackAvatar) {
      const normalized = String(key || '').trim().toLowerCase();
      const matched =
        (normalized ? byKey.get(normalized) : undefined) ||
        (fallbackName ? byKey.get(String(fallbackName).trim().toLowerCase()) : undefined);

      if (matched) {
        return {
          id: matched.id || matched.name || normalized || 'member',
          name: matched.name || fallbackName || '가족',
          avatar: matched.avatar || fallbackAvatar || '😊',
        };
      }
      const cleanName = String(fallbackName || key || '가족').trim() || '가족';
      return {
        id: normalized || cleanName.toLowerCase(),
        name: cleanName,
        avatar: fallbackAvatar || '😊',
      };
    },
  };
}

function pickAdaptivePhotos(
  colorPhotos: WeeklyCollagePhotoItem[],
  generalPhotos: WeeklyCollagePhotoItem[],
  maxCount: number
): WeeklyCollagePhotoItem[] {
  const limit = Math.max(1, Math.min(MAX_COLOR_COLLAGE_PHOTOS, maxCount));
  const combined = [...colorPhotos, ...generalPhotos];
  const result: WeeklyCollagePhotoItem[] = [];
  const pickedIds = new Set<string>();
  const pickedSenders = new Set<string>();

  // 1순위: 구성원별 최신 사진 1장씩 우선 배치 (컬러 챌린지 사진 우선)
  for (const photo of combined) {
    if (result.length >= limit) break;
    if (!photo.uri || pickedIds.has(photo.postId)) continue;
    if (photo.senderKey && photo.senderKey !== 'unknown' && !pickedSenders.has(photo.senderKey)) {
      pickedSenders.add(photo.senderKey);
      pickedIds.add(photo.postId);
      result.push(photo);
    }
  }
  // 2순위: 남는 칸을 추가 사진으로 채움
  for (const photo of combined) {
    if (result.length >= limit) break;
    if (!photo.uri || pickedIds.has(photo.postId)) continue;
    pickedIds.add(photo.postId);
    result.push(photo);
  }
  return result;
}

interface MutableWeekBucket {
  weekKey: string;
  colorSpec: WeeklyColorSpec | null;
  colorPhotos: WeeklyCollagePhotoItem[];
  generalPhotos: WeeklyCollagePhotoItem[];
  feedPostCount: number;
  smallTalkItems: SmallTalkArchiveItem[];
  completedChoresCount: number;
  participants: Set<string>;
  memos: Array<{ authorName: string; text: string }>;
  memberScores: Map<
    string,
    {
      memberId: string;
      name: string;
      avatar: string;
      score: number;
      breakdown: WeeklyMvpBreakdown;
    }
  >;
}

function getOrCreateWeekBucket(
  map: Map<string, MutableWeekBucket>,
  weekKey: string
): MutableWeekBucket {
  const normalized = weekKey.toUpperCase();
  let bucket = map.get(normalized);
  if (!bucket) {
    bucket = {
      weekKey: normalized,
      colorSpec: null,
      colorPhotos: [],
      generalPhotos: [],
      feedPostCount: 0,
      smallTalkItems: [],
      completedChoresCount: 0,
      participants: new Set<string>(),
      memos: [],
      memberScores: new Map(),
    };
    map.set(normalized, bucket);
  }
  return bucket;
}

function addMemberActivity(
  bucket: MutableWeekBucket,
  member: { id: string; name: string; avatar: string },
  kind: keyof WeeklyMvpBreakdown,
  pointsDelta: number
): void {
  if (!member.id || member.id === 'unknown') return;
  bucket.participants.add(member.id);
  let rec = bucket.memberScores.get(member.id);
  if (!rec) {
    rec = {
      memberId: member.id,
      name: member.name,
      avatar: member.avatar,
      score: 0,
      breakdown: {
        colorPhotos: 0,
        feedPosts: 0,
        smallTalkAnswers: 0,
        completedChores: 0,
      },
    };
    bucket.memberScores.set(member.id, rec);
  }
  rec.score += pointsDelta;
  rec.breakdown[kind] += 1;
}

function formatMvpSummary(b: WeeklyMvpBreakdown): string {
  const parts: string[] = [];
  if (b.colorPhotos > 0) parts.push(`컬러 사진 ${b.colorPhotos}장`);
  if (b.smallTalkAnswers > 0) parts.push(`스몰톡 ${b.smallTalkAnswers}회`);
  if (b.completedChores > 0) parts.push(`집안일 ${b.completedChores}건`);
  if (b.feedPosts > 0 && parts.length < 3) parts.push(`일상 기록 ${b.feedPosts}건`);
  return parts.length > 0 ? parts.join(' · ') : '활발한 가족 소통';
}

function parseCalendarDateSafe(rawDate: string | Date | undefined | null, fallback: Date): Date {
  if (rawDate instanceof Date) {
    return isNaN(rawDate.getTime()) ? fallback : rawDate;
  }
  if (typeof rawDate === 'string') {
    const trimmed = rawDate.trim();
    const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (ymdMatch) {
      return new Date(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]), 12, 0, 0);
    }
    const parsed = new Date(trimmed);
    return isNaN(parsed.getTime()) ? fallback : parsed;
  }
  return fallback;
}

/**
 * 가족 메시지(Color Hunting 사진 1~10장), 스몰톡 문답, 집안일 완료 기록을
 * ISO 주차별로 집계하여 주간 잡지 호수 목록(최신순, 호수 번호 제1호..제N호),
 * 이주의 MVP, 베스트 문답을 반환하는 순수 헬퍼입니다.
 */
export function buildWeeklyMagazineDigest(
  input: BuildWeeklyMagazineInput = {}
): WeeklyMagazineDigest {
  const {
    messages = [],
    smallTalkState = null,
    smallTalkArchiveList = [],
    chores = [],
    familyMembers = [],
    now = new Date(),
    includeCurrentWeekIfEmpty = false,
  } = input;

  const currentWeekInfo = getIsoWeekInfo(now);
  const currentWeekKey = currentWeekInfo.weekKey.toUpperCase();
  const resolver = createMemberResolver(familyMembers);
  const totalMembers = Math.max(familyMembers.length, 1);
  const weekBuckets = new Map<string, MutableWeekBucket>();

  // 1. 가족 피드 & Color Hunting 사진 집계
  const { posts } = buildFeedTimeline(messages, {
    currentWeekKey,
    totalMembers,
  });

  for (const post of posts) {
    const weekKey = (
      post.colorMission?.weekKey ||
      getIsoWeekInfo(post.createdAt || post.rawMessage?.created_at || post.rawMessage?.rawDate || now).weekKey
    ).toUpperCase();

    const bucket = getOrCreateWeekBucket(weekBuckets, weekKey);
    bucket.feedPostCount += 1;

    const author = resolver.resolve(
      post.profileId || post.senderKey,
      post.senderName || post.senderObj?.name || post.sender,
      post.senderObj?.avatar
    );

    if (post.colorMission) {
      const spec = post.colorMission.colorSpec || getColorSpecById(post.colorMission.colorId);
      if (spec && !bucket.colorSpec) {
        bucket.colorSpec = spec;
      }
    }

    if (post.image) {
      const photoItem: WeeklyCollagePhotoItem = {
        postId: post.id,
        uri: post.image,
        senderKey: author.id,
        senderName: author.name,
        createdAt: post.createdAt,
      };
      if (post.colorMission) {
        bucket.colorPhotos.push(photoItem);
        addMemberActivity(bucket, author, 'colorPhotos', 3);
      } else {
        bucket.generalPhotos.push(photoItem);
        addMemberActivity(bucket, author, 'feedPosts', 2);
      }
    } else {
      addMemberActivity(bucket, author, 'feedPosts', 2);
    }

    const cleanBody = (post.bodyText || '').trim();
    if (cleanBody && bucket.memos.length < 6) {
      bucket.memos.push({ authorName: author.name, text: cleanBody });
    }
  }

  // 2. 스몰톡 아카이브(답변 완료 항목만) 집계
  const coveredTopicsInCurrentWeek = new Set<string>();
  for (const item of smallTalkArchiveList || []) {
    if (!item || !Array.isArray(item.answers) || item.answers.length === 0) continue;
    const itemDate =
      item.itemDate instanceof Date && !isNaN(item.itemDate.getTime())
        ? item.itemDate
        : item.answers[0]?.created_at
          ? new Date(item.answers[0].created_at)
          : now;
    const weekKey = getIsoWeekInfo(itemDate).weekKey.toUpperCase();
    const bucket = getOrCreateWeekBucket(weekBuckets, weekKey);
    bucket.smallTalkItems.push(item);

    if (weekKey === currentWeekKey) {
      coveredTopicsInCurrentWeek.add(stripEmojis(item.topic || ''));
    }

    for (const ans of item.answers) {
      const member = resolver.resolve(ans.profileId, ans.name, ans.avatar);
      addMemberActivity(bucket, member, 'smallTalkAnswers', 2);
    }
  }

  // smallTalkArchiveList에 아직 반영되지 않은 오늘 smallTalkState 답변 보완
  if (smallTalkState && smallTalkState.responses && Object.keys(smallTalkState.responses).length > 0) {
    const rawTopic =
      typeof smallTalkState.topic === 'string'
        ? smallTalkState.topic
        : smallTalkState.topic?.text || smallTalkState.topic?.title || smallTalkState.topic?.topic || '';
    const cleanTopic = stripEmojis(rawTopic || '오늘의 스몰톡 질문');

    if (!coveredTopicsInCurrentWeek.has(cleanTopic)) {
      const answers = Object.entries(smallTalkState.responses)
        .filter(([, text]) => typeof text === 'string' && text.trim().length > 0)
        .map(([key, text]) => {
          const member = resolver.resolve(key);
          return {
            id: `today-${key}`,
            profileId: member.id,
            name: member.name,
            avatar: member.avatar,
            text: text.trim(),
            created_at: now.toISOString(),
          };
        });

      if (answers.length > 0) {
        const bucket = getOrCreateWeekBucket(weekBuckets, currentWeekKey);
        bucket.smallTalkItems.push({
          id: `smalltalk-state-${currentWeekKey}`,
          topic: cleanTopic,
          index: 1,
          isToday: true,
          answers,
          answeredCount: answers.length,
          totalFamily: totalMembers,
          isAnswered: true,
          isComplete: answers.length >= totalMembers,
          isInBook: true,
          dateLabel: '오늘의 질문',
          yearMonth: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
          yearMonthLabel: `${now.getFullYear()}년 ${now.getMonth() + 1}월`,
          itemDate: now,
        });
        for (const ans of answers) {
          addMemberActivity(
            bucket,
            { id: ans.profileId, name: ans.name, avatar: ans.avatar },
            'smallTalkAnswers',
            2
          );
        }
      }
    }
  }

  // 3. 집안일/장보기 완료 기록 집계
  for (const chore of chores || []) {
    if (!chore || !(chore.is_completed || chore.completed)) continue;
    const rawDate = chore.completed_at || chore.completed_date || chore.created_at;
    const choreDate = parseCalendarDateSafe(rawDate, now);
    const weekKey = getIsoWeekInfo(choreDate).weekKey.toUpperCase();
    const bucket = getOrCreateWeekBucket(weekBuckets, weekKey);
    bucket.completedChoresCount += 1;

    const actorKey = chore.completed_by || chore.assignee || chore.assigned_to;
    if (actorKey) {
      const member = resolver.resolve(actorKey, actorKey, chore.avatar);
      addMemberActivity(bucket, member, 'completedChores', 2);
    }
  }

  // 빈 가족 상태에서 현재 주 스타터 호수 옵션 처리
  if (weekBuckets.size === 0 && includeCurrentWeekIfEmpty) {
    getOrCreateWeekBucket(weekBuckets, currentWeekKey);
  }

  // 4. 시간순(오래된 주 -> 최신 주) 정렬 후 호수 번호(제1호, 제2호...) 부여
  const chronologicalWeekKeys = Array.from(weekBuckets.keys()).sort((a, b) =>
    a.localeCompare(b)
  );

  const collectedColorMap = new Map<string, WeeklyColorSpec>();
  const chronologicalIssues: WeeklyMagazineIssue[] = chronologicalWeekKeys.map((weekKey, idx) => {
    const bucket = weekBuckets.get(weekKey)!;
    const issueNumber = idx + 1;
    const resolvedColor = bucket.colorSpec || getWeeklyColorSpecForWeekKey(weekKey);
    if (!collectedColorMap.has(resolvedColor.id)) {
      collectedColorMap.set(resolvedColor.id, resolvedColor);
    }

    const participantCount = bucket.participants.size;
    const effectiveTotal = Math.max(totalMembers, participantCount);
    const collageLimit = computeWeeklyCollageLimit(effectiveTotal, participantCount);
    const photos = pickAdaptivePhotos(bucket.colorPhotos, bucket.generalPhotos, collageLimit);

    // 이주의 MVP 산출
    let mvp: WeeklyMvpInfo | null = null;
    const scoredMembers = Array.from(bucket.memberScores.values()).filter((m) => m.score > 0);
    if (scoredMembers.length > 0) {
      scoredMembers.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.breakdown.colorPhotos !== a.breakdown.colorPhotos) {
          return b.breakdown.colorPhotos - a.breakdown.colorPhotos;
        }
        if (b.breakdown.smallTalkAnswers !== a.breakdown.smallTalkAnswers) {
          return b.breakdown.smallTalkAnswers - a.breakdown.smallTalkAnswers;
        }
        return a.name.localeCompare(b.name, 'ko');
      });
      const top = scoredMembers[0];
      mvp = {
        memberId: top.memberId,
        name: top.name,
        avatar: top.avatar,
        score: top.score,
        summaryText: formatMvpSummary(top.breakdown),
        breakdown: top.breakdown,
      };
    }

    // 베스트 스몰톡 문답 산출
    let bestSmallTalk: WeeklyBestSmallTalk | null = null;
    if (bucket.smallTalkItems.length > 0) {
      const sortedTalks = [...bucket.smallTalkItems].sort((a, b) => {
        if (b.answers.length !== a.answers.length) {
          return b.answers.length - a.answers.length;
        }
        const lenA = a.answers.reduce((acc, item) => acc + (item.text?.length || 0), 0);
        const lenB = b.answers.reduce((acc, item) => acc + (item.text?.length || 0), 0);
        if (lenB !== lenA) return lenB - lenA;
        return (b.itemDate?.getTime() || 0) - (a.itemDate?.getTime() || 0);
      });
      const best = sortedTalks[0];
      bestSmallTalk = {
        topic: stripEmojis(best.topic || ''),
        dateLabel: best.dateLabel || formatWeekKeyLabel(weekKey),
        answeredCount: best.answers.length,
        answers: best.answers.slice(0, 4).map((ans) => ({
          name: ans.name || '가족',
          avatar: ans.avatar || '😊',
          text: ans.text || '',
        })),
      };
    }

    return {
      issueNumber,
      issueLabel: `제${issueNumber}호`,
      weekKey,
      weekLabel: formatWeekKeyLabel(weekKey),
      isCurrentWeek: weekKey === currentWeekKey,
      colorSpec: resolvedColor,
      photos,
      photoCount: photos.length,
      colorPhotoCount: bucket.colorPhotos.length,
      feedPostCount: bucket.feedPostCount,
      smallTalkAnsweredCount: bucket.smallTalkItems.length,
      completedChoresCount: bucket.completedChoresCount,
      participantCount,
      totalMembers: effectiveTotal,
      mvp,
      bestSmallTalk,
      memos: bucket.memos,
    };
  });

  // 최신순으로 뒤집기 (index 0 = 최신호)
  const issues = chronologicalIssues.reverse();
  const collectedColors = WEEKLY_COLOR_PALETTE.filter((c) => collectedColorMap.has(c.id));

  return {
    issues,
    totalIssues: issues.length,
    collectedColors,
    latestIssue: issues[0] || null,
    yearLabel: String(currentWeekInfo.isoYear),
    currentWeekKey,
  };
}

/**
 * API 실패 / 오프라인 시 사용할 따뜻한 한국어 주간 신문 1면 폴백 카피 생성
 */
export function buildFallbackNewspaperCopy(issue: WeeklyMagazineIssue): WeeklyNewspaperCopy {
  const colorName = issue.colorSpec?.name || '따뜻한';
  const mvpName = issue.mvp?.name || '우리 가족';
  const mvpSubject = withKoreanParticle(mvpName, '이/가');
  const photoPhrase =
    issue.photoCount > 0
      ? `${colorName} 빛깔 사진 ${issue.photoCount}장에 담긴 웃음이 한 주를 환하게 밝혔습니다.`
      : `이번 주 ${colorName} 테마와 함께 가족의 소소한 안부가 차곡차곡 모였습니다.`;
  const talkPhrase = issue.bestSmallTalk
    ? `특히 "${issue.bestSmallTalk.topic}" 질문에 ${issue.bestSmallTalk.answeredCount}명의 진심이 모여 마음을 데웠습니다.`
    : `서로를 향한 다정한 한마디가 집 안 곳곳에 온기를 채웠습니다.`;
  const mvpPhrase = issue.mvp
    ? `${mvpSubject} ${issue.mvp.summaryText} 활약으로 이주의 가족 MVP에 올랐습니다.`
    : `온 가족이 함께 만든 평범한 하루가 가장 빛나는 1면 기사가 되었습니다.`;

  const quoteOfTheWeek = issue.bestSmallTalk?.answers?.[0]?.text
    ? `“${issue.bestSmallTalk.answers[0].text}” — ${issue.bestSmallTalk.answers[0].name}`
    : `“함께 바라본 ${colorName} 빛깔처럼, 다음 주도 다정하게 채워가요.”`;

  return {
    weekKey: issue.weekKey,
    headline: `${colorName} 빛깔로 물든 우리 집, ${issue.issueLabel} 따뜻한 한 주 특집`,
    editorialLines: [photoPhrase, talkPhrase, mvpPhrase],
    quoteOfTheWeek,
    generatedAt: new Date().toISOString(),
    isFallback: true,
  };
}

function parseNewspaperJsonResponse(raw: string): {
  headline: string;
  editorialLines: [string, string, string];
  quoteOfTheWeek: string;
} | null {
  if (!raw || typeof raw !== 'string') return null;
  const stripped = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const jsonStart = stripped.indexOf('{');
  const jsonEnd = stripped.lastIndexOf('}');
  if (jsonStart === -1 || jsonEnd <= jsonStart) return null;

  try {
    const parsed = JSON.parse(stripped.slice(jsonStart, jsonEnd + 1));
    const headline = typeof parsed?.headline === 'string' ? stripEmojis(parsed.headline).trim() : '';
    const rawLines = Array.isArray(parsed?.editorialLines)
      ? parsed.editorialLines
          .map((l: any) => stripEmojis(String(l || '')).trim())
          .filter(Boolean)
      : [];
    const quoteOfTheWeek =
      typeof parsed?.quoteOfTheWeek === 'string'
        ? stripEmojis(parsed.quoteOfTheWeek).trim()
        : '';

    if (!headline || rawLines.length < 2) return null;
    const line1 = rawLines[0];
    const line2 = rawLines[1];
    const line3 = rawLines[2] || '다음 주에도 우리 가족만의 따뜻한 기록이 이어집니다.';

    return {
      headline: headline.slice(0, 48),
      editorialLines: [line1, line2, line3],
      quoteOfTheWeek: quoteOfTheWeek || '“함께 웃고 나눈 오늘이 가장 큰 선물이에요.”',
    };
  } catch (_) {
    return null;
  }
}

export async function getCachedWeeklyNewspaperCopy(
  familyKey: string | undefined,
  weekKey: string,
  deps?: WeeklyDigestAiDeps
): Promise<WeeklyNewspaperCopy | null> {
  try {
    const raw = await getStorage(deps).getItem(buildNewspaperCacheKey(familyKey, weekKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.headline === 'string' &&
      Array.isArray(parsed.editorialLines) &&
      parsed.editorialLines.length === 3
    ) {
      return parsed as WeeklyNewspaperCopy;
    }
  } catch (_) {}
  return null;
}

/**
 * ① 주간 가족 신문 1면 헤드라인, 3줄 편집장 총평, 이주의 한 마디 생성
 * - services/geminiService.ts 경유
 * - 주차별 AsyncStorage 캐시 지원 (forceRegenerate로 재생성 가능)
 * - API 실패 시 따뜻한 한국어 폴백 반환
 */
export async function generateWeeklyNewspaperCopy(
  issue: WeeklyMagazineIssue,
  options: {
    familyKey?: string;
    forceRegenerate?: boolean;
  } = {},
  deps?: WeeklyDigestAiDeps
): Promise<WeeklyNewspaperCopy> {
  const { familyKey, forceRegenerate = false } = options;
  const cacheKey = buildNewspaperCacheKey(familyKey, issue.weekKey);
  const storage = getStorage(deps);

  if (!forceRegenerate) {
    const cached = await getCachedWeeklyNewspaperCopy(familyKey, issue.weekKey, deps);
    if (cached) return cached;
  }

  const memosSnippet =
    issue.memos.length > 0
      ? issue.memos.slice(0, 4).map((m) => `- ${m.authorName}: ${m.text}`).join('\n')
      : '- 사진과 미소로 채운 소소한 일상';
  const talkSnippet = issue.bestSmallTalk
    ? `질문: ${issue.bestSmallTalk.topic}\n${issue.bestSmallTalk.answers
        .slice(0, 3)
        .map((a) => `- ${a.name}: ${a.text}`)
        .join('\n')}`
    : '아직 등록된 스몰톡 문답 없음';

  const userPrompt = `[우리 가족 주간 신문 1면 편집 요청]
호수: ${issue.issueLabel} (${issue.weekLabel})
이번 주 컬러 테마: ${issue.colorSpec.name} (${issue.colorSpec.shortTag})
사진 수: ${issue.photoCount}장 (컬러 챌린지 ${issue.colorPhotoCount}장)
이주의 MVP: ${issue.mvp ? `${issue.mvp.name} (${issue.mvp.summaryText})` : '온 가족 함께'}
가족 한 줄 메모:
${memosSnippet}
베스트 스몰톡 문답:
${talkSnippet}

위 가족의 실제 한 주 기록을 바탕으로, 다정하고 재치 있는 '우리 가족 주간 신문 1면' 문구를 아래 JSON 형식으로만 출력해 주세요. 이모지는 절대 넣지 마세요.
{
  "headline": "신문 1면 헤드라인 (공백 포함 18~34자)",
  "editorialLines": [
    "편집장 총평 1번째 줄 (30~55자)",
    "편집장 총평 2번째 줄 (30~55자)",
    "편집장 총평 3번째 줄 (30~55자)"
  ],
  "quoteOfTheWeek": "이주의 한 마디 (따옴표 포함 한 문장)"
}`;

  const textGenerator = deps?.generateText || generateGeminiText;
  let result: WeeklyNewspaperCopy | null = null;

  try {
    const raw = await textGenerator(userPrompt, {
      systemInstruction: AI_SYSTEM_PROMPTS.FAMILY_STORY_AUTHOR,
      generationConfig: { temperature: 0.8, maxOutputTokens: 360 },
    });
    const parsed = raw ? parseNewspaperJsonResponse(raw) : null;
    if (parsed) {
      result = {
        weekKey: issue.weekKey,
        headline: parsed.headline,
        editorialLines: parsed.editorialLines,
        quoteOfTheWeek: parsed.quoteOfTheWeek,
        generatedAt: new Date().toISOString(),
        isFallback: false,
      };
    }
  } catch (err) {
    console.warn('[weeklyDigestService] generateWeeklyNewspaperCopy failed:', err);
  }

  if (!result) {
    result = buildFallbackNewspaperCopy(issue);
  }

  try {
    await storage.setItem(cacheKey, JSON.stringify(result));
  } catch (_) {}

  return result;
}

/**
 * 4컷 동화 컷별 캡션 생성 헬퍼
 */
export function buildFourCutPanelCaptions(
  issue: WeeklyMagazineIssue,
  petName?: string | null
): [string, string, string, string] {
  const colorName = issue.colorSpec?.name || '따뜻한';
  const mvpName = issue.mvp?.name || '우리 가족';
  const petLabel = petName ? `${withKoreanParticle(petName, '과/와')} 함께 ` : '';
  const memoSample = issue.memos[0]?.text
    ? `“${issue.memos[0].text.slice(0, 26)}”`
    : `${colorName} 빛깔 장면을 찾아 나섰어요.`;
  const talkSample = issue.bestSmallTalk?.topic
    ? `“${issue.bestSmallTalk.topic.slice(0, 26)}”`
    : '서로의 하루를 다정하게 물었어요.';
  const answerSample = issue.bestSmallTalk?.answers?.[0]
    ? `${issue.bestSmallTalk.answers[0].name}: “${issue.bestSmallTalk.answers[0].text.slice(0, 24)}”`
    : `${withKoreanParticle(mvpName, '이/가')} 환하게 웃으며 화답했어요.`;

  return [
    `1컷 · ${colorName} 보물찾기 시작! ${petLabel}${memoSample}`,
    `2컷 · 식탁에 모여 앉아 나눈 이야기: ${talkSample}`,
    `3컷 · 마음이 따뜻해진 순간, ${answerSample}`,
    `4컷 · ${issue.issueLabel} 완성! 다음 주 색깔을 기다려요.`,
  ];
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Gemini 이미지 생성 오프라인/미설정 시에도 감상·저장이 가능한 따뜻한 그림책풍 4컷 동화 SVG 폴백
 */
export function buildFallbackFourCutSvgDataUrl(
  issue: WeeklyMagazineIssue,
  captions: [string, string, string, string]
): string {
  const accent = issue.colorSpec?.hex || '#FF6B47';
  const softBg = issue.colorSpec?.softBg || '#FFF5F2';
  const border = issue.colorSpec?.borderHex || '#FED7AA';
  const title = escapeXml(`${issue.issueLabel} · ${issue.colorSpec.name} 빛깔 우리 가족 4컷 동화`);
  const sub = escapeXml(`${issue.weekLabel} · Warm Cozy Storybook`);

  const panelPositions = [
    { x: 40, y: 120, badge: '01', scene: 'SUN' },
    { x: 420, y: 120, badge: '02', scene: 'TABLE' },
    { x: 40, y: 450, badge: '03', scene: 'HEART' },
    { x: 420, y: 450, badge: '04', scene: 'BOOK' },
  ];

  const panelsSvg = panelPositions
    .map((pos, idx) => {
      const cap = escapeXml((captions[idx] || '').slice(0, 34));
      return `
  <g transform="translate(${pos.x}, ${pos.y})">
    <rect width="340" height="300" rx="20" fill="#FFFFFF" stroke="${border}" stroke-width="3" />
    <rect x="16" y="16" width="308" height="196" rx="14" fill="${softBg}" />
    <circle cx="170" cy="112" r="52" fill="${accent}" opacity="0.22" />
    <circle cx="170" cy="112" r="32" fill="${accent}" opacity="0.72" />
    <rect x="24" y="24" width="44" height="24" rx="12" fill="${accent}" />
    <text x="46" y="40" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF" font-family="sans-serif">${pos.badge}</text>
    <text x="170" y="252" text-anchor="middle" font-size="13" font-weight="700" fill="#1C1917" font-family="sans-serif">${cap}</text>
  </g>`;
    })
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <rect width="800" height="800" fill="#FAF8F3" />
  <rect x="18" y="18" width="764" height="764" rx="28" fill="#FFFDF9" stroke="#E8E0D0" stroke-width="3" />
  <text x="400" y="64" text-anchor="middle" font-size="24" font-weight="800" fill="#1C1917" font-family="sans-serif">${title}</text>
  <text x="400" y="92" text-anchor="middle" font-size="13" font-weight="600" fill="#57534E" font-family="sans-serif">${sub}</text>
  ${panelsSvg}
  <text x="400" y="772" text-anchor="middle" font-size="12" font-weight="700" fill="#78716C" font-family="sans-serif">FamLink 우리 가족 주간 잡지</text>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function getCachedWeeklyFourCutComic(
  familyKey: string | undefined,
  weekKey: string,
  deps?: WeeklyDigestAiDeps
): Promise<WeeklyFourCutComic | null> {
  try {
    const raw = await getStorage(deps).getItem(buildFourCutComicCacheKey(familyKey, weekKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.imageDataUrl === 'string' &&
      parsed.imageDataUrl.length > 0 &&
      Array.isArray(parsed.panelCaptions)
    ) {
      return {
        ...parsed,
        unlockMethod: 'cached',
      } as WeeklyFourCutComic;
    }
  } catch (_) {}
  return null;
}

/**
 * ② 해당 주차 컬러 테마·사진·스몰톡을 반영한 따뜻한 그림책 스타일 '4컷 동화 일러스트' 생성
 * - services/geminiService.ts 경유
 * - 주차별 AsyncStorage 캐시 저장 (재열람 시 포인트/광고 없이 무료 반환)
 */
export async function generateWeeklyFourCutComic(
  issue: WeeklyMagazineIssue,
  options: {
    familyKey?: string;
    petName?: string | null;
    unlockMethod?: 'points' | 'ad';
    forceRegenerate?: boolean;
  } = {},
  deps?: WeeklyDigestAiDeps
): Promise<WeeklyFourCutComic> {
  const {
    familyKey,
    petName,
    unlockMethod = 'points',
    forceRegenerate = false,
  } = options;
  const cacheKey = buildFourCutComicCacheKey(familyKey, issue.weekKey);
  const storage = getStorage(deps);

  if (!forceRegenerate) {
    const cached = await getCachedWeeklyFourCutComic(familyKey, issue.weekKey, deps);
    if (cached) return cached;
  }

  const panelCaptions = buildFourCutPanelCaptions(issue, petName);
  const storyTitle = `${issue.issueLabel} · ${issue.colorSpec.name} 빛깔 우리 가족 이야기`;

  const memosContext =
    issue.memos.length > 0
      ? issue.memos.slice(0, 3).map((m) => `${m.authorName}: ${m.text}`).join(' / ')
      : `Finding cozy ${issue.colorSpec.name} moments together`;
  const talkContext = issue.bestSmallTalk
    ? `Question: ${issue.bestSmallTalk.topic}. Answers: ${issue.bestSmallTalk.answers
        .slice(0, 2)
        .map((a) => `${a.name} said "${a.text}"`)
        .join(', ')}`
    : 'Sharing warm family dinner conversation';

  const comicPrompt = `Create a heartwarming Korean picture-book style 4-panel (2x2 grid) comic illustration on warm cream paper (#FAF8F3).
Theme Color Palette: Accentuated with ${issue.colorSpec.name} (${issue.colorSpec.hex}) and soft warm watercolor washes, gentle colored-pencil outlines, cozy living room and neighborhood atmosphere.
Story Context:
- Panel 1 (top-left): A joyful Korean family discovering ${issue.colorSpec.name} colored objects together (${memosContext}).
- Panel 2 (top-right): Family gathered around a warm wooden table talking happily (${talkContext}).
- Panel 3 (bottom-left): ${issue.mvp ? issue.mvp.name : 'Family member'} smiling brightly with a glowing warm heart moment${petName ? ` alongside a cute tiny mascot companion named ${petName}` : ''}.
- Panel 4 (bottom-right): Whole family holding up their weekly memory album together under cozy golden lighting.
Strict Rules:
- Clearly separated 2x2 rounded comic panels with thin warm stone borders.
- Pure visual storybook illustration with ZERO text, ZERO speech bubbles, ZERO letters or watermarks inside the image.
- Heartwarming, wholesome, Ghibli/Korean picture-book cozy aesthetic.`;

  const imageGenerator = deps?.generateImage || generateImageWithGeminiModels;
  let imageDataUrl: string | null = null;
  let isFallback = false;

  try {
    imageDataUrl = await imageGenerator([{ text: comicPrompt }]);
  } catch (err) {
    console.warn('[weeklyDigestService] generateWeeklyFourCutComic failed:', err);
  }

  if (!imageDataUrl) {
    imageDataUrl = buildFallbackFourCutSvgDataUrl(issue, panelCaptions);
    isFallback = true;
  }

  const comic: WeeklyFourCutComic = {
    weekKey: issue.weekKey,
    storyTitle,
    imageDataUrl,
    panelCaptions,
    createdAt: new Date().toISOString(),
    isFallback,
    unlockMethod,
  };

  try {
    await storage.setItem(cacheKey, JSON.stringify(comic));
  } catch (_) {}

  return comic;
}

/**
 * 여러 주차 호수의 캐시된 신문 카피 및 4컷 동화 일괄 로드 (목차 그리드 배지 & 즉시 표시용)
 */
export async function getCachedWeeklyAssetsMap(
  familyKey: string | undefined,
  weekKeys: string[],
  deps?: WeeklyDigestAiDeps
): Promise<{
  copiesByWeek: Record<string, WeeklyNewspaperCopy>;
  comicsByWeek: Record<string, WeeklyFourCutComic>;
}> {
  const copiesByWeek: Record<string, WeeklyNewspaperCopy> = {};
  const comicsByWeek: Record<string, WeeklyFourCutComic> = {};

  await Promise.all(
    weekKeys.map(async (weekKey) => {
      const [copy, comic] = await Promise.all([
        getCachedWeeklyNewspaperCopy(familyKey, weekKey, deps),
        getCachedWeeklyFourCutComic(familyKey, weekKey, deps),
      ]);
      if (copy) copiesByWeek[weekKey] = copy;
      if (comic) comicsByWeek[weekKey] = comic;
    })
  );

  return { copiesByWeek, comicsByWeek };
}
