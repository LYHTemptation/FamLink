import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  Modal,
  Alert,
  ActivityIndicator,
} from 'react-native';
import {
  BookOpen,
  LayoutGrid,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Share2,
  Sparkles,
  Trophy,
  MessageSquare,
  Palette,
  Coins,
  PlayCircle,
  CheckCircle2,
  Newspaper,
  Camera,
  ArrowRight,
  Sun,
  Utensils,
  Heart,
} from 'lucide-react-native';
import { colors } from '../../theme';
import UserAvatar from '../UserAvatar';
import { getAdaptiveCollageRowCounts } from '../feed/colorChallengeConstants';
import {
  buildWeeklyMagazineDigest,
  buildFallbackNewspaperCopy,
  generateWeeklyNewspaperCopy,
  generateWeeklyFourCutComic,
  getCachedWeeklyFourCutComic,
  getCachedWeeklyAssetsMap,
  type WeeklyMagazineIssue,
  type WeeklyNewspaperCopy,
  type WeeklyFourCutComic,
} from '../../services/weeklyDigestService';
import {
  FOUR_CUT_COMIC_POINT_COST,
  TEST_AD_COUNTDOWN_SECONDS,
  getRewardedAdDailyStatus,
  requestRewardedAd,
  completeTestRewardedAd,
  type RewardedAdDailyStatus,
} from '../../services/rewardedAdService';
import {
  exportWeeklyNewspaper,
  exportWeeklyFourCutComic,
} from './weeklyNewspaperExporter';
import { magazineStyles as styles } from './WeeklyMagazineStyles';
import type {
  ChatMessage,
  FamilyMember,
  PetmongCharacter,
  ShoppingItem,
  SmallTalkArchiveItem,
  SmallTalkState,
  UserProfile,
} from '../../types/domain';

export type MagazineViewMode = 'book' | 'toc';

export interface WeeklyMagazineViewProps {
  familyMembers?: FamilyMember[];
  messages?: ChatMessage[];
  smallTalkState?: SmallTalkState;
  smallTalkArchiveList?: SmallTalkArchiveItem[];
  shoppingItems?: ShoppingItem[];
  currentUserProfile?: UserProfile | null;
  points?: number;
  onDeductPoints?: (amount: number, reason?: string) => Promise<boolean> | void;
  petCharacter?: PetmongCharacter | null;
}

function AdaptiveBentoCollage({
  issue,
}: {
  issue: WeeklyMagazineIssue;
}): React.ReactElement {
  const photos = issue.photos || [];
  if (photos.length === 0) {
    return (
      <View
        style={[
          styles.collagePlaceholder,
          {
            backgroundColor: issue.colorSpec.softBg,
            borderColor: issue.colorSpec.borderHex,
          },
        ]}
      >
        <Camera size={24} color={issue.colorSpec.accentTextHex} />
        <Text style={styles.collagePlaceholderText}>
          피드에서 {issue.colorSpec.name} 빛깔 사진을 올리면{'\n'}여기에 가족 콜라주가 자동으로 채워져요
        </Text>
      </View>
    );
  }

  const rowCounts = getAdaptiveCollageRowCounts(photos.length);
  const rowHeight = rowCounts.length === 1 ? 210 : rowCounts.length === 2 ? 132 : 102;
  let offset = 0;

  return (
    <View style={styles.collageContainer}>
      {rowCounts.map((count, rowIdx) => {
        const slice = photos.slice(offset, offset + count);
        offset += count;
        if (slice.length === 0) return null;
        return (
          <View key={`row-${rowIdx}`} style={[styles.collageRow, { height: rowHeight }]}>
            {slice.map((photo) => (
              <View key={photo.postId} style={styles.collageTile}>
                <Image
                  source={{ uri: photo.uri }}
                  style={styles.collageImage}
                  resizeMode="cover"
                />
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

function FallbackFourCutComicGrid({
  issue,
  comic,
}: {
  issue: WeeklyMagazineIssue;
  comic: WeeklyFourCutComic;
}): React.ReactElement {
  const accent = issue.colorSpec?.hex || colors.primary;
  const softBg = issue.colorSpec?.softBg || colors.primaryLight;
  const border = issue.colorSpec?.borderHex || colors.borderDark;
  const accentText = issue.colorSpec?.accentTextHex || colors.primaryText;

  const panelIcons = [
    <Sun key="ic-0" size={24} color={accentText} strokeWidth={2.2} />,
    <Utensils key="ic-1" size={24} color={accentText} strokeWidth={2.2} />,
    <Heart key="ic-2" size={24} color={accentText} strokeWidth={2.2} />,
    <BookOpen key="ic-3" size={24} color={accentText} strokeWidth={2.2} />,
  ];

  return (
    <View style={styles.fallbackComicCanvas}>
      <View style={styles.fallbackComicHeader}>
        <Text style={styles.fallbackComicTitle}>{comic.storyTitle}</Text>
        <Text style={styles.fallbackComicSub}>
          {issue.weekLabel} · Warm Cozy Storybook
        </Text>
      </View>
      <View style={styles.fallbackComicGrid}>
        {comic.panelCaptions.slice(0, 4).map((caption, idx) => (
          <View
            key={`fb-panel-${idx}`}
            style={[styles.fallbackComicPanel, { borderColor: border }]}
          >
            <View style={[styles.fallbackComicBadge, { backgroundColor: accent }]}>
              <Text style={styles.fallbackComicBadgeText}>0{idx + 1}</Text>
            </View>
            <View style={[styles.fallbackComicIconWrap, { backgroundColor: softBg }]}>
              {panelIcons[idx]}
            </View>
            <Text style={styles.fallbackComicCaption} numberOfLines={3}>
              {caption}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export const WeeklyMagazineView = React.memo(function WeeklyMagazineView({
  familyMembers = [],
  messages = [],
  smallTalkState,
  smallTalkArchiveList = [],
  shoppingItems = [],
  currentUserProfile,
  points = 0,
  onDeductPoints,
  petCharacter = null,
}: WeeklyMagazineViewProps): React.ReactElement {
  const familyKey =
    currentUserProfile?.family_id ||
    currentUserProfile?.family_code ||
    'default-family';

  const digest = useMemo(
    () =>
      buildWeeklyMagazineDigest({
        messages,
        smallTalkState,
        smallTalkArchiveList,
        chores: shoppingItems,
        familyMembers,
        includeCurrentWeekIfEmpty: false,
      }),
    [messages, smallTalkState, smallTalkArchiveList, shoppingItems, familyMembers]
  );

  // 0 = 겉표지, 1..N = digest.issues[page - 1]
  const [viewMode, setViewMode] = useState<MagazineViewMode>('book');
  const [currentPage, setCurrentPage] = useState<number>(0);

  // 주차별 캐시된 신문 1면 카피 & 4컷 동화 상태
  const [copiesByWeek, setCopiesByWeek] = useState<Record<string, WeeklyNewspaperCopy>>({});
  const [comicsByWeek, setComicsByWeek] = useState<Record<string, WeeklyFourCutComic>>({});
  const [regeneratingWeekKey, setRegeneratingWeekKey] = useState<string | null>(null);
  const [generatingComicWeekKey, setGeneratingComicWeekKey] = useState<string | null>(null);
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  // 보상형 광고 일일 상태 & 3초 테스트 광고 모달
  const [adStatus, setAdStatus] = useState<RewardedAdDailyStatus>({
    dateKey: '',
    usedCount: 0,
    remainingCount: 2,
    limit: 2,
    canWatch: true,
  });
  const [testAdModalIssue, setTestAdModalIssue] = useState<WeeklyMagazineIssue | null>(null);
  const [adCountdown, setAdCountdown] = useState<number>(TEST_AD_COUNTDOWN_SECONDS);

  // 동기 락: 빠른 더블탭으로 포인트 중복 차감 또는 일일 광고 쿼터 중복 소진 방지
  const unlockingWeekRef = useRef<string | null>(null);
  const prevFamilyKeyRef = useRef<string>(familyKey);

  // 가족 계정 전환 시 이전 가족 캐시 상태 초기화 (교차 가족 누수 방지)
  useEffect(() => {
    if (prevFamilyKeyRef.current !== familyKey) {
      prevFamilyKeyRef.current = familyKey;
      setCopiesByWeek({});
      setComicsByWeek({});
      setCurrentPage(0);
      setTestAdModalIssue(null);
      unlockingWeekRef.current = null;
    }
  }, [familyKey]);

  // 호수 개수 변동 시 currentPage 안전 클램핑
  useEffect(() => {
    if (currentPage > digest.totalIssues) {
      setCurrentPage(digest.totalIssues);
    }
  }, [currentPage, digest.totalIssues]);

  const weekKeysSignature = useMemo(
    () => digest.issues.map((i) => i.weekKey).join(','),
    [digest.issues]
  );

  // 캐시된 신문 카피, 4컷 동화, 광고 일일 횟수 로드
  useEffect(() => {
    let active = true;
    const keys = digest.issues.map((i) => i.weekKey);
    Promise.all([
      getCachedWeeklyAssetsMap(familyKey, keys),
      getRewardedAdDailyStatus({ familyKey }),
    ])
      .then(([assets, status]) => {
        if (!active) return;
        setCopiesByWeek((prev) => ({ ...prev, ...assets.copiesByWeek }));
        setComicsByWeek((prev) => ({ ...prev, ...assets.comicsByWeek }));
        setAdStatus(status);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [familyKey, weekKeysSignature]);

  const activeIssue: WeeklyMagazineIssue | null =
    currentPage >= 1 ? digest.issues[currentPage - 1] || null : null;

  // 현재 펼친 호수에 신문 카피가 아직 없으면 자동 생성(캐시 우선)
  useEffect(() => {
    if (viewMode !== 'book' || !activeIssue) return;
    if (copiesByWeek[activeIssue.weekKey]) return;

    let active = true;
    setRegeneratingWeekKey(activeIssue.weekKey);
    generateWeeklyNewspaperCopy(activeIssue, { familyKey, forceRegenerate: false })
      .then((copy) => {
        if (!active) return;
        setCopiesByWeek((prev) => ({ ...prev, [activeIssue.weekKey]: copy }));
      })
      .finally(() => {
        if (active) setRegeneratingWeekKey((cur) => (cur === activeIssue.weekKey ? null : cur));
      });

    return () => {
      active = false;
    };
  }, [viewMode, activeIssue, copiesByWeek, familyKey]);

  // 3초 테스트 보상형 광고 카운트다운 타이머
  useEffect(() => {
    if (!testAdModalIssue) return;
    setAdCountdown(TEST_AD_COUNTDOWN_SECONDS);
    const timer = setInterval(() => {
      setAdCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [testAdModalIssue]);

  const handleRegenerateNewspaper = useCallback(
    async (issue: WeeklyMagazineIssue) => {
      if (regeneratingWeekKey === issue.weekKey) return;
      setRegeneratingWeekKey(issue.weekKey);
      try {
        const nextCopy = await generateWeeklyNewspaperCopy(issue, {
          familyKey,
          forceRegenerate: true,
        });
        setCopiesByWeek((prev) => ({ ...prev, [issue.weekKey]: nextCopy }));
      } finally {
        setRegeneratingWeekKey((cur) => (cur === issue.weekKey ? null : cur));
      }
    },
    [familyKey, regeneratingWeekKey]
  );

  const handleExportNewspaper = useCallback(
    async (issue: WeeklyMagazineIssue, copy: WeeklyNewspaperCopy) => {
      const key = `news-${issue.weekKey}`;
      if (exportingKey) return;
      setExportingKey(key);
      try {
        const res = await exportWeeklyNewspaper(issue, copy);
        if (res.ok && res.message) {
          Alert.alert('주간 신문 저장/공유', res.message);
        } else if (!res.ok && res.method === 'error' && res.error) {
          Alert.alert('저장 실패', res.error);
        }
      } finally {
        setExportingKey(null);
      }
    },
    [exportingKey]
  );

  const runComicGeneration = useCallback(
    async (
      issue: WeeklyMagazineIssue,
      unlockMethod: 'points' | 'ad',
      forceRegenerate = false
    ) => {
      setGeneratingComicWeekKey(issue.weekKey);
      try {
        const comic = await generateWeeklyFourCutComic(issue, {
          familyKey,
          petName: petCharacter?.name || null,
          unlockMethod,
          forceRegenerate,
        });
        setComicsByWeek((prev) => ({ ...prev, [issue.weekKey]: comic }));
      } catch (err: any) {
        Alert.alert('4컷 동화 생성 실패', err?.message || '잠시 후 다시 시도해 주세요.');
      } finally {
        setGeneratingComicWeekKey((cur) => (cur === issue.weekKey ? null : cur));
      }
    },
    [familyKey, petCharacter?.name]
  );

  const handleRetryFallbackComicFree = useCallback(
    async (issue: WeeklyMagazineIssue) => {
      if (unlockingWeekRef.current || generatingComicWeekKey) return;
      unlockingWeekRef.current = issue.weekKey;
      try {
        await runComicGeneration(issue, 'ad', true);
      } finally {
        unlockingWeekRef.current = null;
      }
    },
    [generatingComicWeekKey, runComicGeneration]
  );

  const handleUnlockComicWithPoints = useCallback(
    async (issue: WeeklyMagazineIssue) => {
      if (unlockingWeekRef.current || generatingComicWeekKey) return;
      if (comicsByWeek[issue.weekKey]) return;

      unlockingWeekRef.current = issue.weekKey;
      try {
        // 포인트 차감 전 AsyncStorage 캐시 선확인 (이미 제작된 동화는 무료 재열람)
        const existingCached = await getCachedWeeklyFourCutComic(familyKey, issue.weekKey);
        if (existingCached) {
          setComicsByWeek((prev) => ({ ...prev, [issue.weekKey]: existingCached }));
          return;
        }

        if (points < FOUR_CUT_COMIC_POINT_COST) {
          Alert.alert(
            '가족 포인트가 부족해요',
            `4컷 동화 제작에는 ${FOUR_CUT_COMIC_POINT_COST} P가 필요해요.\n현재 보유 포인트: ${points.toLocaleString()} P\n무료 광고 시청으로도 만들 수 있어요!`
          );
          return;
        }

        if (onDeductPoints) {
          const deducted = await onDeductPoints(
            FOUR_CUT_COMIC_POINT_COST,
            `우리 가족 주간 잡지 ${issue.issueLabel} 4컷 동화 제작`
          );
          if (deducted === false) {
            return;
          }
        }

        await runComicGeneration(issue, 'points');
      } finally {
        unlockingWeekRef.current = null;
      }
    },
    [generatingComicWeekKey, comicsByWeek, familyKey, points, onDeductPoints, runComicGeneration]
  );

  const handleUnlockComicWithAd = useCallback(
    async (issue: WeeklyMagazineIssue) => {
      if (unlockingWeekRef.current || generatingComicWeekKey) return;
      if (comicsByWeek[issue.weekKey]) return;

      unlockingWeekRef.current = issue.weekKey;
      try {
        const existingCached = await getCachedWeeklyFourCutComic(familyKey, issue.weekKey);
        if (existingCached) {
          setComicsByWeek((prev) => ({ ...prev, [issue.weekKey]: existingCached }));
          return;
        }

        const req = await requestRewardedAd({
          placement: 'weekly_four_cut_comic',
          familyKey,
        });
        setAdStatus(req.status);

        if (!req.ok) {
          Alert.alert('무료 광고 안내', req.reason || '지금은 광고를 시청할 수 없어요.');
          return;
        }

        if (req.mode === 'native_ad' && req.rewarded) {
          await runComicGeneration(issue, 'ad');
          return;
        }

        if (req.mode === 'test_modal') {
          setTestAdModalIssue(issue);
        }
      } finally {
        unlockingWeekRef.current = null;
      }
    },
    [generatingComicWeekKey, comicsByWeek, familyKey, runComicGeneration]
  );

  const handleCompleteTestAd = useCallback(async () => {
    if (!testAdModalIssue || adCountdown > 0) return;
    if (unlockingWeekRef.current) return;

    const targetIssue = testAdModalIssue;
    unlockingWeekRef.current = targetIssue.weekKey;
    setTestAdModalIssue(null);

    try {
      const res = await completeTestRewardedAd({
        placement: 'weekly_four_cut_comic',
        familyKey,
      });
      setAdStatus(res.status);
      if (!res.ok || !res.rewarded) {
        Alert.alert('무료 광고 안내', res.reason || '보상 적립에 실패했어요.');
        return;
      }
      await runComicGeneration(targetIssue, 'ad');
    } finally {
      unlockingWeekRef.current = null;
    }
  }, [testAdModalIssue, adCountdown, familyKey, runComicGeneration]);

  const handleExportComic = useCallback(
    async (issue: WeeklyMagazineIssue, comic: WeeklyFourCutComic) => {
      const key = `comic-${issue.weekKey}`;
      if (exportingKey) return;
      setExportingKey(key);
      try {
        const res = await exportWeeklyFourCutComic(issue, comic);
        if (res.ok && res.message) {
          Alert.alert('4컷 동화 저장/공유', res.message);
        } else if (!res.ok && res.method === 'error' && res.error) {
          Alert.alert('저장 실패', res.error);
        }
      } finally {
        setExportingKey(null);
      }
    },
    [exportingKey]
  );

  const handleSelectTocIssue = useCallback((issueIndex: number) => {
    setCurrentPage(issueIndex + 1);
    setViewMode('book');
  }, []);

  const currentPositionLabel = useMemo(() => {
    if (viewMode === 'toc') {
      return `호수 목차 · 총 ${digest.totalIssues}호`;
    }
    if (currentPage === 0 || !activeIssue) {
      return '표지';
    }
    return `${activeIssue.issueLabel} · ${activeIssue.weekLabel}`;
  }, [viewMode, digest.totalIssues, currentPage, activeIssue]);

  const latestIssueCopy = useMemo(() => {
    if (!digest.latestIssue) return null;
    return (
      copiesByWeek[digest.latestIssue.weekKey] ||
      buildFallbackNewspaperCopy(digest.latestIssue)
    );
  }, [digest.latestIssue, copiesByWeek]);

  const activeCopy = useMemo(() => {
    if (!activeIssue) return null;
    return copiesByWeek[activeIssue.weekKey] || buildFallbackNewspaperCopy(activeIssue);
  }, [activeIssue, copiesByWeek]);

  const activeComic = activeIssue ? comicsByWeek[activeIssue.weekKey] || null : null;
  const totalPages = digest.totalIssues; // 0(표지) .. totalPages

  // 페이지 인디케이터 점 (최대 7개 표시)
  const visibleDotIndices = useMemo(() => {
    const maxDots = 7;
    const allCount = totalPages + 1;
    if (allCount <= maxDots) {
      return Array.from({ length: allCount }, (_, i) => i);
    }
    const half = Math.floor(maxDots / 2);
    let start = Math.max(0, currentPage - half);
    let end = start + maxDots - 1;
    if (end >= allCount) {
      end = allCount - 1;
      start = Math.max(0, end - maxDots + 1);
    }
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }, [totalPages, currentPage]);

  return (
    <View style={styles.root}>
      {/* 1. Top Control Bar: 현재 위치 표시 + 뷰 모드 토글 */}
      <View style={styles.controlBar}>
        <View style={styles.positionPill}>
          <Newspaper size={14} color={colors.primaryText} strokeWidth={2.2} />
          <Text style={styles.positionPillText} numberOfLines={1}>
            {currentPositionLabel}
          </Text>
        </View>

        <View style={styles.viewModeToggle}>
          <TouchableOpacity
            style={[
              styles.viewModeBtn,
              viewMode === 'book' && styles.viewModeBtnActive,
            ]}
            onPress={() => setViewMode('book')}
            activeOpacity={0.8}
          >
            <BookOpen
              size={13}
              color={viewMode === 'book' ? colors.primaryText : colors.text.secondary}
              strokeWidth={2.2}
            />
            <Text
              style={[
                styles.viewModeBtnText,
                viewMode === 'book' && styles.viewModeBtnTextActive,
              ]}
            >
              한 호씩 보기
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.viewModeBtn,
              viewMode === 'toc' && styles.viewModeBtnActive,
            ]}
            onPress={() => setViewMode('toc')}
            activeOpacity={0.8}
          >
            <LayoutGrid
              size={13}
              color={viewMode === 'toc' ? colors.primaryText : colors.text.secondary}
              strokeWidth={2.2}
            />
            <Text
              style={[
                styles.viewModeBtnText,
                viewMode === 'toc' && styles.viewModeBtnTextActive,
              ]}
            >
              호수 목차
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {viewMode === 'book' ? (
          <>
            {/* Book Page Navigation Bar */}
            <View style={styles.bookNavBar}>
              <TouchableOpacity
                style={[
                  styles.bookNavBtn,
                  currentPage <= 0 && styles.bookNavBtnDisabled,
                ]}
                onPress={() => setCurrentPage((p) => Math.max(0, p - 1))}
                disabled={currentPage <= 0}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="이전 호로 넘기기"
              >
                <ChevronLeft size={16} color={colors.text.primary} />
                <Text style={styles.bookNavBtnText}>이전</Text>
              </TouchableOpacity>

              <View style={styles.pageIndicatorCol}>
                <Text style={styles.pageIndicatorText}>
                  {currentPage === 0
                    ? `겉표지 · 총 ${digest.totalIssues}호`
                    : `${activeIssue?.issueLabel || ''} (${currentPage} / ${totalPages})`}
                </Text>
                <View style={styles.pageDotsRow}>
                  {visibleDotIndices.map((idx) => (
                    <TouchableOpacity
                      key={`dot-${idx}`}
                      onPress={() => setCurrentPage(idx)}
                      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                      style={[
                        styles.pageDot,
                        currentPage === idx && styles.pageDotActive,
                      ]}
                    />
                  ))}
                </View>
              </View>

              <TouchableOpacity
                style={[
                  styles.bookNavBtn,
                  currentPage >= totalPages && styles.bookNavBtnDisabled,
                ]}
                onPress={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="다음 호로 넘기기"
              >
                <Text style={styles.bookNavBtnText}>다음</Text>
                <ChevronRight size={16} color={colors.text.primary} />
              </TouchableOpacity>
            </View>

            {/* Page 0 — 잡지 겉표지 */}
            {currentPage === 0 ? (
              <View style={styles.coverCard}>
                <View
                  style={[
                    styles.coverTopStripe,
                    digest.latestIssue && {
                      backgroundColor: digest.latestIssue.colorSpec.hex,
                    },
                  ]}
                />

                <View style={styles.coverMastheadRow}>
                  <Text style={styles.coverEditionTag}>FAMLINK WEEKLY EDITION</Text>
                  <View style={styles.coverIssueCountBadge}>
                    <BookOpen size={12} color={colors.primaryText} />
                    <Text style={styles.coverIssueCountText}>
                      총 {digest.totalIssues}호 발행
                    </Text>
                  </View>
                </View>

                <Text style={styles.coverTitle}>
                  {digest.yearLabel} 우리 가족 잡지
                </Text>
                <Text style={styles.coverSubtitle}>
                  매주 함께 모은 컬러 사진과 스몰톡 문답이 한 호씩 차곡차곡 쌓이는 우리 집만의 디지털 주간 신문과 4컷 동화입니다.
                </Text>

                <View style={styles.coverDivider} />

                <Text style={styles.swatchSectionTitle}>
                  지금까지 모은 컬러 스와치 ({digest.collectedColors.length}색)
                </Text>
                <View style={styles.swatchBar}>
                  {digest.collectedColors.length > 0 ? (
                    digest.collectedColors.map((spec) => (
                      <View
                        key={spec.id}
                        style={[
                          styles.swatchPill,
                          {
                            backgroundColor: spec.softBg,
                            borderColor: spec.borderHex,
                          },
                        ]}
                      >
                        <View
                          style={[styles.swatchDot, { backgroundColor: spec.hex }]}
                        />
                        <Text
                          style={[
                            styles.swatchLabel,
                            { color: spec.accentTextHex },
                          ]}
                        >
                          {spec.name}
                        </Text>
                      </View>
                    ))
                  ) : (
                    <Text style={styles.emptySwatchHint}>
                      피드에서 이번 주 컬러 사진을 올리면 첫 번째 색깔이 채워져요.
                    </Text>
                  )}
                </View>

                {digest.latestIssue && latestIssueCopy ? (
                  <View style={styles.coverPreviewBox}>
                    <Text style={styles.coverPreviewLabel}>
                      최신호 미리보기 · {digest.latestIssue.issueLabel} ({digest.latestIssue.weekLabel})
                    </Text>
                    <Text style={styles.coverPreviewHeadline} numberOfLines={2}>
                      {latestIssueCopy.headline}
                    </Text>
                    <Text style={styles.coverPreviewMeta}>
                      사진 {digest.latestIssue.photoCount}장 · 스몰톡 {digest.latestIssue.smallTalkAnsweredCount}건
                      {digest.latestIssue.mvp ? ` · 이주의 MVP ${digest.latestIssue.mvp.name}` : ''}
                    </Text>
                  </View>
                ) : null}

                <TouchableOpacity
                  style={[
                    styles.coverCtaBtn,
                    digest.totalIssues === 0 && styles.coverCtaBtnDisabled,
                  ]}
                  onPress={() => {
                    if (digest.totalIssues > 0) setCurrentPage(1);
                  }}
                  disabled={digest.totalIssues === 0}
                  activeOpacity={0.85}
                >
                  <Text style={styles.coverCtaBtnText}>
                    {digest.totalIssues > 0
                      ? '최신호 펼쳐보기'
                      : '이번 주 첫 기록을 남기면 제1호가 발행돼요'}
                  </Text>
                  {digest.totalIssues > 0 && (
                    <ArrowRight size={17} color={colors.text.inverse} />
                  )}
                </TouchableOpacity>
              </View>
            ) : activeIssue && activeCopy ? (
              <>
                {/* 📰 무료 '주간 가족 신문 1면' */}
                <View style={styles.newspaperCard}>
                  <View
                    style={[
                      styles.newspaperTopBar,
                      { backgroundColor: activeIssue.colorSpec.hex },
                    ]}
                  />

                  <View style={styles.newspaperHeaderRow}>
                    <View style={styles.newspaperMastheadCol}>
                      <Text style={styles.newspaperPaperName}>우리 가족 주간 신문 1면</Text>
                      <Text style={styles.newspaperIssueTitle}>
                        {activeIssue.issueLabel} · {activeIssue.weekLabel}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.colorThemeBadge,
                        {
                          backgroundColor: activeIssue.colorSpec.softBg,
                          borderColor: activeIssue.colorSpec.borderHex,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.colorThemeDot,
                          { backgroundColor: activeIssue.colorSpec.hex },
                        ]}
                      />
                      <Text
                        style={[
                          styles.colorThemeBadgeText,
                          { color: activeIssue.colorSpec.accentTextHex },
                        ]}
                      >
                        {activeIssue.colorSpec.name} 테마
                      </Text>
                    </View>
                  </View>

                  <View style={styles.newspaperRule} />

                  {/* AI 1면 헤드라인 + 재생성 버튼 */}
                  <View style={styles.headlineRow}>
                    <Text style={styles.headlineText}>{activeCopy.headline}</Text>
                    <TouchableOpacity
                      style={styles.regenerateBtn}
                      onPress={() => handleRegenerateNewspaper(activeIssue)}
                      disabled={regeneratingWeekKey === activeIssue.weekKey}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel="신문 1면 문구 재생성"
                    >
                      {regeneratingWeekKey === activeIssue.weekKey ? (
                        <ActivityIndicator size="small" color={colors.primaryText} />
                      ) : (
                        <RefreshCw size={13} color={colors.text.secondary} />
                      )}
                      <Text style={styles.regenerateBtnText}>재생성</Text>
                    </TouchableOpacity>
                  </View>

                  {/* 3줄 편집장 총평 */}
                  <View style={styles.editorialBox}>
                    {activeCopy.editorialLines.map((line, idx) => (
                      <View key={`ed-${idx}`} style={styles.editorialLineRow}>
                        <Text style={styles.editorialBullet}>•</Text>
                        <Text style={styles.editorialLineText}>{line}</Text>
                      </View>
                    ))}
                  </View>

                  {/* 1~10인 적응형 벤토 컬러 콜라주 */}
                  <AdaptiveBentoCollage issue={activeIssue} />

                  {/* 베스트 스몰톡 문답 */}
                  {activeIssue.bestSmallTalk && (
                    <View style={styles.bestTalkBox}>
                      <View style={styles.sectionMiniHeader}>
                        <MessageSquare size={14} color={colors.primaryText} />
                        <Text style={styles.sectionMiniLabel}>
                          이번 주 베스트 문답 ({activeIssue.bestSmallTalk.answeredCount}명 참여)
                        </Text>
                      </View>
                      <Text style={styles.bestTalkTopic}>
                        “{activeIssue.bestSmallTalk.topic}”
                      </Text>
                      {activeIssue.bestSmallTalk.answers.map((ans, aIdx) => (
                        <View key={`ans-${aIdx}`} style={styles.bestTalkAnswerRow}>
                          <UserAvatar avatar={ans.avatar} size={26} />
                          <View style={styles.bestTalkAnswerBubble}>
                            <Text style={styles.bestTalkAnswerAuthor}>{ans.name}</Text>
                            <Text style={styles.bestTalkAnswerText}>{ans.text}</Text>
                          </View>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* 이주의 MVP + 이주의 한 마디 */}
                  <View style={styles.mvpAndQuoteRow}>
                    {activeIssue.mvp && (
                      <View style={styles.mvpBadgeCard}>
                        <UserAvatar avatar={activeIssue.mvp.avatar} size={38} />
                        <View style={styles.mvpTextCol}>
                          <View style={styles.mvpLabelRow}>
                            <Trophy size={13} color="#D97706" />
                            <Text style={styles.mvpLabel}>이주의 가족 MVP</Text>
                          </View>
                          <Text style={styles.mvpName}>{activeIssue.mvp.name}</Text>
                          <Text style={styles.mvpSummary}>
                            {activeIssue.mvp.summaryText}
                          </Text>
                        </View>
                      </View>
                    )}

                    <View style={styles.quoteCard}>
                      <Text style={styles.quoteLabel}>이주의 한 마디</Text>
                      <Text style={styles.quoteText}>{activeCopy.quoteOfTheWeek}</Text>
                    </View>
                  </View>

                  {/* 신문 이미지 저장 / 공유하기 */}
                  <TouchableOpacity
                    style={styles.shareNewspaperBtn}
                    onPress={() => handleExportNewspaper(activeIssue, activeCopy)}
                    disabled={exportingKey === `news-${activeIssue.weekKey}`}
                    activeOpacity={0.8}
                  >
                    {exportingKey === `news-${activeIssue.weekKey}` ? (
                      <ActivityIndicator size="small" color={colors.primaryText} />
                    ) : (
                      <Share2 size={15} color={colors.primaryText} />
                    )}
                    <Text style={styles.shareNewspaperBtnText}>
                      신문 이미지 저장 / 공유하기
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* 🎨 스페셜 '이번 주 4컷 동화' 영역 */}
                <View style={styles.comicSectionCard}>
                  <View style={styles.comicHeaderRow}>
                    <View style={styles.comicHeaderLeft}>
                      <Palette size={17} color={colors.petmongPurple} />
                      <Text style={styles.comicTitle}>이번 주 4컷 동화</Text>
                    </View>
                    {activeComic && (
                      <View style={styles.comicFreeBadge}>
                        <Text style={styles.comicFreeBadgeText}>무료 재열람 보관됨</Text>
                      </View>
                    )}
                  </View>

                  {generatingComicWeekKey === activeIssue.weekKey ? (
                    <View style={styles.comicLoadingBox}>
                      <ActivityIndicator size="large" color={colors.petmongPurple} />
                      <Text style={styles.comicLoadingText}>
                        {activeIssue.colorSpec.name} 빛깔 사진과 스몰톡을 엮어{'\n'}따뜻한 4컷 동화를 그리고 있어요...
                      </Text>
                    </View>
                  ) : activeComic ? (
                    <>
                      {activeComic.isFallback ||
                      activeComic.imageDataUrl.startsWith('data:image/svg+xml') ? (
                        <FallbackFourCutComicGrid
                          issue={activeIssue}
                          comic={activeComic}
                        />
                      ) : (
                        <View style={styles.comicImageFrame}>
                          <Image
                            source={{ uri: activeComic.imageDataUrl }}
                            style={styles.comicImage}
                            resizeMode="cover"
                          />
                        </View>
                      )}

                      <View style={styles.comicCaptionsBox}>
                        {activeComic.panelCaptions.map((cap, idx) => (
                          <Text key={`cap-${idx}`} style={styles.comicCaptionText}>
                            {cap}
                          </Text>
                        ))}
                      </View>

                      {activeComic.isFallback && (
                        <TouchableOpacity
                          style={styles.comicRetryFreeBtn}
                          onPress={() => handleRetryFallbackComicFree(activeIssue)}
                          activeOpacity={0.8}
                        >
                          <RefreshCw size={14} color={colors.secondaryDark} />
                          <Text style={styles.comicRetryFreeBtnText}>
                            AI 일러스트 다시 그리기 (무료)
                          </Text>
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        style={styles.shareNewspaperBtn}
                        onPress={() => handleExportComic(activeIssue, activeComic)}
                        disabled={exportingKey === `comic-${activeIssue.weekKey}`}
                        activeOpacity={0.8}
                      >
                        {exportingKey === `comic-${activeIssue.weekKey}` ? (
                          <ActivityIndicator size="small" color={colors.primaryText} />
                        ) : (
                          <Share2 size={15} color={colors.primaryText} />
                        )}
                        <Text style={styles.shareNewspaperBtnText}>
                          4컷 동화 저장 / 공유하기
                        </Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <>
                      <Text style={styles.comicDesc}>
                        이번 주 {activeIssue.colorSpec.name} 테마와 가족들의 대화를 따뜻한 그림책 스타일 4컷 동화 일러스트로 만들어 드려요. 한 번 만든 동화는 언제든 무료로 다시 볼 수 있어요.
                      </Text>

                      <View style={styles.comicUnlockButtonsCol}>
                        <TouchableOpacity
                          style={styles.comicPointsBtn}
                          onPress={() => handleUnlockComicWithPoints(activeIssue)}
                          activeOpacity={0.85}
                        >
                          <Coins size={16} color={colors.text.inverse} />
                          <Text style={styles.comicPointsBtnText}>
                            {FOUR_CUT_COMIC_POINT_COST} P로 4컷 동화 만들기
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.comicAdBtn,
                            !adStatus.canWatch && styles.comicAdBtnDisabled,
                          ]}
                          onPress={() => handleUnlockComicWithAd(activeIssue)}
                          activeOpacity={0.85}
                        >
                          <PlayCircle size={16} color={colors.secondaryDark} />
                          <Text style={styles.comicAdBtnText}>
                            광고 보고 무료로 만들기 (오늘 {adStatus.remainingCount}/{adStatus.limit}회)
                          </Text>
                        </TouchableOpacity>

                        <Text style={styles.comicBalanceHint}>
                          보유 가족 포인트: {points.toLocaleString()} P
                        </Text>
                      </View>
                    </>
                  )}
                </View>
              </>
            ) : null}
          </>
        ) : (
          /* ② [호수 목차] 2열 매거진 표지 그리드 */
          <>
            <View style={styles.tocHeaderBox}>
              <Text style={styles.tocHeaderTitle}>
                발행된 주간 잡지 ({digest.totalIssues}호)
              </Text>
              <Text style={styles.tocHeaderSub}>
                호수 카드를 누르면 해당 주간 신문과 4컷 동화로 바로 펼쳐집니다.
              </Text>
            </View>

            {digest.issues.length === 0 ? (
              <View style={styles.emptyStateCard}>
                <Newspaper size={34} color={colors.text.subtle} />
                <Text style={styles.emptyStateTitle}>아직 발행된 호수가 없어요</Text>
                <Text style={styles.emptyStateSub}>
                  가족 피드에 이번 주 컬러 사진을 올리거나 스몰톡에 답변하면{'\n'}제1호 우리 가족 주간 잡지가 자동으로 발행됩니다.
                </Text>
              </View>
            ) : (
              <View style={styles.tocGrid}>
                {digest.issues.map((issue, idx) => {
                  const previewCopy =
                    copiesByWeek[issue.weekKey] || buildFallbackNewspaperCopy(issue);
                  const hasComic = Boolean(comicsByWeek[issue.weekKey]);
                  const previewPhotos = issue.photos.slice(0, 4);

                  return (
                    <TouchableOpacity
                      key={issue.weekKey}
                      style={styles.tocCard}
                      onPress={() => handleSelectTocIssue(idx)}
                      activeOpacity={0.82}
                      accessibilityRole="button"
                      accessibilityLabel={`${issue.issueLabel} ${issue.weekLabel} 펼쳐보기`}
                    >
                      <View
                        style={[
                          styles.tocCardStripe,
                          { backgroundColor: issue.colorSpec.hex },
                        ]}
                      />
                      <View style={styles.tocCardBody}>
                        <View style={styles.tocMetaRow}>
                          <Text style={styles.tocIssueBadge}>{issue.issueLabel}</Text>
                          <Text style={styles.tocWeekText} numberOfLines={1}>
                            {issue.weekLabel}
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.tocMiniCollage,
                            { backgroundColor: issue.colorSpec.softBg },
                          ]}
                        >
                          {previewPhotos.length === 0 ? (
                            <View style={styles.tocMiniPlaceholder}>
                              <Newspaper
                                size={22}
                                color={issue.colorSpec.accentTextHex}
                              />
                            </View>
                          ) : previewPhotos.length === 1 ? (
                            <Image
                              source={{ uri: previewPhotos[0].uri }}
                              style={styles.tocMiniTileSingle}
                              resizeMode="cover"
                            />
                          ) : previewPhotos.length === 2 ? (
                            previewPhotos.map((p) => (
                              <Image
                                key={p.postId}
                                source={{ uri: p.uri }}
                                style={styles.tocMiniTileDual}
                                resizeMode="cover"
                              />
                            ))
                          ) : (
                            previewPhotos.map((p) => (
                              <Image
                                key={p.postId}
                                source={{ uri: p.uri }}
                                style={styles.tocMiniTileQuad}
                                resizeMode="cover"
                              />
                            ))
                          )}
                        </View>

                        <Text style={styles.tocHeadline} numberOfLines={2}>
                          {previewCopy.headline}
                        </Text>

                        <View style={styles.tocFooterRow}>
                          <Text
                            style={[
                              styles.tocColorTag,
                              { color: issue.colorSpec.accentTextHex },
                            ]}
                          >
                            {issue.colorSpec.shortTag}
                          </Text>
                          {hasComic && (
                            <View style={styles.tocComicOwnedBadge}>
                              <Sparkles size={10} color={colors.secondaryDark} />
                              <Text style={styles.tocComicOwnedText}>4컷 동화</Text>
                            </View>
                          )}
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* 3초 카운트다운 테스트 보상형 광고 모달 (Expo Go / Web 안전 어댑터) */}
      <Modal
        visible={Boolean(testAdModalIssue)}
        transparent
        animationType="fade"
        onRequestClose={() => setTestAdModalIssue(null)}
      >
        <View style={styles.adModalBackdrop}>
          <View style={styles.adModalCard}>
            <View style={styles.adModalTag}>
              <Text style={styles.adModalTagText}>무료 해금 보상형 광고 (테스트 모드)</Text>
            </View>
            <Text style={styles.adModalTitle}>
              잠시 후 4컷 동화를 무료로 만들어요
            </Text>
            <Text style={styles.adModalDesc}>
              {adCountdown > 0
                ? `${adCountdown}초만 기다리면 무료 해금 보상이 지급됩니다.`
                : '보상 준비가 완료되었어요! 아래 버튼을 눌러 4컷 동화를 생성하세요.'}
            </Text>

            <View style={styles.adCountdownCircle}>
              {adCountdown > 0 ? (
                <Text style={styles.adCountdownNumber}>{adCountdown}</Text>
              ) : (
                <CheckCircle2 size={36} color={colors.success} />
              )}
            </View>

            <View style={styles.adModalActionsRow}>
              <TouchableOpacity
                style={styles.adCancelBtn}
                onPress={() => setTestAdModalIssue(null)}
                activeOpacity={0.8}
              >
                <Text style={styles.adCancelBtnText}>닫기</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.adConfirmBtn,
                  adCountdown > 0 && styles.adConfirmBtnDisabled,
                ]}
                onPress={handleCompleteTestAd}
                disabled={adCountdown > 0}
                activeOpacity={0.85}
              >
                <Text style={styles.adConfirmBtnText}>
                  {adCountdown > 0 ? `${adCountdown}초 남음` : '무료로 만들기'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
});
