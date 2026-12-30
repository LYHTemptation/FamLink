import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import {
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Image,
  Dimensions,
  Alert,
  Platform,
  useWindowDimensions,
} from 'react-native';
import {
  BookOpen,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Heart,
  Award,
  Shuffle,
  RotateCcw,
  Camera,
  Edit3,
  Gift,
  CheckCircle2,
  Eye,
  Bookmark,
  ChevronDown,
  Scroll,
  Palette,
  Type,
  Wand2,
  QrCode,
  Lock,
  Package,
} from 'lucide-react-native';
import { supabase } from '../lib/supabase';
import { colors, WEB_APP_MAX_WIDTH } from '../theme';
import { stripEmojis } from '../utils/topics';
import {
  fetchFamilyPhotobookOrders,
  PhotobookOrderSummary,
} from '../services/photobookService';

import {
  STUDIO_THEMES,
  VOLUME_OPTIONS,
  TOTAL_PHOTOBOOK_PAGES,
  TOTAL_PHOTOBOOK_SPREADS,
  PHOTO_SPREAD_MAX_INDEX,
  TOTAL_PHOTOBOOK_PHOTO_SLOTS,
  SPREAD_DEFINITIONS,
  MONTHLY_INTERVIEW_TOPICS_PRESET,
  PHOTOBOOK_POINT_PRICE,
  getVolumeSequenceNumber,
  extractFamilyWordIndex,
} from './photobook/photobookConstants';
import {
  StorybookCoverView,
  StorybookTextPage,
  StorybookWordIndexPage,
  StorybookProloguePage,
  StorybookEpiloguePage,
  BookGutterShadow,
} from './photobook/StorybookPages';
import PhotobookOrderHistoryModal from './photobook/PhotobookOrderHistoryModal';
import PhotobookHudModals from './photobook/PhotobookHudModals';
import PhotobookEditorModals from './photobook/PhotobookEditorModals';
import {
  extractPhotobookChatPhotos,
  buildColorCollageUri,
  PhotobookChatPhotoItem,
} from './photobook/photobookPhotoHelpers';
import PhotobookPhotoContent from './photobook/PhotobookPhotoContent';
import {
  extractFeedReactions,
  parseColorMissionText,
  buildFeedTimeline,
  buildWeeklyColorArchive,
} from './feed/feedTimelineHelpers';
import type { WeeklyColorArchiveEntry } from './feed/colorChallengeConstants';
import PhotobookOrderModal, {
  runOrderPreFlightCheck,
} from './photobook/PhotobookOrderModal';
import PhotobookFullViewerModal, {
  PhotobookPageDescriptor,
} from './photobook/PhotobookFullViewerModal';
import { usePhotobookSync } from './photobook/usePhotobookSync';
import styles from './photobook/PhotobookStyles';

import {
  FamilyMember,
  ChatMessage,
  UserProfile,
  SmallTalkArchiveItem,
  PetmongCharacter,
} from '../types/domain';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export {
  STUDIO_THEMES,
  VOLUME_OPTIONS,
  TOTAL_PHOTOBOOK_PAGES,
  TOTAL_PHOTOBOOK_SPREADS,
};

export interface PhotobookStudioScreenProps {
  currentUser?: any;
  familyMembers?: FamilyMember[];
  messages?: ChatMessage[];
  smallTalkState?: any;
  currentUserProfile?: UserProfile | null;
  points?: number;
  smallTalkArchiveList?: SmallTalkArchiveItem[];
  onDeductPoints?: (pts: number, reason: string) => Promise<boolean> | boolean | void;
  onSyncPointsBalance?: (
    newBalance: number,
    txMeta?: { type?: 'earn' | 'spend'; amount: number; reason: string; category?: string }
  ) => void;
  onSendOrderNotice?: (orderInfo: any) => Promise<void> | void;
  petCharacter?: PetmongCharacter | any | null;
  pendingPhotobookPhoto?: { uri: string; token: number } | null;
  onConsumePendingPhotobookPhoto?: () => void;
}

export default function PhotobookStudioScreen({
  currentUser,
  familyMembers = [],
  messages = [],
  smallTalkState,
  currentUserProfile,
  points = 0,
  smallTalkArchiveList = [],
  onDeductPoints,
  onSyncPointsBalance,
  onSendOrderNotice,
  petCharacter,
  pendingPhotobookPhoto = null,
  onConsumePendingPhotobookPhoto,
}: PhotobookStudioScreenProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const rawWindowWidth = windowWidth || Dimensions.get('window').width;
  const screenWidth = Platform.OS === 'web' ? Math.min(rawWindowWidth, WEB_APP_MAX_WIDTH) : rawWindowWidth;
  const [pageViewportWidth, setPageViewportWidth] = useState<number>(0);
  const effectivePageWidth = pageViewportWidth > 0 ? pageViewportWidth : screenWidth;
  const isSmallScreen = screenWidth < 380;

  // 모달 & 뷰 네비게이션 상태
  const [volumePickerModalVisible, setVolumePickerModalVisible] = useState(false);
  const [themePickerModalVisible, setThemePickerModalVisible] = useState(false);
  const [fontPickerModalVisible, setFontPickerModalVisible] = useState(false);
  const [pagePickerModalVisible, setPagePickerModalVisible] = useState(false);
  const [editTitleModalVisible, setEditTitleModalVisible] = useState(false);
  const [photoPickerVisible, setPhotoPickerVisible] = useState(false);
  const [activePhotoSlotIndex, setActivePhotoSlotIndex] = useState<number | 'cover'>(0);
  const [orderModalVisible, setOrderModalVisible] = useState(false);
  const [topicPickerModalVisible, setTopicPickerModalVisible] = useState(false);
  const [selectedTopicSlot, setSelectedTopicSlot] = useState(0);
  const [appendixModalVisible, setAppendixModalVisible] = useState(false);
  const [aiEssayModalVisible, setAiEssayModalVisible] = useState(false);
  const [targetEssayType, setTargetEssayType] = useState<string>('prologue');

  // 15×21cm A5 세로형 단행본 1:1 낱장 포커스 페이징 상태 (0: 겉표지, 1..16: P.1~P.16)
  const [currentPageNum, setCurrentPageNum] = useState(0);
  const [studioViewMode, setStudioViewMode] = useState<'layout' | 'scroll'>('layout');
  const [fullViewerVisible, setFullViewerVisible] = useState(false);
  const [viewerPageNum, setViewerPageNum] = useState(0);

  // 주문내역 모달 상태
  const [orderHistoryVisible, setOrderHistoryVisible] = useState(false);
  const [orderHistoryList, setOrderHistoryList] = useState<PhotobookOrderSummary[]>([]);
  const [isLoadingOrderHistory, setIsLoadingOrderHistory] = useState(false);

  // 실시간 동기화 및 권차 관리 커스텀 훅
  const {
    effectiveFamilyId,
    currentUserName,
    selectedVolume,
    volumeList,
    currentVolObj,
    orderedVolumeIds,
    isVolumeLocked,
    selectedThemeId,
    setSelectedThemeId,
    bookFontFamily,
    setBookFontFamily,
    bookFontSize,
    setBookFontSize,
    pageFormats,
    setPageFormats,
    bookTitle,
    setBookTitle,
    bookSubtitle,
    setBookSubtitle,
    coverSignature,
    setCoverSignature,
    coverPhoto,
    setCoverPhoto,
    coverStyle,
    setCoverStyle,
    customGalleryPhotos,
    setCustomGalleryPhotos,
    spreadPhotos,
    setSpreadPhotos,
    spreadLayouts,
    spreadCaptions,
    setSpreadCaptions,
    customSpreadTopics,
    setCustomSpreadTopics,
    prologueEssay,
    setPrologueEssay,
    epilogueEssay,
    setEpilogueEssay,
    saveStatus,
    lastSyncNotice,
    broadcastPhotobookChange,
    markVolumeOrderedAndBroadcastLock,
    handleSwitchVolume,
    handleAddNewVolume,
    handleStartNextVolume,
    showLockedAlert,
  } = usePhotobookSync({
    currentUser,
    currentUserProfile,
    onVolumeSwitched: (_volId, isSameVolume) => {
      setVolumePickerModalVisible(false);
      if (!isSameVolume) {
        setCurrentPageNum(0);
        setViewerPageNum(0);
        pageScrollRef.current?.scrollTo({ x: 0, animated: false });
        viewerScrollRef.current?.scrollTo({ x: 0, animated: false });
      }
    },
  });

  // 테마 & 폰트 파생 스타일
  const currentTheme = STUDIO_THEMES.find((t) => t.id === selectedThemeId) || STUDIO_THEMES[0];
  // 4종 출판 지류 에디션은 모두 밝은 종이 바탕이므로 선명한 먹색 계열 텍스트 유지
  const isDarkTheme = false;
  const themeBodyColor = isDarkTheme ? '#E2E8F0' : '#292524';
  const themeSubBodyColor = isDarkTheme ? '#CBD5E1' : '#44403C';
  const themeMutedColor = isDarkTheme ? '#94A3B8' : '#A8A29E';
  // 겉표지 & 내지 모두 열화당 레트로 그림책 시그니처 단일 판형으로 통일
  const isStorybookMode = true;
  const currentVolumeSeqNum = useMemo(
    () => getVolumeSequenceNumber(selectedVolume),
    [selectedVolume]
  );

  const fontStyle = useMemo(() => {
    if (bookFontFamily === 'serif') {
      return { fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }) };
    }
    if (bookFontFamily === 'handwriting') {
      return {
        fontFamily: Platform.select({
          ios: 'Snell Roundhand',
          android: 'casual',
          default: 'cursive',
        }),
      };
    }
    return {
      fontFamily: Platform.select({ ios: 'System', android: 'sans-serif', default: 'sans-serif' }),
    };
  }, [bookFontFamily]);

  const fontScale = useMemo(() => {
    if (bookFontSize === 'small') return 0.88;
    if (bookFontSize === 'large') return 1.15;
    return 1.0;
  }, [bookFontSize]);

  // 단일 레트로 그림책 출판 공식: 왼쪽 페이지 = 이야기(프롤로그/스몰톡/컬러추억/낱말사전), 오른쪽 페이지 = 대표 사진 1장(P.24 에필로그 제외)
  const getPageFormat = useCallback((sIdx: number, side: string) => {
    const sDef = SPREAD_DEFINITIONS[sIdx] || SPREAD_DEFINITIONS[0];
    if (sDef.category === 'epilogue') {
      return 'smalltalk'; // P.23: 우리 가족 낱말 사전, P.24: 에필로그 & 판권지
    }
    if (
      sDef.category === 'prologue' ||
      sDef.category === 'interview' ||
      sDef.category === 'color_challenge'
    ) {
      return side === 'left' ? 'smalltalk' : 'photo';
    }
    return 'photo';
  }, []);

  const isEditingCover = currentPageNum === 0;
  const currentSpreadIndex = currentPageNum > 0 ? Math.floor((currentPageNum - 1) / 2) : 0;
  const activeSingleSide: 'left' | 'right' =
    currentPageNum > 0 ? (currentPageNum % 2 === 1 ? 'left' : 'right') : 'left';

  // 레이아웃 모드 가로 페이징 스크롤 레퍼런스 및 낱장 이동 핸들러
  const pageScrollRef = useRef<any>(null);
  const viewerScrollRef = useRef<any>(null);
  const isProgrammaticScrollRef = useRef(false);
  const programmaticScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const overviewJumpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const layoutScrollSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLayoutScrollPageRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (programmaticScrollTimerRef.current) {
        clearTimeout(programmaticScrollTimerRef.current);
      }
      if (overviewJumpTimerRef.current) {
        clearTimeout(overviewJumpTimerRef.current);
      }
      if (layoutScrollSettleTimerRef.current) {
        clearTimeout(layoutScrollSettleTimerRef.current);
      }
    };
  }, []);

  // 겉표지(0) + P.1 ~ P.16 총 17페이지 명세 리스트
  const PAGES_LIST = useMemo<PhotobookPageDescriptor[]>(() => {
    const list: PhotobookPageDescriptor[] = [{ pageNum: 0, isCover: true, label: '겉표지' }];
    for (let i = 1; i <= TOTAL_PHOTOBOOK_PAGES; i++) {
      const sIdx = Math.floor((i - 1) / 2);
      const side: 'left' | 'right' = i % 2 === 1 ? 'left' : 'right';
      const sDef = SPREAD_DEFINITIONS[sIdx] || SPREAD_DEFINITIONS[0];
      list.push({
        pageNum: i,
        isCover: false,
        sIdx,
        side,
        sDef,
        label: `P.${i}`,
      });
    }
    return list;
  }, []);

  const handlePageScroll = useCallback(
    (e: any) => {
      if (isProgrammaticScrollRef.current) return;
      const { contentOffset, layoutMeasurement } = e.nativeEvent;
      const pageW = layoutMeasurement?.width || screenWidth;
      if (pageW > 0) {
        const newPage = Math.round(contentOffset.x / pageW);
        if (newPage >= 0 && newPage <= TOTAL_PHOTOBOOK_PAGES) {
          setCurrentPageNum((prev) => (prev !== newPage ? newPage : prev));
        }
      }
    },
    [screenWidth]
  );

  const handleMomentumScrollEnd = useCallback(
    (e: any) => {
      isProgrammaticScrollRef.current = false;
      if (programmaticScrollTimerRef.current) {
        clearTimeout(programmaticScrollTimerRef.current);
      }
      const { contentOffset, layoutMeasurement } = e.nativeEvent;
      const pageW = layoutMeasurement?.width || screenWidth;
      if (pageW > 0) {
        const newPage = Math.round(contentOffset.x / pageW);
        if (newPage >= 0 && newPage <= TOTAL_PHOTOBOOK_PAGES) {
          setCurrentPageNum((prev) => (prev !== newPage ? newPage : prev));
        }
      }
    },
    [screenWidth]
  );

  const handleGoToPage = useCallback(
    (pNum: number) => {
      const target = Math.max(0, Math.min(TOTAL_PHOTOBOOK_PAGES, pNum));
      setCurrentPageNum(target);

      isProgrammaticScrollRef.current = true;
      if (programmaticScrollTimerRef.current) {
        clearTimeout(programmaticScrollTimerRef.current);
      }
      programmaticScrollTimerRef.current = setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 450);

      pageScrollRef.current?.scrollTo({ x: target * effectivePageWidth, animated: true });
    },
    [effectivePageWidth]
  );

  const flushPendingLayoutScroll = useCallback(
    (widthOverride?: number) => {
      const target = pendingLayoutScrollPageRef.current;
      if (target === null) return;
      const w = widthOverride && widthOverride > 0 ? widthOverride : effectivePageWidth;
      if (w <= 0 || !pageScrollRef.current) return;

      isProgrammaticScrollRef.current = true;
      pageScrollRef.current.scrollTo({ x: target * w, animated: false });

      if (layoutScrollSettleTimerRef.current) {
        clearTimeout(layoutScrollSettleTimerRef.current);
      }
      layoutScrollSettleTimerRef.current = setTimeout(() => {
        isProgrammaticScrollRef.current = false;
        pendingLayoutScrollPageRef.current = null;
      }, 120);
    },
    [effectivePageWidth]
  );

  // 전체 보기 2열 썸네일 탭 -> 해당 페이지 편집 모드로 즉시 이동
  const handleSelectOverviewPage = useCallback(
    (pNum: number) => {
      const target = Math.max(0, Math.min(TOTAL_PHOTOBOOK_PAGES, pNum));
      setCurrentPageNum(target);
      pendingLayoutScrollPageRef.current = target;
      isProgrammaticScrollRef.current = true;
      setStudioViewMode('layout');

      if (overviewJumpTimerRef.current) {
        clearTimeout(overviewJumpTimerRef.current);
      }
      overviewJumpTimerRef.current = setTimeout(() => {
        flushPendingLayoutScroll();
      }, 60);
    },
    [flushPendingLayoutScroll]
  );

  const handleOpenFullViewer = (pNum: number = currentPageNum) => {
    const target = Math.max(0, Math.min(TOTAL_PHOTOBOOK_PAGES, pNum));
    setViewerPageNum(target);
    setCurrentPageNum(target);
    setFullViewerVisible(true);
    setTimeout(() => {
      viewerScrollRef.current?.scrollTo({ x: target * screenWidth, animated: false });
    }, 60);
  };

  const handleGoToViewerPage = (pNum: number) => {
    const target = Math.max(0, Math.min(TOTAL_PHOTOBOOK_PAGES, pNum));
    setViewerPageNum(target);
    setCurrentPageNum(target);
    viewerScrollRef.current?.scrollTo({ x: target * screenWidth, animated: true });
  };

  // 150×210mm A5 세로형 (1:1.4 비율) 반응형 캔버스 규격
  const currentScreenWidth = screenWidth || SCREEN_WIDTH;
  const currentScreenHeight = windowHeight || Dimensions.get('window').height || 750;
  const maxCanvasH = Math.max(360, Math.min(465, currentScreenHeight - 320));
  const maxCanvasW = Math.min(currentScreenWidth - 36, 332);
  const a5CanvasWidth = Math.round(Math.min(maxCanvasW, maxCanvasH / 1.4));
  const a5CanvasHeight = Math.round(a5CanvasWidth * 1.4);

  // 전체 보기 2열 썸네일 그리드 반응형 규격 (표지 + 1~16P 스프레드 한눈에 보기)
  const overviewGridGap = 10;
  const overviewGridMaxWidth = Math.min(currentScreenWidth - 28, WEB_APP_MAX_WIDTH - 28);
  const overviewThumbWidth = Math.max(120, Math.floor((overviewGridMaxWidth - overviewGridGap) / 2));
  const overviewThumbHeight = Math.round(overviewThumbWidth * 1.28);

  // 실물 책 1:1 감상 뷰어 전용 반응형 캔버스
  const isCompactViewerHeight = currentScreenHeight < 720;
  const viewerReservedH =
    Platform.OS === 'ios'
      ? isCompactViewerHeight
        ? 120
        : 155
      : isCompactViewerHeight
      ? 105
      : 135;
  const viewerMaxH = Math.max(360, currentScreenHeight - viewerReservedH);
  const viewerMaxW = Math.min(currentScreenWidth - (isCompactViewerHeight ? 16 : 24), 460);
  const viewerCanvasWidth = Math.round(Math.min(viewerMaxW, viewerMaxH / 1.4));
  const viewerCanvasHeight = Math.round(viewerCanvasWidth * 1.4);

  // 단톡방 & 가족 피드 사진 목록 추출 (주간 컬러 챌린지 메타 태깅 포함)
  const chatPhotos = useMemo<PhotobookChatPhotoItem[]>(() => {
    return extractPhotobookChatPhotos(messages as any[], {
      extractFeedReactions,
      parseColorMissionText,
      fallbackColors: {
        primary: colors.primary,
        textPrimary: colors.text.primary,
        primaryLight: colors.primaryLight,
        primaryBorder: colors.primaryBorder,
      },
    });
  }, [messages]);

  const familyWordIndexList = useMemo(() => {
    const stTexts = (Array.isArray(smallTalkArchiveList) ? smallTalkArchiveList : []).flatMap(
      (item: any) => {
        const list: string[] = [];
        if (item?.topic) list.push(String(item.topic));
        if (Array.isArray(item?.answers)) {
          item.answers.forEach((a: any) => {
            if (a?.text) list.push(String(a.text));
          });
        }
        return list;
      }
    );
    return extractFamilyWordIndex(messages || [], stTexts);
  }, [messages, smallTalkArchiveList]);

  // DB(family_points)에서 소속 가족의 실시간 포인트 직접 조회
  const [dbPoints, setDbPoints] = useState<number | null>(null);

  const fetchLatestFamilyPoints = useCallback(async () => {
    const famId = currentUserProfile?.family_id;
    if (!famId || famId === 'default-family') return;
    try {
      const { data, error } = await supabase
        .from('family_points')
        .select('points')
        .eq('family_id', famId)
        .maybeSingle();

      if (!error && data && typeof data.points === 'number') {
        setDbPoints(data.points);
      }
    } catch (e) {
      console.warn('Failed to fetch latest family points from DB:', e);
    }
  }, [currentUserProfile?.family_id]);

  useEffect(() => {
    fetchLatestFamilyPoints();
  }, [fetchLatestFamilyPoints]);

  useEffect(() => {
    if (orderModalVisible) {
      fetchLatestFamilyPoints();
    }
  }, [orderModalVisible, fetchLatestFamilyPoints]);

  const currentFamilyPoints = dbPoints !== null ? dbPoints : points || 0;
  const usedPoints = Math.min(currentFamilyPoints, PHOTOBOOK_POINT_PRICE);
  const cashDiff = Math.max(0, PHOTOBOOK_POINT_PRICE - usedPoints);
  const isFullyCovered = cashDiff === 0;

  const handleOpenOrderHistory = async () => {
    setOrderHistoryVisible(true);
    setIsLoadingOrderHistory(true);
    try {
      const famId = currentUserProfile?.family_id;
      if (famId && famId !== 'default-family') {
        const list = await fetchFamilyPhotobookOrders(famId);
        setOrderHistoryList(list);
      } else {
        setOrderHistoryList([]);
      }
    } finally {
      setIsLoadingOrderHistory(false);
    }
  };

  // 단일 1:1 페이지 포맷 지정 핸들러
  const handleSetPageFormat = useCallback(
    (newFormat: string, targetPage: number = currentPageNum) => {
      if (targetPage <= 0) return;
      const sIdx = Math.floor((targetPage - 1) / 2);
      const side = targetPage % 2 === 1 ? 'left' : 'right';
      const key = `${sIdx}_${side}`;
      const nextFormats = { ...pageFormats, [key]: newFormat };
      setPageFormats(nextFormats);
      broadcastPhotobookChange({ pageFormats: nextFormats });
    },
    [currentPageNum, pageFormats, setPageFormats, broadcastPhotobookChange]
  );

  const colorChallengePhotoItems = useMemo(
    () => chatPhotos.filter((p) => Boolean(p?.colorSpec && p?.uri)),
    [chatPhotos]
  );

  // 주간 컬러 챌린지 1~10장 합본 콜라주 목록 및 주차별 맵 (포토북 슬롯 배치·렌더링용)
  const { weeklyColorCollages, colorCollagesByWeekKey } = useMemo(() => {
    const timeline = buildFeedTimeline(messages, {
      totalMembers: Math.max(1, familyMembers.length || 1),
    });
    const archive = buildWeeklyColorArchive(timeline.posts, {
      totalMembers: Math.max(1, familyMembers.length || 1),
    });
    const entries = archive.entries.filter((e) => e.collagePhotos.length > 0);
    const byWeek: Record<string, WeeklyColorArchiveEntry> = {};
    for (const entry of entries) {
      byWeek[entry.weekKey] = entry;
    }
    return {
      weeklyColorCollages: entries,
      colorCollagesByWeekKey: byWeek,
    };
  }, [messages, familyMembers.length]);

  // 임의의 스프레드 번호에 할당된 사진 목록 반환 헬퍼
  const getSpreadPhotos = useCallback(
    (sIdx: number): string[] => {
      const custom = spreadPhotos[sIdx];
      if (custom && custom.length > 0) return custom;
      const sDef = SPREAD_DEFINITIONS[sIdx];
      if (sDef?.category === 'color_challenge') {
        const colorIdx = sIdx - 7;
        const matchedCollage = weeklyColorCollages[colorIdx];
        if (matchedCollage) {
          const collageUri = buildColorCollageUri(matchedCollage.weekKey);
          return [collageUri, collageUri, collageUri, collageUri];
        }
        const matchedColorPhoto = colorChallengePhotoItems[colorIdx];
        if (matchedColorPhoto?.uri) {
          return [
            matchedColorPhoto.uri,
            matchedColorPhoto.uri,
            matchedColorPhoto.uri,
            matchedColorPhoto.uri,
          ];
        }
      }
      if (chatPhotos.length > 0) {
        const startIdx = (sIdx * 2) % chatPhotos.length;
        return [
          chatPhotos[startIdx]?.uri,
          chatPhotos[(startIdx + 1) % chatPhotos.length]?.uri,
          chatPhotos[(startIdx + 2) % chatPhotos.length]?.uri,
          chatPhotos[(startIdx + 3) % chatPhotos.length]?.uri,
        ].filter(Boolean);
      }
      return [];
    },
    [spreadPhotos, chatPhotos, colorChallengePhotoItems, weeklyColorCollages]
  );

  // 최종 겉표지 대표 사진
  const effectiveCoverPhoto = useMemo(() => {
    if (coverPhoto) {
      if (Platform.OS === 'web' && typeof coverPhoto === 'string' && coverPhoto.startsWith('file://')) {
        if (chatPhotos && chatPhotos.length > 0) return chatPhotos[0]?.uri;
        return null;
      }
      return coverPhoto;
    }
    if (chatPhotos && chatPhotos.length > 0) return chatPhotos[0]?.uri;
    return null;
  }, [coverPhoto, chatPhotos]);

  // [Pre-flight Check] 주문 전 빈 슬롯 및 로컬 전용 사진 사전 점검
  const handleOpenOrderModalWithCheck = () => {
    runOrderPreFlightCheck({
      effectiveCoverPhoto,
      getSpreadPhotos,
      onNavigateToEmptyPage: (pageNum) => {
        if (fullViewerVisible) {
          handleGoToViewerPage(pageNum);
        } else {
          setStudioViewMode('layout');
          handleGoToPage(pageNum);
        }
      },
      onProceedToOrderModal: () => setOrderModalVisible(true),
    });
  };

  // [완성도 계산] 표지(0) + P.2~22(11개 사진 페이지) = 총 12장 채움 현황
  const photoCompletionInfo = useMemo(() => {
    const emptySlots: Array<{ label: string; pageNum: number }> = [];
    let filledCount = 0;

    if (effectiveCoverPhoto) {
      filledCount += 1;
    } else {
      emptySlots.push({ label: '표지', pageNum: 0 });
    }

    for (let sIdx = 0; sIdx <= PHOTO_SPREAD_MAX_INDEX; sIdx++) {
      const sDef = SPREAD_DEFINITIONS[sIdx];
      const sPhotos = getSpreadPhotos(sIdx);
      const rightPhoto = sPhotos[2] || sPhotos[1];
      if (rightPhoto) {
        filledCount += 1;
      } else {
        emptySlots.push({ label: `P.${sDef.rightPage}`, pageNum: sDef.rightPage });
      }
    }

    return {
      filledCount,
      totalCount: TOTAL_PHOTOBOOK_PHOTO_SLOTS,
      emptySlots,
    };
  }, [effectiveCoverPhoto, getSpreadPhotos]);

  // [원터치 자동 채우기] 가족 피드·갤러리 사진을 빈 사진 페이지에만 채움 (컬러 챌린지 스프레드 7~10은 컬러 사진 우선)
  const handleAutoFillEmptyPhotos = () => {
    if (isVolumeLocked) {
      showLockedAlert();
      return;
    }

    const colorPhotoPool = Array.from(
      new Set(
        chatPhotos
          .filter((p) => Boolean(p?.colorSpec) && typeof p?.uri === 'string' && p.uri.length > 0)
          .map((p) => p.uri)
      )
    );
    const pool = Array.from(
      new Set([
        ...customGalleryPhotos.filter((u) => typeof u === 'string' && u.length > 0),
        ...chatPhotos.map((p) => p?.uri).filter((u): u is string => typeof u === 'string' && u.length > 0),
      ])
    );

    if (pool.length === 0) {
      Alert.alert(
        '채울 사진이 없어요',
        '가족 피드나 갤러리에 등록된 사진이 아직 없습니다.\n사진 페이지를 터치해 기기 사진첩에서 먼저 사진을 올려주세요!'
      );
      return;
    }

    const usedSet = new Set<string>();
    if (coverPhoto) usedSet.add(coverPhoto);
    for (let sIdx = 0; sIdx <= PHOTO_SPREAD_MAX_INDEX; sIdx++) {
      const existing = spreadPhotos[sIdx]?.[2];
      if (existing) usedSet.add(existing);
    }

    const unusedColorPool = colorPhotoPool.filter((u) => !usedSet.has(u));
    const unusedPool = pool.filter((u) => !usedSet.has(u));
    let colorCursor = 0;
    let poolCursor = 0;
    const pickNextPhoto = (preferColor = false): string => {
      if (preferColor) {
        while (colorCursor < unusedColorPool.length) {
          const candidate = unusedColorPool[colorCursor++];
          if (!usedSet.has(candidate)) {
            usedSet.add(candidate);
            return candidate;
          }
        }
      }
      while (poolCursor < unusedPool.length) {
        const candidate = unusedPool[poolCursor++];
        if (!usedSet.has(candidate)) {
          usedSet.add(candidate);
          return candidate;
        }
      }
      const fallback = pool[poolCursor % pool.length];
      poolCursor += 1;
      return fallback;
    };

    let filledNewCount = 0;
    let nextCoverPhoto = coverPhoto;
    const nextSpreadPhotos: Record<string | number, string[]> = { ...spreadPhotos };

    if (!nextCoverPhoto) {
      nextCoverPhoto = pickNextPhoto(false);
      filledNewCount += 1;
    }

    for (let sIdx = 0; sIdx <= PHOTO_SPREAD_MAX_INDEX; sIdx++) {
      const existingArr = [...(nextSpreadPhotos[sIdx] || getSpreadPhotos(sIdx))];
      if (!existingArr[2]) {
        const isColorSpread = SPREAD_DEFINITIONS[sIdx]?.category === 'color_challenge';
        existingArr[2] = pickNextPhoto(isColorSpread);
        nextSpreadPhotos[sIdx] = existingArr;
        filledNewCount += 1;
      }
    }

    if (filledNewCount === 0) {
      Alert.alert(
        '이미 모두 채워졌어요 ✨',
        `표지와 모든 사진 페이지(${TOTAL_PHOTOBOOK_PHOTO_SLOTS}/${TOTAL_PHOTOBOOK_PHOTO_SLOTS}장)가 이미 채워져 있습니다.`
      );
      return;
    }

    setCoverPhoto(nextCoverPhoto);
    setSpreadPhotos(nextSpreadPhotos);
    broadcastPhotobookChange({
      coverPhoto: nextCoverPhoto,
      spreadPhotos: nextSpreadPhotos,
    });
    Alert.alert(
      '사진 자동 채우기 완료 ✨',
      `비어 있던 사진 페이지 ${filledNewCount}곳에 가족 사진을 채워드렸어요!\n마음에 들지 않는 페이지만 터치해 교체해 보세요.`
    );
  };

  // [피드 → 포토북 바로 담기] 피드에서 넘겨받은 사진을 가장 먼저 비어 있는 슬롯에 채우거나 교체 모달 연결
  const lastHandledFeedPhotoTokenRef = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingPhotobookPhoto?.uri || !pendingPhotobookPhoto?.token) return;
    if (lastHandledFeedPhotoTokenRef.current === pendingPhotobookPhoto.token) return;
    lastHandledFeedPhotoTokenRef.current = pendingPhotobookPhoto.token;

    if (isVolumeLocked) {
      showLockedAlert();
      onConsumePendingPhotobookPhoto?.();
      return;
    }

    const incomingUri = pendingPhotobookPhoto.uri;

    if (!coverPhoto) {
      setCoverPhoto(incomingUri);
      broadcastPhotobookChange({ coverPhoto: incomingUri });
      setStudioViewMode('layout');
      handleGoToPage(0);
      Alert.alert(
        '포토북 표지에 담았어요 ✨',
        '가족 피드 사진이 비어 있던 표지에 바로 들어갔어요.'
      );
      onConsumePendingPhotobookPhoto?.();
      return;
    }

    for (let sIdx = 0; sIdx <= PHOTO_SPREAD_MAX_INDEX; sIdx++) {
      const existingArr = [...(spreadPhotos[sIdx] || getSpreadPhotos(sIdx))];
      if (!existingArr[2]) {
        existingArr[2] = incomingUri;
        const nextSpreadPhotos = { ...spreadPhotos, [sIdx]: existingArr };
        const targetPage = SPREAD_DEFINITIONS[sIdx].rightPage;
        setSpreadPhotos(nextSpreadPhotos);
        broadcastPhotobookChange({ spreadPhotos: nextSpreadPhotos });
        setStudioViewMode('layout');
        handleGoToPage(targetPage);
        Alert.alert(
          `포토북 P.${targetPage}에 담았어요 ✨`,
          `가족 피드 사진이 비어 있던 P.${targetPage} 페이지에 바로 들어갔어요.`
        );
        onConsumePendingPhotobookPhoto?.();
        return;
      }
    }

    // 모든 사진 슬롯이 채워진 경우 → 안내 알림 후 사진 선택 모달 연결
    setStudioViewMode('layout');
    setActivePhotoSlotIndex(0);
    setPhotoPickerVisible(true);
    Alert.alert(
      '모든 사진 칸이 채워져 있어요',
      `현재 ${TOTAL_PHOTOBOOK_PHOTO_SLOTS}개 사진 페이지가 모두 채워져 있어요. 교체할 페이지를 선택하거나 사진 목록에서 바꿔 담아보세요!`
    );
    onConsumePendingPhotobookPhoto?.();
  }, [
    pendingPhotobookPhoto,
    isVolumeLocked,
    coverPhoto,
    spreadPhotos,
    getSpreadPhotos,
    setCoverPhoto,
    setSpreadPhotos,
    broadcastPhotobookChange,
    handleGoToPage,
    showLockedAlert,
    onConsumePendingPhotobookPhoto,
  ]);

  // 활성 가족 멤버 목록
  const activeFamilyList = useMemo(() => {
    if (familyMembers && familyMembers.length > 0) return familyMembers;
    if (currentUserProfile) {
      return [
        {
          id: currentUserProfile.id || 'me',
          name: currentUserProfile.name || (typeof currentUser === 'string' ? currentUser : '나'),
          role: currentUserProfile.role || '본인',
          avatar: currentUserProfile.avatar || '😊',
        },
      ];
    }
    return [];
  }, [familyMembers, currentUserProfile, currentUser]);

  // 실제 가족이 답변한 스몰톡 아카이브 목록 (최신순, 중복 제거)
  const answeredSmallTalkTopics = useMemo(() => {
    const result: Array<{
      id: string;
      date: string;
      topic: string;
      answers: Record<string, string>;
      rawAnswers?: Array<{ name: string; text: string }>;
    }> = [];
    const seenTopics = new Set<string>();

    // 1순위: 오늘의 스몰톡에 실제 답변이 있으면 최우선 반영
    if (smallTalkState?.topic && smallTalkState?.responses) {
      const respEntries = Object.entries(smallTalkState.responses).filter(
        ([, val]) => typeof val === 'string' && val.trim().length > 0
      );
      if (respEntries.length > 0) {
        const todayTopicStr = stripEmojis(
          typeof smallTalkState.topic === 'string'
            ? smallTalkState.topic
            : smallTalkState.topic.text || smallTalkState.topic.title || ''
        );
        if (todayTopicStr) {
          seenTopics.add(todayTopicStr);
          result.push({
            id: 'today',
            date: '오늘의 질문',
            topic: todayTopicStr,
            answers: smallTalkState.responses as Record<string, string>,
          });
        }
      }
    }

    // 2순위: DB 스몰톡 아카이브 중 실제 가족 답변이 1개 이상 있는 항목
    (smallTalkArchiveList || []).forEach((item: any, idx: number) => {
      if (!item || !Array.isArray(item.answers) || item.answers.length === 0) return;
      const cleanTopic = stripEmojis(item.topic || '');
      if (!cleanTopic || seenTopics.has(cleanTopic)) return;
      seenTopics.add(cleanTopic);

      const ansMap: Record<string, string> = {};
      const rawAnswers: Array<{ name: string; text: string }> = [];
      item.answers.forEach((a: any) => {
        const text = typeof a?.text === 'string' ? a.text.trim() : '';
        if (!text) return;
        if (a.profileId) ansMap[a.profileId] = text;
        if (a.name) ansMap[a.name] = text;
        if (a.id) ansMap[a.id] = text;
        rawAnswers.push({ name: a.name || a.role || '가족', text });
      });

      if (rawAnswers.length > 0) {
        result.push({
          id: item.id || `archive-${idx}`,
          date: item.date || '가족 스몰톡',
          topic: cleanTopic,
          answers: ansMap,
          rawAnswers,
        });
      }
    });

    return result;
  }, [smallTalkState, smallTalkArchiveList]);

  // 임의의 스프레드 번호에 할당된 인터뷰 질문 및 실제 가족 답변 매칭 헬퍼
  const getSpreadInterviewTopics = useCallback(
    (sIdx: number) => {
      const custom = customSpreadTopics[sIdx];
      if (custom && custom.length > 0) return custom;
      const sDef = SPREAD_DEFINITIONS[sIdx] || SPREAD_DEFINITIONS[0];
      const mIdx = sDef.monthIndex !== undefined ? sDef.monthIndex : 0;
      const monthSet =
        MONTHLY_INTERVIEW_TOPICS_PRESET[mIdx % MONTHLY_INTERVIEW_TOPICS_PRESET.length];

      // 컬러 챌린지 스프레드(P.15~22): 실제 가족 컬러 챌린지 기록(색상·주차·한 줄 메모)을 1순위로 배치
      if (sDef.category === 'color_challenge') {
        const colorIdx = sIdx - 7;
        const colorPhoto = colorChallengePhotoItems[colorIdx];
        if (colorPhoto?.colorSpec) {
          const cleanCaption = stripEmojis(
            String(colorPhoto.caption || '').replace(/^\[COLOR_MISSION:[^\]]+\]\s*/i, '')
          ).trim();
          const senderLabel = colorPhoto.sender || '가족';
          const weekMatch = String(colorPhoto.colorSpec.weekKey || '').match(/^(\d{4})-W(\d{2})$/i);
          const weekStr = weekMatch
            ? `${weekMatch[1]}년 ${parseInt(weekMatch[2], 10)}주차`
            : colorPhoto.colorSpec.weekKey;
          const colorTitle = `${weekStr} · ${colorPhoto.colorSpec.name} 컬러 챌린지`;
          const storyText =
            cleanCaption || `${colorPhoto.colorSpec.name} 빛깔이 담긴 우리 가족의 오늘을 기록했어요.`;
          return [
            {
              id: `color-${colorPhoto.id || colorIdx}`,
              date: weekStr,
              topic: colorTitle,
              answers: { [senderLabel]: storyText },
              rawAnswers: [{ name: senderLabel, text: storyText }],
            },
            monthSet[1],
            monthSet[2],
          ];
        }
      }

      // 1순위: 실제 가족이 답변한 스몰톡 문답을 스프레드 순서대로 자동 배치
      const answeredForSpread = answeredSmallTalkTopics[mIdx];
      if (answeredForSpread) {
        return [answeredForSpread, monthSet[1], monthSet[2]];
      }

      // 2순위: 답변한 스몰톡 수가 부족한 페이지는 프리셋 질문(답변 일치 시 매칭) 표시
      const enrichedMonthSet = monthSet.map((item) => {
        const cleanTopic = stripEmojis(item.topic);
        const matchedArchive = (smallTalkArchiveList || []).find(
          (a: any) => stripEmojis(a.topic) === cleanTopic
        );
        if (matchedArchive && matchedArchive.answers && matchedArchive.answers.length > 0) {
          const ansMap: Record<string, string> = {};
          matchedArchive.answers.forEach((a: any) => {
            if (a.profileId) ansMap[a.profileId] = a.text;
            if (a.name) ansMap[a.name] = a.text;
            if (a.id) ansMap[a.id] = a.text;
          });
          return { ...item, answers: ansMap };
        }
        return item;
      });

      return enrichedMonthSet;
    },
    [customSpreadTopics, answeredSmallTalkTopics, smallTalkArchiveList, colorChallengePhotoItems]
  );

  const currentInterviewTopics = useMemo(
    () => getSpreadInterviewTopics(currentSpreadIndex),
    [getSpreadInterviewTopics, currentSpreadIndex]
  );

  // 180일 온기 발자취 실제 통계 데이터 계산
  const answeredSmallTalkCount = useMemo(() => {
    if (!smallTalkArchiveList || smallTalkArchiveList.length === 0) return 0;
    return (smallTalkArchiveList as any[]).filter((item: any) => item.isAnswered).length;
  }, [smallTalkArchiveList]);

  const realMessageCount = useMemo(
    () => (Array.isArray(messages) ? messages.length : 0),
    [messages]
  );

  const realPhotoCount = useMemo(
    () => (Array.isArray(chatPhotos) ? chatPhotos.length : 0),
    [chatPhotos]
  );

  const petLevelText = useMemo(
    () => (petCharacter && petCharacter.level ? `Lv. ${petCharacter.level}` : 'Lv. 1'),
    [petCharacter]
  );

  const bestSmallTalkList = useMemo(() => {
    if (!smallTalkArchiveList || smallTalkArchiveList.length === 0) return [];
    const answered = (smallTalkArchiveList as any[]).filter(
      (item: any) => item.isAnswered && Array.isArray(item.answers) && item.answers.length > 0
    );
    if (answered.length > 0) return answered.slice(0, 2);
    return (smallTalkArchiveList as any[]).slice(0, 2);
  }, [smallTalkArchiveList]);

  // 모달 오픈 가드 핸들러 (발간 잠금 권차 체크 포함)
  const handleOpenEditTitleModal = useCallback(() => {
    if (isVolumeLocked) {
      showLockedAlert();
      return;
    }
    setEditTitleModalVisible(true);
  }, [isVolumeLocked, showLockedAlert]);

  const handleOpenTopicPicker = useCallback(
    (slotIdx: number = 0) => {
      if (isVolumeLocked) {
        showLockedAlert();
        return;
      }
      setSelectedTopicSlot(slotIdx);
      setTopicPickerModalVisible(true);
    },
    [isVolumeLocked, showLockedAlert]
  );

  const handleOpenAiEssayModal = useCallback(
    (type: string) => {
      if (isVolumeLocked) {
        showLockedAlert();
        return;
      }
      setTargetEssayType(type);
      setAiEssayModalVisible(true);
    },
    [isVolumeLocked, showLockedAlert]
  );

  const handleOpenPhotoPicker = useCallback(
    (slotIdx: number | 'cover') => {
      if (isVolumeLocked) {
        showLockedAlert();
        return;
      }
      setActivePhotoSlotIndex(slotIdx);
      setPhotoPickerVisible(true);
    },
    [isVolumeLocked, showLockedAlert]
  );

  // =========================================================
  // 📘 겉표지 렌더러 (storybook, classic, full, minimal)
  // =========================================================
  const renderCoverPage = (isFull = false, isViewer = false) => {
    const isCompactCanvas = !isViewer && a5CanvasHeight < 410;
    const isCompactViewer = isViewer && isCompactViewerHeight;

    const photoBoxWidth = isViewer
      ? isCompactViewer
        ? 135
        : 165
      : isFull
      ? isCompactCanvas
        ? 105
        : 130
      : 90;
    const photoBoxHeight = isViewer
      ? isCompactViewer
        ? 145
        : 180
      : isFull
      ? isCompactCanvas
        ? 115
        : 145
      : 100;

    return (
      <View style={[styles.coverPageContent, { backgroundColor: currentTheme.bg }]}>
        <View style={[styles.coverSpineBand, { backgroundColor: currentTheme.accent }]} />

        <View style={[styles.coverInnerSurface, { padding: 0, paddingVertical: 0 }]}>
          <StorybookCoverView
            volumeNumber={currentVolumeSeqNum}
            bookTitle={bookTitle}
            coverSignature={coverSignature}
            effectiveCoverPhoto={effectiveCoverPhoto}
            colorCollagesByWeekKey={colorCollagesByWeekKey}
            theme={currentTheme}
            fontStyle={fontStyle}
            fontScale={fontScale}
            isViewer={isViewer}
            isFull={isFull}
            isCompact={isCompactCanvas || isCompactViewer}
            onPressTitle={handleOpenEditTitleModal}
            onPressPhoto={() => handleOpenPhotoPicker('cover')}
          />
        </View>
      </View>
    );
  };

  // =========================================================
  // 📖 통합 페이지 렌더러 (3대 포맷 & 폰트/크기 완벽 반영)
  // =========================================================
  const renderPage = (sIdx: number, side: 'left' | 'right', isFull = false, isViewer = false) => {
    if (sIdx === -1) {
      return renderCoverPage(isFull, isViewer);
    }

    const sDef = SPREAD_DEFINITIONS[sIdx] || SPREAD_DEFINITIONS[0];
    const pageNum = side === 'left' ? sDef.leftPage : sDef.rightPage;
    const format: string = getPageFormat(sIdx, side);
    const sPhotos = getSpreadPhotos(sIdx);
    const sTopics = getSpreadInterviewTopics(sIdx);
    const sCaption = spreadCaptions[sIdx];
    const pageLayoutKey = `${sIdx}_${side}`;
    const isSplit = (spreadLayouts[pageLayoutKey] ?? spreadLayouts[sIdx]) === 'wide';

    // 1. 특수 프롤로그 (P.1)
    if (sDef.category === 'prologue' && side === 'left' && format === 'smalltalk') {
      if (isStorybookMode) {
        return (
          <StorybookProloguePage
            volumeNumber={currentVolumeSeqNum}
            bookTitle={bookTitle}
            prologueEssay={prologueEssay}
            pageNum={pageNum}
            theme={currentTheme}
            fontStyle={fontStyle}
            fontScale={fontScale}
            isViewer={isViewer}
            isFull={isFull}
            isCompact={(isViewer && isCompactViewerHeight) || isSmallScreen}
            onPressEditTitle={handleOpenEditTitleModal}
            onPressEditPrologue={() => handleOpenAiEssayModal('prologue')}
          />
        );
      }
      return (
        <View style={styles.prologuePageContent}>
          <Text style={[styles.chapterKicker, { color: currentTheme.accent, ...fontStyle }]}>PROLOGUE</Text>
          <Text
            style={[styles.bookMainHeading, { color: currentTheme.text, ...fontStyle, fontSize: Math.round((isViewer ? 20 : isFull ? 18 : 14) * fontScale), lineHeight: Math.round((isViewer ? 28 : isFull ? 24 : 18) * fontScale) }]}
            numberOfLines={2}
          >
            {bookTitle}
          </Text>
          <Text
            style={[styles.bookSubHeading, { color: currentTheme.accent, ...fontStyle, fontSize: Math.round((isViewer ? 13 : isFull ? 12 : 10) * fontScale), marginBottom: isViewer ? 14 : 8 }]}
            numberOfLines={1}
          >
            {bookSubtitle}
          </Text>

          <View style={[styles.prologueParagraphBox, isViewer && { flex: 1, justifyContent: 'center' }]}>
            <Text style={[styles.prologueBodyText, { color: currentTheme.text, ...fontStyle, fontSize: Math.round((isViewer ? 13 : isFull ? 11.5 : 9.5) * fontScale), lineHeight: Math.round((isViewer ? 22 : isFull ? 17 : 14) * fontScale) }]}>
              {prologueEssay}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
            <TouchableOpacity
              style={styles.editTitleMiniBtn}
              onPress={handleOpenEditTitleModal}
              activeOpacity={0.7}
            >
              <Edit3 size={11} color="#78716C" style={{ marginRight: 4 }} />
              <Text style={styles.editTitleMiniBtnText}>제목 편집</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.editTitleMiniBtn, { backgroundColor: '#FFF5F2', borderColor: '#FFD5CC' }]}
              onPress={() => handleOpenAiEssayModal('prologue')}
              activeOpacity={0.7}
            >
              <Sparkles size={11} color="#FF6B47" style={{ marginRight: 4 }} />
              <Text style={[styles.editTitleMiniBtnText, { color: '#FF6B47', fontWeight: '800' }]}>AI 프롤로그 집필</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.pageNumberFootnote}>- {pageNum} -</Text>
        </View>
      );
    }

    // 2. 특수 통계 & 180문답 리포트 페이지 (P.15)
    if (sDef.category === 'epilogue' && side === 'left' && format === 'smalltalk') {
      if (isStorybookMode) {
        return (
          <StorybookWordIndexPage
            volumeNumber={currentVolumeSeqNum}
            words={familyWordIndexList}
            pageNum={pageNum}
            messageCount={realMessageCount}
            smallTalkCount={answeredSmallTalkCount}
            photoCount={realPhotoCount}
            theme={currentTheme}
            fontStyle={fontStyle}
            fontScale={fontScale}
            isViewer={isViewer}
            isFull={isFull}
          />
        );
      }
      return (
        <View style={styles.statsPageContent}>
          <Text style={[styles.statsPageHeading, { color: currentTheme.accent, ...fontStyle }]}>180-DAY MEMORY METRICS</Text>
          <Text style={[styles.statsPageSub, { color: currentTheme.text, ...fontStyle, fontSize: Math.round((isViewer ? 15 : isFull ? 13 : 11.5) * fontScale), marginBottom: isViewer ? 10 : 6 }]}>
            우리 가족의 180일 온기 발자취
          </Text>

          <View style={styles.metricGrid}>
            <View style={[styles.metricBox, isSmallScreen && { padding: 4 }, isViewer && { paddingVertical: 10 }]}>
              <Text style={[styles.metricBigNum, { color: '#FF6B47', fontSize: isViewer ? 20 : 15 }]}>{answeredSmallTalkCount}</Text>
              <Text style={[styles.metricLabel, isViewer && { fontSize: 11 }]}>스몰톡 문답</Text>
            </View>
            <View style={[styles.metricBox, isSmallScreen && { padding: 4 }, isViewer && { paddingVertical: 10 }]}>
              <Text style={[styles.metricBigNum, { color: '#3B82F6', fontSize: isViewer ? 20 : 15 }]}>{realPhotoCount}</Text>
              <Text style={[styles.metricLabel, isViewer && { fontSize: 11 }]}>함께한 사진</Text>
            </View>
            <View style={[styles.metricBox, isSmallScreen && { padding: 4 }, isViewer && { paddingVertical: 10 }]}>
              <Text style={[styles.metricBigNum, { color: '#10B981', fontSize: isViewer ? 20 : 15 }]}>{realMessageCount.toLocaleString()}</Text>
              <Text style={[styles.metricLabel, isViewer && { fontSize: 11 }]}>나눈 메시지</Text>
            </View>
            <View style={[styles.metricBox, isSmallScreen && { padding: 4 }, isViewer && { paddingVertical: 10 }]}>
              <Text style={[styles.metricBigNum, { color: '#8B5CF6', fontSize: isViewer ? 20 : 15 }]}>{petLevelText}</Text>
              <Text style={[styles.metricLabel, isViewer && { fontSize: 11 }]}>반려몽 성장</Text>
            </View>
          </View>

          <View style={[styles.statsBestSection, isSmallScreen && { marginTop: 4, marginBottom: 4 }]}>
            <View style={styles.statsBestHeader}>
              <Award size={12} color="#FF6B47" style={{ marginRight: 4 }} />
              <Text style={styles.statsBestTitle}>가족 베스트 문답 하이라이트</Text>
            </View>
            {bestSmallTalkList.length > 0 ? (
              bestSmallTalkList.map((bItem: any, bIdx: number) => (
                <View key={bItem.id || bIdx} style={[styles.statsBestCard, isSmallScreen && { padding: 5, marginBottom: 3 }]}>
                  <Text style={styles.statsBestCardTopic} numberOfLines={1}>
                    Q. {bItem.topic}
                  </Text>
                  {Array.isArray(bItem.answers) && bItem.answers.length > 0 ? (
                    <Text style={styles.statsBestCardAnswer} numberOfLines={1}>
                      💬 {bItem.answers[0]?.text ? `"${bItem.answers[0].text}"` : `${bItem.answers.length}명의 답변`}
                    </Text>
                  ) : (
                    <Text style={[styles.statsBestCardAnswer, { color: '#A8A29E' }]} numberOfLines={1}>
                      가족의 진솔한 마음이 담긴 질문
                    </Text>
                  )}
                </View>
              ))
            ) : (
              <View style={styles.statsBestCard}>
                <Text style={styles.statsBestCardTopic} numberOfLines={1}>
                  Q. 우리 가족에게 가장 힘이 되는 순간은?
                </Text>
                <Text style={styles.statsBestCardAnswer} numberOfLines={1}>
                  가족과 함께 따뜻한 일상을 채워보세요.
                </Text>
              </View>
            )}
          </View>

          <TouchableOpacity
            style={[styles.statsQrBanner, isSmallScreen && { padding: 6, marginVertical: 4 }]}
            onPress={() => setAppendixModalVisible(true)}
            activeOpacity={0.8}
          >
            <View style={styles.statsQrIconBox}>
              <QrCode size={isViewer ? 20 : 16} color="#FF6B47" />
            </View>
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={styles.statsQrTitle}>180문답 디지털 아카이브</Text>
              <Text style={styles.statsQrSub} numberOfLines={1}>
                스마트폰으로 스캔하여 180개 전수 문답을 언제든 열람하세요
              </Text>
            </View>
            <BookOpen size={13} color="#FF6B47" />
          </TouchableOpacity>

          <Text style={styles.pageNumberFootnote}>- {pageNum} -</Text>
        </View>
      );
    }

    // 3. 특수 에필로그 (P.16)
    if (sDef.category === 'epilogue' && side === 'right' && format === 'smalltalk') {
      if (isStorybookMode) {
        const famNamesStr = activeFamilyList.map((m) => m.name || m.role).filter(Boolean).join(', ');
        return (
          <StorybookEpiloguePage
            volumeNumber={currentVolumeSeqNum}
            bookTitle={bookTitle}
            epilogueEssay={epilogueEssay}
            familyNames={famNamesStr}
            pageNum={pageNum}
            theme={currentTheme}
            fontStyle={fontStyle}
            fontScale={fontScale}
            isViewer={isViewer}
            isFull={isFull}
            isCompact={(isViewer && isCompactViewerHeight) || isSmallScreen}
            onPressEditEpilogue={() => handleOpenAiEssayModal('epilogue')}
          />
        );
      }
      return (
        <View style={styles.epiloguePageContent}>
          <Text style={[styles.chapterKicker, { color: currentTheme.accent, ...fontStyle }]}>EPILOGUE</Text>
          <Text style={[styles.epilogueTitle, { color: currentTheme.text, ...fontStyle, fontSize: Math.round((isViewer ? 18 : isFull ? 15 : 12) * fontScale) }]}>
            끝나지 않을 우리들의 이야기
          </Text>
          <Text style={[styles.epilogueBody, { color: themeSubBodyColor, ...fontStyle, fontSize: Math.round((isViewer ? 12.5 : isFull ? 11 : 9.5) * fontScale), lineHeight: Math.round((isViewer ? 20 : isFull ? 16 : 13) * fontScale) }]}>
            {epilogueEssay}
          </Text>

          <TouchableOpacity
            style={[styles.editTitleMiniBtn, { backgroundColor: '#FFF5F2', borderColor: '#FFD5CC', alignSelf: 'flex-start', marginVertical: 6 }]}
            onPress={() => handleOpenAiEssayModal('epilogue')}
            activeOpacity={0.7}
          >
            <Sparkles size={11} color="#FF6B47" style={{ marginRight: 4 }} />
            <Text style={[styles.editTitleMiniBtnText, { color: '#FF6B47', fontWeight: '800' }]}>AI 에필로그 집필</Text>
          </TouchableOpacity>

          <View style={styles.colophonBox}>
            <Text style={styles.colophonText}>기록 기간: 180일간의 발자취</Text>
            <Text style={styles.colophonText}>판형: 150×210mm A5 세로형 {TOTAL_PHOTOBOOK_PAGES}P 하드커버 양장제본</Text>
          </View>
          <Text style={styles.pageNumberFootnote}>- {pageNum} -</Text>
        </View>
      );
    }

    // 4. [포맷 1: 사진 전용 (Photo Focus)]
    if (format === 'photo') {
      const primarySlotIndex = side === 'left' ? 0 : 2;
      const secondarySlotIndex = side === 'left' ? 1 : 3;
      const primaryPhotoUri = side === 'right' ? sPhotos[2] || sPhotos[1] : sPhotos[0];
      const secondaryPhotoUri = sPhotos[secondarySlotIndex];
      return (
        <View style={{ flex: 1 }}>
          {isSplit ? (
            <View style={styles.multiSlotContainer}>
              <TouchableOpacity
                style={styles.halfSlotTop}
                onPress={() => {
                  setCurrentPageNum(pageNum);
                  handleOpenPhotoPicker(primarySlotIndex);
                }}
                activeOpacity={0.85}
              >
                {primaryPhotoUri ? (
                  <PhotobookPhotoContent
                    uri={primaryPhotoUri}
                    style={styles.slotImageFull}
                    colorCollagesByWeekKey={colorCollagesByWeekKey}
                  />
                ) : (
                  <View style={styles.emptySlotPlaceholder}><Camera size={18} color="#A8A29E" /></View>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.halfSlotBottom}
                onPress={() => {
                  setCurrentPageNum(pageNum);
                  handleOpenPhotoPicker(secondarySlotIndex);
                }}
                activeOpacity={0.85}
              >
                {secondaryPhotoUri ? (
                  <PhotobookPhotoContent
                    uri={secondaryPhotoUri}
                    style={styles.slotImageFull}
                    colorCollagesByWeekKey={colorCollagesByWeekKey}
                  />
                ) : (
                  <View style={styles.emptySlotPlaceholder}><Camera size={18} color="#A8A29E" /></View>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.photoCanvasSlot}
              onPress={() => {
                setCurrentPageNum(pageNum);
                handleOpenPhotoPicker(primarySlotIndex);
              }}
              activeOpacity={0.85}
            >
              {primaryPhotoUri ? (
                <PhotobookPhotoContent
                  uri={primaryPhotoUri}
                  style={styles.slotImageFull}
                  colorCollagesByWeekKey={colorCollagesByWeekKey}
                />
              ) : (
                <View style={styles.emptySlotPlaceholder}>
                  <Camera size={26} color="#A8A29E" />
                  <Text style={[styles.emptySlotText, isSmallScreen && { fontSize: 10 }]}>터치하여 사진 교체</Text>
                </View>
              )}
              {!isViewer && !isStorybookMode && (
                <View style={styles.slotEditBadge}>
                  <Text style={styles.slotEditBadgeText}>P.{pageNum} 📸</Text>
                </View>
              )}
            </TouchableOpacity>
          )}

          {!isStorybookMode && <Text style={styles.pageNumberFootnote}>- {pageNum} -</Text>}
          <BookGutterShadow side={side} />
        </View>
      );
    }

    // 5. [포맷 2: 스몰톡 전용 (SmallTalk Narrative)]
    if (format === 'smalltalk') {
      const familyCount = activeFamilyList.length;
      const displayTopics = sTopics.slice(0, 3);
      const maxMembersPerQuestion = Math.max(3, Math.min(5, familyCount));

      const isCompactViewer = isViewer && isCompactViewerHeight;
      const qFontSize = isCompactViewer ? 10.2 : isViewer ? 12 : isFull ? 10 : 9.2;
      const qLineHeight = isCompactViewer ? 14 : isViewer ? 17 : isFull ? 14.5 : 13;
      const aFontSize = isCompactViewer ? 9.2 : isViewer ? 11 : isFull ? 9 : 8.3;
      const aLineHeight = isCompactViewer ? 13 : isViewer ? 16 : isFull ? 13 : 11.8;
      const articlePadV = isCompactViewer ? 3.5 : isViewer ? 7 : 5;
      const articleMarginB = isCompactViewer ? 3 : isViewer ? 8 : 6;

      if (isStorybookMode) {
        const firstTopic = displayTopics[0];
        const matchedFromMembers = firstTopic
          ? activeFamilyList
              .map((m: any) => {
                const ansText =
                  (m.id && firstTopic.answers?.[m.id]) ||
                  (m.profileId && firstTopic.answers?.[m.profileId]) ||
                  (m.name && firstTopic.answers?.[m.name]) ||
                  m.answer ||
                  '';
                return ansText
                  ? { speaker: m.name || m.role || '가족', text: String(ansText).trim() }
                  : null;
              })
              .filter((x): x is { speaker: string; text: string } => Boolean(x))
          : [];
        const speakerLines: Array<{ speaker: string; text: string }> =
          matchedFromMembers.length > 0
            ? matchedFromMembers
            : Array.isArray(firstTopic?.rawAnswers)
              ? firstTopic.rawAnswers.map((a: { name: string; text: string }) => ({
                  speaker: a.name || '가족',
                  text: String(a.text).trim(),
                }))
              : [];

        const pageRawTexts = [
          firstTopic?.topic || '',
          sCaption || '',
          ...speakerLines.map((s) => s.text),
        ];
        const pageKeywords = extractFamilyWordIndex([], pageRawTexts).slice(0, 3);

        return (
          <StorybookTextPage
            chapterNumber={String(sIdx).padStart(2, '0')}
            pageNum={pageNum}
            topicQuestion={firstTopic?.topic}
            speakerLines={speakerLines}
            customStoryLines={sCaption}
            pageKeywords={pageKeywords}
            theme={currentTheme}
            fontStyle={fontStyle}
            fontScale={fontScale}
            isViewer={isViewer}
            isFull={isFull}
            isCompact={isCompactViewer || isSmallScreen}
            onPressChangeTopic={() => {
              setCurrentPageNum(pageNum);
              handleOpenTopicPicker(0);
            }}
            onPressEditText={() => {
              setCurrentPageNum(pageNum);
              handleOpenAiEssayModal(`spread_${sIdx}`);
            }}
          />
        );
      }

      return (
        <View style={styles.bookInterviewPageContainer}>
          <ScrollView
            style={styles.bookInterviewScroll}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between' }}
            showsVerticalScrollIndicator={false}
          >
            {displayTopics.map((item: any, qIdx: number) => (
              <TouchableOpacity
                key={item.id || qIdx}
                style={[
                  styles.bookQnAArticle,
                  {
                    marginBottom: qIdx === displayTopics.length - 1 ? 1 : articleMarginB,
                    paddingVertical: articlePadV,
                    paddingHorizontal: isCompactViewer ? 5 : isViewer ? 8 : 6,
                  },
                ]}
                onPress={() => {
                  setCurrentPageNum(pageNum);
                  handleOpenTopicPicker(qIdx);
                }}
                activeOpacity={0.78}
              >
                <View style={styles.bookQuestionRow}>
                  <View style={styles.bookQuestionHeaderLeft}>
                    <Text style={[styles.bookQuestionPrefix, { color: currentTheme.accent, ...fontStyle, fontSize: isCompactViewer ? 10.5 : isViewer ? 12.5 : 10 }]}>
                      Q{qIdx + 1}.
                    </Text>
                    <Text
                      style={[
                        styles.bookQuestionSentence,
                        {
                          color: currentTheme.text,
                          ...fontStyle,
                          fontSize: Math.round(qFontSize * fontScale),
                          lineHeight: Math.round(qLineHeight * fontScale),
                        },
                      ]}
                      numberOfLines={3}
                    >
                      "{item.topic}"
                    </Text>
                  </View>
                  <View style={styles.bookQnaEditBadge}>
                    <RotateCcw size={8} color="#FF6B47" style={{ marginRight: 2 }} />
                    <Text style={styles.bookQnaEditBadgeText}>교체</Text>
                  </View>
                </View>

                <View style={[styles.bookAnswersEditorialBox, isCompactViewer && { gap: 1.5, paddingTop: 2 }]}>
                  {activeFamilyList.length === 0 ? (
                    <Text style={[styles.bookAnswerQuotes, { color: themeMutedColor, ...fontStyle, fontSize: Math.round(aFontSize * fontScale), fontStyle: 'italic', paddingVertical: 4 }]}>
                      가족 구성원을 등록하여 함께 답변을 남겨보세요.
                    </Text>
                  ) : (
                    (() => {
                      const memberAnswers = activeFamilyList
                        .slice(0, maxMembersPerQuestion)
                        .map((m: any) => ({
                          member: m,
                          ansText:
                            (m.id && item.answers?.[m.id]) ||
                            (m.profileId && item.answers?.[m.profileId]) ||
                            (m.name && item.answers?.[m.name]) ||
                            m.answer ||
                            '',
                        }));
                      const answeredOnly = memberAnswers.filter((x) => Boolean(x.ansText));
                      if (answeredOnly.length === 0) {
                        return (
                          <Text style={[styles.bookAnswerQuotes, { color: themeMutedColor, ...fontStyle, fontSize: Math.round(aFontSize * fontScale), fontStyle: 'italic', paddingVertical: 2 }]}>
                            터치하여 가족이 답변한 문답으로 교체해 보세요.
                          </Text>
                        );
                      }
                      return answeredOnly.map(({ member: m, ansText }) => (
                        <View key={m.id || m.profileId || m.name} style={[styles.bookAnswerParagraph, isViewer && { marginVertical: isCompactViewer ? 1 : 2.5 }]}>
                          <Text style={[styles.bookSpeakerLabel, { color: currentTheme.accent, ...fontStyle, fontSize: isCompactViewer ? 9.5 : isViewer ? 11 : 9.5 }]}>
                            {m.name || m.role}
                          </Text>
                          <Text
                            style={[
                              styles.bookAnswerQuotes,
                              {
                                color: themeBodyColor,
                                ...fontStyle,
                                fontSize: Math.round(aFontSize * fontScale),
                                lineHeight: Math.round(aLineHeight * fontScale),
                                fontStyle: 'normal',
                              },
                            ]}
                            numberOfLines={2}
                          >
                            "{ansText}"
                          </Text>
                        </View>
                      ));
                    })()
                  )}
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={[styles.pageNumberFootnote, isCompactViewer && { marginTop: 1, fontSize: 8.5 }]}>- {pageNum} -</Text>
        </View>
      );
    }

    // 6. [포맷 3: 사진 + 스몰톡 (Hybrid Memory)]
    const photoSlotIndex = side === 'left' ? 0 : 2;
    const hybridPhotoUri = side === 'right' ? sPhotos[2] || sPhotos[1] : sPhotos[0];
    const coreTopic = sTopics[0] || { topic: '우리 가족에게 가장 힘이 되는 순간은?', answers: {} };
    return (
      <View style={styles.hybridPageContent}>
        <TouchableOpacity
          style={styles.hybridPhotoSlot}
          onPress={() => {
            setCurrentPageNum(pageNum);
            handleOpenPhotoPicker(photoSlotIndex);
          }}
          activeOpacity={0.85}
        >
          {hybridPhotoUri ? (
            <PhotobookPhotoContent
              uri={hybridPhotoUri}
              style={styles.slotImageFull}
              colorCollagesByWeekKey={colorCollagesByWeekKey}
            />
          ) : (
            <View style={styles.emptySlotPlaceholder}>
              <Camera size={22} color="#A8A29E" />
              <Text style={[styles.emptySlotText, { fontSize: 9.5 }]}>사진 터치</Text>
            </View>
          )}
          <View style={styles.slotEditBadge}>
            <Text style={styles.slotEditBadgeText}>P.{pageNum} 📸</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.hybridTalkBox}
          onPress={() => {
            setCurrentPageNum(pageNum);
            handleOpenTopicPicker(0);
          }}
          activeOpacity={0.8}
        >
          <View style={styles.hybridTalkHeader}>
            <Text style={[styles.hybridTopicText, { ...fontStyle, fontSize: Math.round((isViewer ? 12 : 10.5) * fontScale), color: currentTheme.text, flex: 1, marginRight: 4 }]} numberOfLines={1}>
              ❝ {coreTopic.topic} ❞
            </Text>
            <View style={styles.bookQnaEditBadge}>
              <RotateCcw size={7.5} color="#FF6B47" style={{ marginRight: 2 }} />
              <Text style={styles.bookQnaEditBadgeText}>교체</Text>
            </View>
          </View>
          <View style={styles.hybridAnswersList}>
            {activeFamilyList.length === 0 ? (
              <Text style={{ fontSize: 9, color: themeMutedColor, fontStyle: 'italic', paddingVertical: 2 }}>가족 구성원 답변 대기 중</Text>
            ) : (
              (() => {
                const answeredHybrid = activeFamilyList
                  .map((m: any) => ({
                    member: m,
                    ans:
                      (m.id && coreTopic.answers?.[m.id]) ||
                      (m.profileId && coreTopic.answers?.[m.profileId]) ||
                      (m.name && coreTopic.answers?.[m.name]) ||
                      m.answer ||
                      '',
                  }))
                  .filter((x) => Boolean(x.ans))
                  .slice(0, 2);

                if (answeredHybrid.length === 0) {
                  return (
                    <Text style={{ fontSize: 9, color: themeMutedColor, fontStyle: 'italic', paddingVertical: 2 }}>
                      터치하여 답변이 담긴 스몰톡으로 교체해 보세요.
                    </Text>
                  );
                }

                return answeredHybrid.map(({ member: m, ans }) => (
                  <View key={m.id || m.profileId || m.name} style={styles.hybridAnsRow}>
                    <Text style={[styles.hybridAnsAuthor, { ...fontStyle, fontSize: Math.round((isViewer ? 10.5 : 9) * fontScale), color: currentTheme.accent }]}>
                      {m.name || m.role}
                    </Text>
                    <Text
                      style={[
                        styles.hybridAnsText,
                        {
                          ...fontStyle,
                          fontSize: Math.round((isViewer ? 10.5 : 9) * fontScale),
                          color: themeSubBodyColor,
                          fontStyle: 'normal',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      "{ans}"
                    </Text>
                  </View>
                ));
              })()
            )}
          </View>
        </TouchableOpacity>
        <Text style={styles.pageNumberFootnote}>- {pageNum} -</Text>
      </View>
    );
  };

  // 공용 모달 Props (메인 화면 모달 & 전체화면 뷰어 인-뷰어 오버레이 양쪽에서 100% 동일 동작)
  const editorModalsCommonProps = {
    effectiveFamilyId,
    setPhotoPickerVisible,
    activePhotoSlotIndex,
    currentSpreadIndex,
    customGalleryPhotos,
    setCustomGalleryPhotos,
    chatPhotos,
    weeklyColorCollages,
    spreadPhotos,
    setSpreadPhotos,
    setCoverPhoto,
    getSpreadPhotos,
    setVolumePickerModalVisible,
    volumeList,
    selectedVolume,
    orderedVolumeIds,
    handleSwitchVolume,
    handleAddNewVolume,
    setEditTitleModalVisible,
    coverStyle,
    bookTitle,
    setBookTitle,
    bookSubtitle,
    setBookSubtitle,
    coverSignature,
    setCoverSignature,
    setAiEssayModalVisible,
    targetEssayType,
    prologueEssay,
    setPrologueEssay,
    epilogueEssay,
    setEpilogueEssay,
    spreadCaptions,
    setSpreadCaptions,
    isStorybookMode,
    activeFamilyList,
    setTopicPickerModalVisible,
    selectedTopicSlot,
    setSelectedTopicSlot,
    currentPageNum,
    activeSingleSide,
    getPageFormat,
    handleSetPageFormat,
    currentInterviewTopics,
    customSpreadTopics,
    setCustomSpreadTopics,
    smallTalkArchiveList,
    setAppendixModalVisible,
    answeredSmallTalkCount,
    broadcastPhotobookChange,
  };

  const orderModalCommonProps = {
    onClose: () => setOrderModalVisible(false),
    currentUserProfile,
    currentUserName,
    currentFamilyPoints,
    selectedVolume,
    currentVolObj,
    bookTitle,
    bookSubtitle,
    effectiveCoverPhoto,
    coverSignature,
    coverStyle,
    selectedThemeId,
    bookFontFamily,
    bookFontSize,
    spreadPhotos,
    spreadLayouts,
    pageFormats,
    spreadCaptions,
    customSpreadTopics,
    prologueEssay,
    epilogueEssay,
    chatPhotos,
    smallTalkState,
    smallTalkArchiveList,
    activeFamilyList,
    getPageFormat,
    getSpreadPhotos,
    getSpreadInterviewTopics,
    onDeductPoints,
    onSyncPointsBalance,
    onPointsDeducted: (deducted: number, exactNewBalance?: number) =>
      setDbPoints((prev) =>
        typeof exactNewBalance === 'number'
          ? exactNewBalance
          : prev !== null
          ? Math.max(0, prev - deducted)
          : null
      ),
    onSendOrderNotice,
    onVolumeOrdered: markVolumeOrderedAndBroadcastLock,
    onStartNextVolume: handleStartNextVolume,
  };

  const handleFullViewerBackPress = () => {
    if (photoPickerVisible) setPhotoPickerVisible(false);
    else if (topicPickerModalVisible) setTopicPickerModalVisible(false);
    else if (editTitleModalVisible) setEditTitleModalVisible(false);
    else if (aiEssayModalVisible) setAiEssayModalVisible(false);
    else if (orderModalVisible) setOrderModalVisible(false);
    else if (appendixModalVisible) setAppendixModalVisible(false);
    else setFullViewerVisible(false);
  };

  // =========================================================
  // 🗂️ 전체 보기 2열 그리드 썸네일 카드 렌더러 (탭 시 즉시 편집 이동)
  // =========================================================
  const renderOverviewThumbnail = (
    pageNum: number,
    sIdx: number,
    side: 'left' | 'right' | 'cover'
  ) => {
    const isActive = currentPageNum === pageNum;
    const label = pageNum === 0 ? '겉표지' : `P.${pageNum}`;

    if (pageNum === 0 || side === 'cover') {
      return (
        <TouchableOpacity
          key="overview-cover"
          style={[
            styles.overviewThumbCard,
            {
              width: overviewThumbWidth,
              height: overviewThumbHeight,
              backgroundColor: currentTheme.bg,
              borderColor: isActive ? colors.primary : currentTheme.border,
            },
            isActive && styles.overviewThumbCardActive,
          ]}
          onPress={() => handleSelectOverviewPage(0)}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="겉표지 편집으로 이동"
        >
          <View style={[styles.coverSpineBand, { width: 8, backgroundColor: currentTheme.accent }]} />
          <View style={[styles.overviewThumbTopRow, { left: 13 }]}>
            <View style={[styles.overviewThumbBadge, isActive && styles.overviewThumbBadgeActive]}>
              <Text style={styles.overviewThumbBadgeText}>{label}</Text>
            </View>
            {isActive && (
              <View style={styles.overviewThumbEditPill}>
                <Text style={styles.overviewThumbEditPillText}>현재</Text>
              </View>
            )}
          </View>
          <View style={[styles.overviewThumbCoverInner, { paddingLeft: 14 }]}>
            <View style={styles.overviewThumbCoverPhotoBox}>
              {effectiveCoverPhoto ? (
                <PhotobookPhotoContent
                  uri={effectiveCoverPhoto}
                  style={styles.overviewThumbPhoto}
                  colorCollagesByWeekKey={colorCollagesByWeekKey}
                  compact
                />
              ) : (
                <Camera size={22} color="#A8A29E" />
              )}
            </View>
            <View style={{ alignItems: 'center', width: '100%' }}>
              <Text
                style={[styles.overviewThumbTitle, { color: currentTheme.text, textAlign: 'center', marginBottom: 2 }]}
                numberOfLines={2}
              >
                {bookTitle}
              </Text>
              <Text style={[styles.overviewThumbFootHint, { marginTop: 0 }]} numberOfLines={1}>
                Vol. {currentVolumeSeqNum}
              </Text>
            </View>
          </View>
        </TouchableOpacity>
      );
    }

    const sDef = SPREAD_DEFINITIONS[sIdx] || SPREAD_DEFINITIONS[0];
    const format = getPageFormat(sIdx, side);
    const sPhotos = getSpreadPhotos(sIdx);
    const sTopics = getSpreadInterviewTopics(sIdx);
    const sCaption = spreadCaptions[sIdx];

    const isPhotoPage = format === 'photo';
    const photoUri = side === 'right' ? sPhotos[2] || sPhotos[1] : sPhotos[0];

    let kicker = '이야기';
    let title = '';
    let excerpt = '';

    if (sDef.category === 'prologue' && side === 'left') {
      kicker = 'PROLOGUE';
      title = bookTitle;
      excerpt = prologueEssay;
    } else if (sDef.category === 'epilogue' && side === 'left') {
      kicker = 'WORD INDEX';
      title = '우리 가족 낱말 사전';
      excerpt =
        familyWordIndexList.length > 0
          ? familyWordIndexList
              .slice(0, 5)
              .map((w: any) => `#${typeof w === 'string' ? w : w?.word || ''}`)
              .filter((w) => w.length > 1)
              .join(' ')
          : `메시지 ${realMessageCount} · 문답 ${answeredSmallTalkCount} · 사진 ${realPhotoCount}`;
    } else if (sDef.category === 'epilogue' && side === 'right') {
      kicker = 'EPILOGUE';
      title = '끝나지 않을 이야기';
      excerpt = epilogueEssay;
    } else if (!isPhotoPage) {
      kicker = `CHAPTER ${String(sIdx).padStart(2, '0')}`;
      title = sTopics[0]?.topic || '우리 가족 스몰톡';
      excerpt = sCaption || '가족의 답변과 이야기가 담긴 페이지입니다.';
    }

    return (
      <TouchableOpacity
        key={`overview-p-${pageNum}`}
        style={[
          styles.overviewThumbCard,
          {
            width: overviewThumbWidth,
            height: overviewThumbHeight,
            backgroundColor: currentTheme.bg,
            borderColor: isActive ? colors.primary : currentTheme.border,
          },
          isActive && styles.overviewThumbCardActive,
        ]}
        onPress={() => handleSelectOverviewPage(pageNum)}
        activeOpacity={0.82}
        accessibilityRole="button"
        accessibilityLabel={`${pageNum}페이지 편집으로 이동`}
      >
        <View style={styles.overviewThumbTopRow}>
          <View style={[styles.overviewThumbBadge, isActive && styles.overviewThumbBadgeActive]}>
            <Text style={styles.overviewThumbBadgeText}>{label}</Text>
          </View>
          {isActive && (
            <View style={styles.overviewThumbEditPill}>
              <Text style={styles.overviewThumbEditPillText}>현재</Text>
            </View>
          )}
        </View>

        {isPhotoPage ? (
          photoUri ? (
            <PhotobookPhotoContent
              uri={photoUri}
              style={styles.overviewThumbPhoto}
              colorCollagesByWeekKey={colorCollagesByWeekKey}
              compact
            />
          ) : (
            <View style={styles.overviewThumbEmpty}>
              <Camera size={22} color="#A8A29E" />
              <Text style={styles.overviewThumbEmptyText}>
                {isVolumeLocked ? '사진 없음' : '탭하여 사진 추가'}
              </Text>
            </View>
          )
        ) : (
          <View style={styles.overviewThumbTextBody}>
            <View>
              <Text style={[styles.overviewThumbKicker, { color: currentTheme.accent }]} numberOfLines={1}>
                {kicker}
              </Text>
              <Text style={[styles.overviewThumbTitle, { color: currentTheme.text }]} numberOfLines={2}>
                {title}
              </Text>
              <Text style={[styles.overviewThumbExcerpt, { color: themeSubBodyColor }]} numberOfLines={4}>
                {excerpt}
              </Text>
            </View>
            <Text style={styles.overviewThumbFootHint}>
              {isVolumeLocked ? '탭하여 보기 →' : '탭하여 편집 →'}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* ========================================================= */}
      {/* 1. 슬림 스튜디오 헤더 (권차 선택 & 미리보기로 심플화)         */}
      {/* ========================================================= */}
      <View style={styles.slimTopHeader}>
        <TouchableOpacity
          style={styles.headerTitleBtn}
          onPress={() => setVolumePickerModalVisible(true)}
          activeOpacity={0.7}
        >
          <View style={[styles.headerTitleIconCircle, isVolumeLocked && { backgroundColor: '#DCFCE7' }]}>
            {isVolumeLocked ? (
              <Lock size={12} color="#16A34A" strokeWidth={2.6} />
            ) : (
              <Bookmark size={12} color="#FF6B47" strokeWidth={2.6} />
            )}
          </View>
          <Text style={styles.headerBookTitle} numberOfLines={1}>
            {currentVolObj.label}
          </Text>
          {saveStatus === 'saving' ? (
            <View style={[styles.headerStatusBadge, { backgroundColor: '#F5F5F4' }]}>
              <Text style={[styles.headerStatusBadgeText, { color: '#78716C' }]}>저장 중</Text>
            </View>
          ) : saveStatus === 'saved' ? (
            <View style={[styles.headerStatusBadge, { backgroundColor: '#F0FDF4' }]}>
              <Text style={[styles.headerStatusBadgeText, { color: '#15803D' }]}>저장됨 ✓</Text>
            </View>
          ) : null}
          {isVolumeLocked && (
            <View style={[styles.headerStatusBadge, { backgroundColor: '#DCFCE7' }]}>
              <Text style={[styles.headerStatusBadgeText, { fontWeight: '800', color: '#15803D' }]}>
                발간 완료
              </Text>
            </View>
          )}
          <ChevronDown size={14} color="#78716C" style={{ marginLeft: 2, flexShrink: 0 }} />
        </TouchableOpacity>

        {/* 우측 컨트롤: 주문내역 + 한 장씩 / 전체 보기 전환 */}
        <View style={styles.headerRightControls}>
          <TouchableOpacity
            style={styles.headerOrderBtn}
            onPress={handleOpenOrderHistory}
            activeOpacity={0.8}
          >
            <Package size={12} color="#1C1917" style={{ marginRight: 3 }} />
            <Text style={styles.headerOrderBtnText}>주문</Text>
          </TouchableOpacity>

          <View style={styles.headerModeSwitcher}>
            <TouchableOpacity
              style={[styles.headerModeTab, studioViewMode === 'layout' && styles.headerModeTabActive]}
              onPress={() => {
                if (studioViewMode !== 'layout') {
                  handleSelectOverviewPage(currentPageNum);
                }
              }}
              activeOpacity={0.8}
            >
              <BookOpen size={12} color={studioViewMode === 'layout' ? colors.primary : colors.text.secondary} style={{ marginRight: 3 }} />
              <Text style={[styles.headerModeTabText, studioViewMode === 'layout' && styles.headerModeTabTextActive]}>
                한 장씩
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.headerModeTab, studioViewMode === 'scroll' && styles.headerModeTabActive]}
              onPress={() => setStudioViewMode('scroll')}
              activeOpacity={0.8}
            >
              <Scroll size={12} color={studioViewMode === 'scroll' ? colors.primary : colors.text.secondary} style={{ marginRight: 3 }} />
              <Text style={[styles.headerModeTabText, studioViewMode === 'scroll' && styles.headerModeTabTextActive]}>
                전체 보기
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* 🌐 다른 가족이 수정했을 때만 상단에 잠시 나타나는 실시간 변경 알림 플로팅 토스트 */}
      {lastSyncNotice && (
        <View style={styles.floatingSyncNoticeOverlay} pointerEvents="none">
          <View style={styles.floatingSyncNoticeCard}>
            <Sparkles size={13} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={styles.floatingSyncNoticeText} numberOfLines={1}>{lastSyncNotice}</Text>
          </View>
        </View>
      )}

      {/* ========================================================= */}
      {/* 2. 스튜디오 메인 뷰: 페이지 편집 모드 vs 스크롤 피드 모드    */}
      {/* ========================================================= */}
      {studioViewMode === 'layout' ? (
        <>
          {/* 통합 스마트 컨트롤 HUD 바 (520px 폭에서도 우측 잘림 없는 flexWrap 2줄 이내 배치) */}
          <View style={styles.canvasHudBar}>
            <View style={styles.canvasHudWrap}>
              {/* 낱장 페이지 선택 드롭다운 & 1페이지씩 넘김 화살표 */}
              <View style={styles.hudPageGroup}>
                <TouchableOpacity
                  style={[styles.hudArrowMini, currentPageNum === 0 && { opacity: 0.3 }]}
                  disabled={currentPageNum === 0}
                  onPress={() => handleGoToPage(currentPageNum - 1)}
                  activeOpacity={0.7}
                  accessibilityLabel="이전 페이지"
                >
                  <ChevronLeft size={14} color="#1C1917" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.hudPageDropdown}
                  onPress={() => setPagePickerModalVisible(true)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.hudPageDropdownText}>
                    {currentPageNum === 0 ? '겉표지' : `P.${currentPageNum}/${TOTAL_PHOTOBOOK_PAGES}`}
                  </Text>
                  <ChevronDown size={11} color="#78716C" style={{ marginLeft: 3 }} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.hudArrowMini, currentPageNum === TOTAL_PHOTOBOOK_PAGES && { opacity: 0.3 }]}
                  disabled={currentPageNum === TOTAL_PHOTOBOOK_PAGES}
                  onPress={() => handleGoToPage(currentPageNum + 1)}
                  activeOpacity={0.7}
                  accessibilityLabel="다음 페이지"
                >
                  <ChevronRight size={14} color="#1C1917" />
                </TouchableOpacity>
              </View>

              {/* 테마 선택 칩 */}
              <TouchableOpacity
                style={styles.hudChip}
                onPress={() => (isVolumeLocked ? showLockedAlert() : setThemePickerModalVisible(true))}
                activeOpacity={0.8}
              >
                <Palette size={13} color={currentTheme.accent} style={{ marginRight: 4 }} />
                <Text style={styles.hudChipText}>{currentTheme.name}</Text>
                <ChevronDown size={11} color="#78716C" style={{ marginLeft: 3 }} />
              </TouchableOpacity>

              {/* 폰트 & 크기 선택 칩 */}
              <TouchableOpacity
                style={styles.hudChip}
                onPress={() => (isVolumeLocked ? showLockedAlert() : setFontPickerModalVisible(true))}
                activeOpacity={0.8}
              >
                <Type size={13} color="#FF6B47" style={{ marginRight: 4 }} />
                <Text style={styles.hudChipText}>
                  {bookFontFamily === 'serif' ? '명조' : bookFontFamily === 'sans' ? '고딕' : '손글씨'}·{bookFontSize === 'small' ? '소' : bookFontSize === 'large' ? '대' : '중'}
                </Text>
                <ChevronDown size={11} color="#78716C" style={{ marginLeft: 3 }} />
              </TouchableOpacity>

              {/* 완성도 칩 + 원터치 자동 채우기 */}
              {!isVolumeLocked && (
                <>
                  <TouchableOpacity
                    style={[
                      styles.hudChip,
                      photoCompletionInfo.filledCount === photoCompletionInfo.totalCount && {
                        backgroundColor: '#F0FDF4',
                        borderColor: '#BBF7D0',
                      },
                    ]}
                    onPress={() => {
                      if (photoCompletionInfo.emptySlots.length > 0) {
                        handleGoToPage(photoCompletionInfo.emptySlots[0].pageNum);
                      } else {
                        Alert.alert(
                          '사진 완성 ✨',
                          `표지와 모든 내지 사진(${TOTAL_PHOTOBOOK_PHOTO_SLOTS}/${TOTAL_PHOTOBOOK_PHOTO_SLOTS}장)이 모두 채워져 있어요!`
                        );
                      }
                    }}
                    activeOpacity={0.8}
                  >
                    <CheckCircle2
                      size={13}
                      color={photoCompletionInfo.filledCount === photoCompletionInfo.totalCount ? '#16A34A' : '#FF6B47'}
                      style={{ marginRight: 4 }}
                    />
                    <Text
                      style={[
                        styles.hudChipText,
                        photoCompletionInfo.filledCount === photoCompletionInfo.totalCount && { color: '#15803D' },
                      ]}
                    >
                      사진 {photoCompletionInfo.filledCount}/{photoCompletionInfo.totalCount}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.hudChip, { backgroundColor: '#FFF5F2', borderColor: '#FFD5CC' }]}
                    onPress={handleAutoFillEmptyPhotos}
                    activeOpacity={0.8}
                  >
                    <Wand2 size={12} color="#FF6B47" style={{ marginRight: 4 }} />
                    <Text style={[styles.hudChipText, { color: '#FF6B47', fontWeight: '800' }]}>자동 채우기</Text>
                  </TouchableOpacity>
                </>
              )}

              {/* 크게 보기 (1:1 전체화면 뷰어) 버튼 */}
              <TouchableOpacity
                style={styles.singlePageViewerJumpBtn}
                onPress={() => handleOpenFullViewer(currentPageNum)}
                activeOpacity={0.8}
              >
                <Eye size={13} color="#FFFFFF" style={{ marginRight: 4 }} />
                <Text style={styles.singlePageViewerJumpBtnText}>크게 보기</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 가로 스크롤 페이징 캔버스 */}
          <ScrollView
            style={styles.canvasScrollView}
            contentContainerStyle={styles.canvasScrollContent}
            showsVerticalScrollIndicator={false}
          >
            <View
              style={{ position: 'relative', width: '100%', justifyContent: 'center' }}
              onLayout={(e) => {
                const measured = Math.floor(e.nativeEvent.layout.width);
                if (measured > 0 && Math.abs(measured - pageViewportWidth) >= 1) {
                  setPageViewportWidth(measured);
                }
                if (measured > 0 && pendingLayoutScrollPageRef.current !== null) {
                  flushPendingLayoutScroll(measured);
                }
              }}
            >
              <ScrollView
                ref={pageScrollRef}
                horizontal
                pagingEnabled
                scrollEventThrottle={16}
                showsHorizontalScrollIndicator={false}
                onContentSizeChange={() => flushPendingLayoutScroll()}
                onScroll={handlePageScroll}
                onMomentumScrollEnd={handleMomentumScrollEnd}
                onScrollEndDrag={handleMomentumScrollEnd}
                style={{ width: effectivePageWidth }}
                contentContainerStyle={{ alignItems: 'center' }}
              >
                {PAGES_LIST.map((p) => {
                  const winW = effectivePageWidth;
                  if (p.isCover) {
                    return (
                      <View key="page-cover" style={{ width: winW, alignItems: 'center', justifyContent: 'center' }}>
                        <View style={[styles.singlePageFullFrame, { backgroundColor: currentTheme.bg, borderColor: currentTheme.border, width: a5CanvasWidth, height: a5CanvasHeight, alignSelf: 'center' }]}>
                          <View style={[styles.singlePageFullContent, isSmallScreen || a5CanvasHeight < 420 ? { padding: 8 } : { padding: 12 }]}>
                            {renderCoverPage(true)}
                          </View>
                        </View>
                      </View>
                    );
                  }

                  const sIdx = p.sIdx ?? 0;
                  const side = p.side ?? 'left';
                  const { pageNum } = p;
                  return (
                    <View key={`page-${pageNum}`} style={{ width: winW, alignItems: 'center', justifyContent: 'center' }}>
                      <View style={[styles.singlePageFullFrame, { backgroundColor: currentTheme.bg, borderColor: currentTheme.border, width: a5CanvasWidth, height: a5CanvasHeight, alignSelf: 'center' }]}>
                        <TouchableOpacity
                          style={styles.singlePageBadgeFloating}
                          onPress={() => handleOpenFullViewer(pageNum)}
                          activeOpacity={0.8}
                        >
                          <Text style={styles.singlePageBadgeFloatingText}>P.{pageNum}</Text>
                        </TouchableOpacity>
                        <View style={[styles.singlePageFullContent, isSmallScreen && { padding: 10 }]}>
                          {renderPage(sIdx, side, true)}
                        </View>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>

              {currentPageNum > 0 && (
                <TouchableOpacity
                  onPress={() => handleGoToPage(currentPageNum - 1)}
                  activeOpacity={0.75}
                  style={{
                    position: 'absolute',
                    left: 8,
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    backgroundColor: 'rgba(255, 255, 255, 0.88)',
                    borderWidth: 1,
                    borderColor: '#E7E5E4',
                    alignItems: 'center',
                    justifyContent: 'center',
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.08,
                    shadowRadius: 4,
                    elevation: 3,
                  }}
                >
                  <ChevronLeft size={18} color="#1C1917" />
                </TouchableOpacity>
              )}

              {currentPageNum < TOTAL_PHOTOBOOK_PAGES && (
                <TouchableOpacity
                  onPress={() => handleGoToPage(currentPageNum + 1)}
                  activeOpacity={0.75}
                  style={{
                    position: 'absolute',
                    right: 8,
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    backgroundColor: 'rgba(255, 255, 255, 0.88)',
                    borderWidth: 1,
                    borderColor: '#E7E5E4',
                    alignItems: 'center',
                    justifyContent: 'center',
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.08,
                    shadowRadius: 4,
                    elevation: 3,
                  }}
                >
                  <ChevronRight size={18} color="#1C1917" />
                </TouchableOpacity>
              )}
            </View>

            {/* 하단 콘텐츠 에디팅 덱 */}
            <View style={styles.bottomActionDock}>
              {isVolumeLocked ? (
                <View style={styles.lockedNoticeCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 }}>
                    <View style={styles.lockedIconBadge}>
                      <Lock size={15} color="#16A34A" strokeWidth={2.5} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.lockedNoticeTitle}>
                        실물 양장본 발간 완료 · 소장 뷰어 모드
                      </Text>
                      <Text style={styles.lockedNoticeSub}>
                        인쇄 제작 중인 권차로, 원본 보존을 위해 내용 수정이 잠겨 있습니다.
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={styles.lockedNoticeBtn}
                    onPress={showLockedAlert}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.lockedNoticeBtnText}>안내</Text>
                  </TouchableOpacity>
                </View>
              ) : isEditingCover ? (
                <View style={styles.formatSegmentSection}>
                  <View style={[styles.dockSubActionRow, { marginTop: 0, marginBottom: 0 }]}>
                    <TouchableOpacity
                      style={[styles.dockSubBtn, { backgroundColor: '#FFF5F2', borderColor: '#FFD5CC' }]}
                      onPress={() => handleOpenPhotoPicker('cover')}
                      activeOpacity={0.8}
                    >
                      <Camera size={13} color="#FF6B47" style={{ marginRight: 4 }} />
                      <Text style={[styles.dockSubBtnText, { color: '#FF6B47', fontWeight: '800' }]}>
                        대표 사진 교체
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.dockSubBtn}
                      onPress={handleOpenEditTitleModal}
                      activeOpacity={0.8}
                    >
                      <Edit3 size={13} color="#1C1917" style={{ marginRight: 4 }} />
                      <Text style={styles.dockSubBtnText}>제목/서명 편집</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.dockSubBtn, { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }]}
                      onPress={() => handleGoToPage(1)}
                      activeOpacity={0.8}
                    >
                      <BookOpen size={13} color="#16A34A" style={{ marginRight: 4 }} />
                      <Text style={[styles.dockSubBtnText, { color: '#16A34A', fontWeight: '800' }]}>
                        내지 보기 (P.1)
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={styles.dockSubActionRow}>
                  {currentPageNum === 1 ? (
                    <>
                      <TouchableOpacity
                        style={[styles.dockSubBtn, { backgroundColor: '#FFF5F2', borderColor: '#FFD5CC' }]}
                        onPress={() => handleOpenAiEssayModal('prologue')}
                        activeOpacity={0.8}
                      >
                        <Sparkles size={13} color="#FF6B47" style={{ marginRight: 4 }} />
                        <Text style={[styles.dockSubBtnText, { color: '#FF6B47', fontWeight: '800' }]}>
                          AI 프롤로그 집필
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.dockSubBtn}
                        onPress={handleOpenEditTitleModal}
                        activeOpacity={0.8}
                      >
                        <Edit3 size={13} color="#1C1917" style={{ marginRight: 4 }} />
                        <Text style={styles.dockSubBtnText}>제목 편집</Text>
                      </TouchableOpacity>
                    </>
                  ) : currentPageNum === TOTAL_PHOTOBOOK_PAGES ? (
                    <>
                      <TouchableOpacity
                        style={[styles.dockSubBtn, { backgroundColor: '#FFF5F2', borderColor: '#FFD5CC' }]}
                        onPress={() => handleOpenAiEssayModal('epilogue')}
                        activeOpacity={0.8}
                      >
                        <Sparkles size={13} color="#FF6B47" style={{ marginRight: 4 }} />
                        <Text style={[styles.dockSubBtnText, { color: '#FF6B47', fontWeight: '800' }]}>
                          AI 에필로그 집필
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.dockSubBtn}
                        onPress={() => handleGoToPage(0)}
                        activeOpacity={0.8}
                      >
                        <BookOpen size={13} color="#1C1917" style={{ marginRight: 4 }} />
                        <Text style={styles.dockSubBtnText}>표지 보기</Text>
                      </TouchableOpacity>
                    </>
                  ) : currentPageNum === TOTAL_PHOTOBOOK_PAGES - 1 ? (
                    <>
                      <TouchableOpacity
                        style={styles.dockSubBtn}
                        onPress={() => setAppendixModalVisible(true)}
                        activeOpacity={0.8}
                      >
                        <BookOpen size={13} color="#1C1917" style={{ marginRight: 4 }} />
                        <Text style={styles.dockSubBtnText}>전체 문답 보기</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.dockSubBtn, { backgroundColor: '#FFF5F2', borderColor: '#FFD5CC' }]}
                        onPress={() => handleGoToPage(TOTAL_PHOTOBOOK_PAGES)}
                        activeOpacity={0.8}
                      >
                        <Text style={[styles.dockSubBtnText, { color: '#FF6B47', fontWeight: '800' }]}>
                          에필로그 (P.16) →
                        </Text>
                      </TouchableOpacity>
                    </>
                  ) : getPageFormat(currentSpreadIndex, activeSingleSide) === 'smalltalk' ? (
                    <>
                      <TouchableOpacity
                        style={[styles.dockSubBtn, { backgroundColor: '#FFF5F2', borderColor: '#FFD5CC' }]}
                        onPress={() => {
                          setSelectedTopicSlot(0);
                          setTopicPickerModalVisible(true);
                        }}
                        activeOpacity={0.8}
                      >
                        <Shuffle size={13} color="#FF6B47" style={{ marginRight: 4 }} />
                        <Text style={[styles.dockSubBtnText, { color: '#FF6B47', fontWeight: '800' }]}>
                          스몰톡 질문 교체
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.dockSubBtn}
                        onPress={() => handleOpenAiEssayModal(`spread_${currentSpreadIndex}`)}
                        activeOpacity={0.8}
                      >
                        <Edit3 size={13} color="#1C1917" style={{ marginRight: 4 }} />
                        <Text style={styles.dockSubBtnText}>문장 직접 쓰기</Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <TouchableOpacity
                      style={[styles.dockSubBtn, { backgroundColor: '#FFF5F2', borderColor: '#FFD5CC' }]}
                      onPress={() => handleOpenPhotoPicker(activeSingleSide === 'left' ? 0 : 2)}
                      activeOpacity={0.8}
                    >
                      <Camera size={13} color="#FF6B47" style={{ marginRight: 4 }} />
                      <Text style={[styles.dockSubBtnText, { color: '#FF6B47', fontWeight: '800' }]}>
                        P.{currentPageNum} 사진 교체
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {/* 실물 도서 포인트 교환/주문 메인 CTA 버튼 */}
              {isVolumeLocked ? (
                <View style={styles.lockedCtaRow}>
                  <TouchableOpacity
                    style={[styles.dockMainOrderBtn, styles.lockedOrderDoneBtn]}
                    onPress={handleOpenOrderHistory}
                    activeOpacity={0.85}
                  >
                    <CheckCircle2 size={14} color="#166534" strokeWidth={2.4} style={{ marginRight: 5 }} />
                    <Text style={styles.lockedOrderDoneText}>
                      발간 완료 · 배송 조회 📦
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.dockMainOrderBtn, styles.startNextVolBtn]}
                    onPress={handleStartNextVolume}
                    activeOpacity={0.85}
                  >
                    <BookOpen size={14} color="#FFFFFF" strokeWidth={2.4} style={{ marginRight: 5 }} />
                    <Text style={styles.dockMainOrderBtnText}>
                      다음 권차 시작하기 ✨
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.dockMainOrderBtn}
                  onPress={handleOpenOrderModalWithCheck}
                  activeOpacity={0.85}
                >
                  <Gift size={14} color="#FFFFFF" strokeWidth={2.4} style={{ marginRight: 5 }} />
                  <Text style={styles.dockMainOrderBtnText}>
                    {isFullyCovered
                      ? '12,000 P로 무료 실물 도서 교환'
                      : usedPoints > 0
                      ? `포인트 할인 · ${cashDiff.toLocaleString()}원 실물 주문`
                      : '12,000원 · A5 양장 포토북 주문'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        </>
      ) : (
        /* 전체 보기: 표지 + 1~16P 스프레드 2열 썸네일 그리드 (탭하여 즉시 편집 이동) */
        <ScrollView
          style={styles.previewScrollFeed}
          contentContainerStyle={styles.previewScrollFeedContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: overviewGridMaxWidth }}>
            <View style={styles.overviewGridHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.overviewGridTitle}>전체 페이지 한눈에 보기 (표지 + {TOTAL_PHOTOBOOK_PAGES}P)</Text>
                <Text style={styles.overviewGridSub}>원하는 페이지 썸네일을 탭하면 바로 편집으로 이동합니다.</Text>
              </View>
            </View>

            {/* 1행: 겉표지 썸네일 + 권차 요약/빠른 액션 카드 */}
            <View style={styles.overviewSpreadBlock}>
              <View style={styles.overviewSpreadHeader}>
                <View style={styles.overviewSpreadBadge}>
                  <Text style={styles.overviewSpreadBadgeText}>COVER</Text>
                </View>
                <Text style={styles.overviewSpreadCaption} numberOfLines={1}>
                  표지 & 권차 구성 요약
                </Text>
              </View>
              <View style={styles.overviewRow}>
                {renderOverviewThumbnail(0, -1, 'cover')}
                <View
                  style={[
                    styles.overviewSummaryCard,
                    { width: overviewThumbWidth, height: overviewThumbHeight },
                  ]}
                >
                  <View>
                    <Text style={styles.overviewSummaryTitle} numberOfLines={2}>
                      {bookTitle}
                    </Text>
                    <Text style={styles.overviewSummaryMeta} numberOfLines={3}>
                      {currentVolObj.label} · {TOTAL_PHOTOBOOK_PAGES}P 양장본{'\n'}
                      테마: {currentTheme.name}{'\n'}
                      사진: {photoCompletionInfo.filledCount}/{photoCompletionInfo.totalCount}장
                    </Text>
                  </View>
                  <View>
                    {!isVolumeLocked && photoCompletionInfo.emptySlots.length > 0 && (
                      <TouchableOpacity
                        style={styles.overviewSummaryActionBtn}
                        onPress={handleAutoFillEmptyPhotos}
                        activeOpacity={0.8}
                      >
                        <Wand2 size={12} color="#FF6B47" style={{ marginRight: 4 }} />
                        <Text style={styles.overviewSummaryActionBtnText}>빈 사진 자동 채우기</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={[
                        styles.overviewSummaryActionBtn,
                        { backgroundColor: '#FAF8F3', borderColor: '#E7E5E4' },
                      ]}
                      onPress={() => handleOpenFullViewer(currentPageNum)}
                      activeOpacity={0.8}
                    >
                      <Eye size={12} color="#1C1917" style={{ marginRight: 4 }} />
                      <Text style={[styles.overviewSummaryActionBtnText, { color: '#1C1917' }]}>
                        크게 보기 뷰어
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </View>

            {/* 2~9행: 1~16P 8개 스프레드 2열 썸네일 그리드 */}
            {SPREAD_DEFINITIONS.map((sDef, sIdx) => (
              <View key={sDef.spreadIndex} style={styles.overviewSpreadBlock}>
                <View style={styles.overviewSpreadHeader}>
                  <View style={styles.overviewSpreadBadge}>
                    <Text style={styles.overviewSpreadBadgeText}>
                      P.{sDef.leftPage} - P.{sDef.rightPage}
                    </Text>
                  </View>
                  <Text style={styles.overviewSpreadCaption} numberOfLines={1}>
                    {sDef.category === 'prologue'
                      ? '프롤로그 & 대표 사진'
                      : sDef.category === 'epilogue'
                      ? '낱말 사전 & 에필로그'
                      : `챕터 ${String(sIdx).padStart(2, '0')} · 이야기 & 사진`}
                  </Text>
                </View>
                <View style={styles.overviewRow}>
                  {renderOverviewThumbnail(sDef.leftPage, sIdx, 'left')}
                  {renderOverviewThumbnail(sDef.rightPage, sIdx, 'right')}
                </View>
              </View>
            ))}

            <View style={[styles.previewBottomCtaCard, { width: '100%' }]}>
              <Text style={styles.previewBottomCtaTitle}>
                {isVolumeLocked ? '우리 가족의 소중한 완성본 도서 📖' : '우리 가족만의 15×21cm A5 이야기책 📖'}
              </Text>
              <Text style={styles.previewBottomCtaSub}>
                {isVolumeLocked
                  ? '이 책은 실물 양장본 인쇄 주문이 접수되어 영구 보존 모드로 열람됩니다.\n새로운 가족의 추억은 다음 권차에서 계속 만들어보세요!'
                  : '매일 나눈 스몰톡과 소중한 사진이 영구 보존용 양장 하드커버 도서로 완성됩니다.'}
              </Text>
              {isVolumeLocked ? (
                <TouchableOpacity
                  style={[styles.previewBottomOrderBtn, { backgroundColor: '#FF6B47' }]}
                  onPress={handleStartNextVolume}
                  activeOpacity={0.85}
                >
                  <BookOpen size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.previewBottomOrderBtnText}>
                    다음 권차(이야기책) 시작하기 ✨
                  </Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.previewBottomOrderBtn}
                  onPress={handleOpenOrderModalWithCheck}
                  activeOpacity={0.85}
                >
                  <Gift size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.previewBottomOrderBtnText}>
                    {isFullyCovered
                      ? '가족 포인트 12,000 P로 실물 포토북 무료 교환하기 🎁'
                      : usedPoints > 0
                      ? `포인트 -${usedPoints.toLocaleString()} P 할인받고 ${cashDiff.toLocaleString()}원 주문하기 📦`
                      : '12,000원으로 실물 양장 포토북 주문하기 📦'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </ScrollView>
      )}

      {/* 3-1 ~ 3-3. HUD 테마 / 서체 / 16P 페이지 이동 모달 */}
      <PhotobookHudModals
        fullViewerVisible={fullViewerVisible}
        themePickerModalVisible={themePickerModalVisible}
        setThemePickerModalVisible={setThemePickerModalVisible}
        selectedThemeId={selectedThemeId}
        setSelectedThemeId={setSelectedThemeId}
        fontPickerModalVisible={fontPickerModalVisible}
        setFontPickerModalVisible={setFontPickerModalVisible}
        bookFontFamily={bookFontFamily}
        setBookFontFamily={setBookFontFamily}
        bookFontSize={bookFontSize}
        setBookFontSize={setBookFontSize}
        pagePickerModalVisible={pagePickerModalVisible}
        setPagePickerModalVisible={setPagePickerModalVisible}
        currentPageNum={currentPageNum}
        handleGoToPage={handleGoToPage}
        getPageFormat={getPageFormat}
        broadcastPhotobookChange={broadcastPhotobookChange}
      />

      {/* 4 ~ 8. 사진 트레이 · 권차 선택 · 제목 편집 · AI 에세이 · 스몰톡 교체 · 부록 모달 */}
      <PhotobookEditorModals
        {...editorModalsCommonProps}
        photoPickerVisible={!fullViewerVisible && photoPickerVisible}
        volumePickerModalVisible={!fullViewerVisible && volumePickerModalVisible}
        editTitleModalVisible={!fullViewerVisible && editTitleModalVisible}
        aiEssayModalVisible={!fullViewerVisible && aiEssayModalVisible}
        topicPickerModalVisible={!fullViewerVisible && topicPickerModalVisible}
        appendixModalVisible={!fullViewerVisible && appendixModalVisible}
      />

      {/* 6. 실물 양장본 인쇄 주문 모달 (POD Commerce Modal) */}
      <PhotobookOrderModal
        {...orderModalCommonProps}
        visible={!fullViewerVisible && orderModalVisible}
      />

      {/* 실물 책 1:1 전체화면 감상 & 편집 뷰어 (Full-screen Book Reader) */}
      <PhotobookFullViewerModal
        visible={fullViewerVisible}
        viewerPageNum={viewerPageNum}
        setViewerPageNum={setViewerPageNum}
        onClose={() => setFullViewerVisible(false)}
        onHardwareBackPress={handleFullViewerBackPress}
        onGoToViewerPage={handleGoToViewerPage}
        onOpenOrderModal={handleOpenOrderModalWithCheck}
        viewerScrollRef={viewerScrollRef}
        windowWidth={screenWidth}
        isCompactViewerHeight={isCompactViewerHeight}
        viewerCanvasWidth={viewerCanvasWidth}
        viewerCanvasHeight={viewerCanvasHeight}
        pagesList={PAGES_LIST}
        currentTheme={currentTheme}
        renderCoverPage={renderCoverPage}
        renderPage={renderPage}
        overlayModals={
          fullViewerVisible ? (
            <>
              <PhotobookEditorModals
                asOverlay
                {...editorModalsCommonProps}
                photoPickerVisible={photoPickerVisible}
                volumePickerModalVisible={false}
                editTitleModalVisible={editTitleModalVisible}
                aiEssayModalVisible={aiEssayModalVisible}
                topicPickerModalVisible={topicPickerModalVisible}
                appendixModalVisible={appendixModalVisible}
              />
              <PhotobookOrderModal
                asOverlay
                {...orderModalCommonProps}
                visible={orderModalVisible}
              />
            </>
          ) : null
        }
      />

      {/* 포토북 주문 · 배송 조회 모달 */}
      <PhotobookOrderHistoryModal
        visible={orderHistoryVisible}
        loading={isLoadingOrderHistory}
        orders={orderHistoryList}
        onClose={() => setOrderHistoryVisible(false)}
        onRefresh={handleOpenOrderHistory}
      />
    </View>
  );
}
