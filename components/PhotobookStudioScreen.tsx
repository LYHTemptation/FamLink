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
import { colors } from '../theme';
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
}: PhotobookStudioScreenProps) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const screenWidth = windowWidth || Dimensions.get('window').width;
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
  const isDarkTheme = selectedThemeId === 'navy';
  const themeBodyColor = isDarkTheme ? '#E2E8F0' : '#292524';
  const themeSubBodyColor = isDarkTheme ? '#CBD5E1' : '#44403C';
  const themeMutedColor = isDarkTheme ? '#94A3B8' : '#A8A29E';
  const isStorybookMode = selectedThemeId === 'storybook' || coverStyle === 'storybook';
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

  // 단일 레트로 그림책 출판 공식: 왼쪽 페이지 = 이야기(프롤로그/스몰톡/낱말사전), 오른쪽 페이지 = 대표 사진 1장(P.16 에필로그 제외)
  const getPageFormat = useCallback((sIdx: number, side: string) => {
    const sDef = SPREAD_DEFINITIONS[sIdx] || SPREAD_DEFINITIONS[0];
    if (sDef.category === 'epilogue') {
      return 'smalltalk'; // P.15: 우리 가족 낱말 사전, P.16: 에필로그 & 판권지
    }
    if (sDef.category === 'prologue' || sDef.category === 'interview') {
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

  useEffect(() => {
    return () => {
      if (programmaticScrollTimerRef.current) {
        clearTimeout(programmaticScrollTimerRef.current);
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
      const pageW = layoutMeasurement?.width || windowWidth || Dimensions.get('window').width;
      if (pageW > 0) {
        const newPage = Math.round(contentOffset.x / pageW);
        if (newPage >= 0 && newPage <= TOTAL_PHOTOBOOK_PAGES) {
          setCurrentPageNum((prev) => (prev !== newPage ? newPage : prev));
        }
      }
    },
    [windowWidth]
  );

  const handleMomentumScrollEnd = useCallback(
    (e: any) => {
      isProgrammaticScrollRef.current = false;
      if (programmaticScrollTimerRef.current) {
        clearTimeout(programmaticScrollTimerRef.current);
      }
      const { contentOffset, layoutMeasurement } = e.nativeEvent;
      const pageW = layoutMeasurement?.width || windowWidth || Dimensions.get('window').width;
      if (pageW > 0) {
        const newPage = Math.round(contentOffset.x / pageW);
        if (newPage >= 0 && newPage <= TOTAL_PHOTOBOOK_PAGES) {
          setCurrentPageNum((prev) => (prev !== newPage ? newPage : prev));
        }
      }
    },
    [windowWidth]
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

      const winW = windowWidth || Dimensions.get('window').width;
      pageScrollRef.current?.scrollTo({ x: target * winW, animated: true });
    },
    [windowWidth]
  );

  const handleOpenFullViewer = (pNum: number = currentPageNum) => {
    const target = Math.max(0, Math.min(TOTAL_PHOTOBOOK_PAGES, pNum));
    setViewerPageNum(target);
    setCurrentPageNum(target);
    setFullViewerVisible(true);
    setTimeout(() => {
      const winW = windowWidth || Dimensions.get('window').width;
      viewerScrollRef.current?.scrollTo({ x: target * winW, animated: false });
    }, 60);
  };

  const handleGoToViewerPage = (pNum: number) => {
    const target = Math.max(0, Math.min(TOTAL_PHOTOBOOK_PAGES, pNum));
    setViewerPageNum(target);
    setCurrentPageNum(target);
    const winW = windowWidth || Dimensions.get('window').width;
    viewerScrollRef.current?.scrollTo({ x: target * winW, animated: true });
  };

  // 150×210mm A5 세로형 (1:1.4 비율) 반응형 캔버스 규격
  const currentScreenWidth = windowWidth || Dimensions.get('window').width || SCREEN_WIDTH;
  const currentScreenHeight = windowHeight || Dimensions.get('window').height || 750;
  const maxCanvasH = Math.max(360, Math.min(465, currentScreenHeight - 320));
  const maxCanvasW = Math.min(currentScreenWidth - 36, 332);
  const a5CanvasWidth = Math.round(Math.min(maxCanvasW, maxCanvasH / 1.4));
  const a5CanvasHeight = Math.round(a5CanvasWidth * 1.4);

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

  // 단톡방 사진 목록 추출
  const chatPhotos = useMemo(() => {
    if (!messages || !Array.isArray(messages)) return [];
    return (messages as any[])
      .filter((m) => m && (m.image || m.image_url || (m.text && m.text.startsWith('data:image'))))
      .map((m, idx) => ({
        id: m.id || `photo-${idx}`,
        uri: m.image_url || m.image || m.text,
        sender: m.sender || m.userName || '가족',
        createdAt: m.createdAt || m.created_at || '최근',
      }));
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

  // 임의의 스프레드 번호에 할당된 사진 목록 반환 헬퍼
  const getSpreadPhotos = useCallback(
    (sIdx: number): string[] => {
      const custom = spreadPhotos[sIdx];
      if (custom && custom.length > 0) return custom;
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
    [spreadPhotos, chatPhotos]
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

  // [완성도 계산] 표지(0) + P.2~14(7개 사진 페이지) = 총 8장 채움 현황
  const photoCompletionInfo = useMemo(() => {
    const emptySlots: Array<{ label: string; pageNum: number }> = [];
    let filledCount = 0;

    if (effectiveCoverPhoto) {
      filledCount += 1;
    } else {
      emptySlots.push({ label: '표지', pageNum: 0 });
    }

    for (let sIdx = 0; sIdx <= 6; sIdx++) {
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
      totalCount: 8,
      emptySlots,
    };
  }, [effectiveCoverPhoto, getSpreadPhotos]);

  // [원터치 자동 채우기] 가족 채팅·갤러리 사진을 빈 사진 페이지에만 채움
  const handleAutoFillEmptyPhotos = () => {
    if (isVolumeLocked) {
      showLockedAlert();
      return;
    }

    const pool = Array.from(
      new Set([
        ...customGalleryPhotos.filter((u) => typeof u === 'string' && u.length > 0),
        ...chatPhotos.map((p) => p?.uri).filter((u): u is string => typeof u === 'string' && u.length > 0),
      ])
    );

    if (pool.length === 0) {
      Alert.alert(
        '채울 사진이 없어요',
        '가족 채팅방이나 갤러리에 등록된 사진이 아직 없습니다.\n사진 페이지를 터치해 기기 사진첩에서 먼저 사진을 올려주세요!'
      );
      return;
    }

    const usedSet = new Set<string>();
    if (coverPhoto) usedSet.add(coverPhoto);
    for (let sIdx = 0; sIdx <= 6; sIdx++) {
      const existing = spreadPhotos[sIdx]?.[2];
      if (existing) usedSet.add(existing);
    }

    const unusedPool = pool.filter((u) => !usedSet.has(u));
    let poolCursor = 0;
    const pickNextPhoto = (): string => {
      if (poolCursor < unusedPool.length) {
        return unusedPool[poolCursor++];
      }
      const fallback = pool[poolCursor % pool.length];
      poolCursor += 1;
      return fallback;
    };

    let filledNewCount = 0;
    let nextCoverPhoto = coverPhoto;
    const nextSpreadPhotos: Record<string | number, string[]> = { ...spreadPhotos };

    if (!nextCoverPhoto) {
      nextCoverPhoto = pickNextPhoto();
      filledNewCount += 1;
    }

    for (let sIdx = 0; sIdx <= 6; sIdx++) {
      const existingArr = [...(nextSpreadPhotos[sIdx] || getSpreadPhotos(sIdx))];
      if (!existingArr[2]) {
        existingArr[2] = pickNextPhoto();
        nextSpreadPhotos[sIdx] = existingArr;
        filledNewCount += 1;
      }
    }

    if (filledNewCount === 0) {
      Alert.alert('이미 모두 채워졌어요 ✨', '표지와 모든 사진 페이지(8/8장)가 이미 채워져 있습니다.');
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

  // 임의의 스프레드 번호에 할당된 3개 인터뷰 질문 및 실제 가족 답변 매칭 헬퍼
  const getSpreadInterviewTopics = useCallback(
    (sIdx: number) => {
      const custom = customSpreadTopics[sIdx];
      if (custom && custom.length > 0) return custom;
      const sDef = SPREAD_DEFINITIONS[sIdx] || SPREAD_DEFINITIONS[0];
      const mIdx = sDef.monthIndex !== undefined ? sDef.monthIndex : 0;
      const monthSet =
        MONTHLY_INTERVIEW_TOPICS_PRESET[mIdx % MONTHLY_INTERVIEW_TOPICS_PRESET.length];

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

      if (smallTalkState?.topic && mIdx === 0) {
        const topicStr = stripEmojis(
          typeof smallTalkState.topic === 'string'
            ? smallTalkState.topic
            : smallTalkState.topic.text || smallTalkState.topic.title || ''
        );
        if (topicStr) {
          return [
            { id: 'today', date: '오늘의 질문 🌟', topic: topicStr, answers: smallTalkState.responses || {} },
            enrichedMonthSet[1],
            enrichedMonthSet[2],
          ];
        }
      }
      return enrichedMonthSet;
    },
    [customSpreadTopics, smallTalkState, smallTalkArchiveList]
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

        <View
          style={[
            styles.coverInnerSurface,
            (isCompactCanvas || isCompactViewer) && { paddingVertical: 2 },
            coverStyle === 'storybook' && { padding: 0, paddingVertical: 0 },
          ]}
        >
          {coverStyle === 'storybook' && (
            <StorybookCoverView
              volumeNumber={currentVolumeSeqNum}
              bookTitle={bookTitle}
              coverSignature={coverSignature}
              effectiveCoverPhoto={effectiveCoverPhoto}
              theme={currentTheme}
              fontStyle={fontStyle}
              fontScale={fontScale}
              isViewer={isViewer}
              isFull={isFull}
              isCompact={isCompactCanvas || isCompactViewer}
              onPressTitle={handleOpenEditTitleModal}
              onPressPhoto={() => handleOpenPhotoPicker('cover')}
            />
          )}

          {coverStyle === 'classic' && (
            <View style={[styles.coverClassicContainer, (isCompactCanvas || isCompactViewer) && { padding: 4 }]}>
              <View style={[styles.coverEmbossFrame, (isCompactCanvas || isCompactViewer) && { paddingVertical: 6, paddingHorizontal: 6 }]}>
                <Text style={[styles.coverKickerBadge, { color: currentTheme.accent, ...fontStyle }, (isCompactCanvas || isCompactViewer) && { fontSize: 6.8 }]}>
                  FAMLINK FAMILY STORYBOOK · 150×210MM A5
                </Text>
                <TouchableOpacity
                  onPress={handleOpenEditTitleModal}
                  activeOpacity={0.75}
                  style={{ alignItems: 'center' }}
                >
                  <Text
                    style={[
                      styles.coverMainTitle,
                      {
                        color: currentTheme.text,
                        ...fontStyle,
                        fontSize: Math.round((isViewer ? (isCompactViewer ? 17 : 20) : isFull ? (isCompactCanvas ? 15 : 17) : 13) * fontScale),
                        lineHeight: Math.round((isViewer ? (isCompactViewer ? 22 : 26) : isFull ? (isCompactCanvas ? 19 : 22) : 17) * fontScale),
                      },
                    ]}
                    numberOfLines={2}
                  >
                    {bookTitle}
                  </Text>
                  <Text
                    style={[
                      styles.coverSubTitle,
                      {
                        color: currentTheme.accent,
                        ...fontStyle,
                        fontSize: Math.round((isViewer ? (isCompactViewer ? 10.5 : 12) : isFull ? (isCompactCanvas ? 9.5 : 11) : 8.5) * fontScale),
                        marginBottom: isCompactCanvas || isCompactViewer ? 2 : 5,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {bookSubtitle}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.coverPhotoFrameBox, { width: photoBoxWidth, height: photoBoxHeight }]}
                  onPress={() => handleOpenPhotoPicker('cover')}
                  activeOpacity={0.85}
                >
                  {effectiveCoverPhoto ? (
                    <Image source={{ uri: effectiveCoverPhoto }} style={styles.coverPhotoImg} resizeMode="cover" />
                  ) : (
                    <View style={styles.coverPhotoEmptyPlaceholder}>
                      <Camera size={isCompactCanvas ? 22 : 26} color={currentTheme.accent} />
                      <Text style={[styles.coverPhotoEmptyText, { color: currentTheme.accent }, isCompactCanvas && { fontSize: 8.5 }]}>표지 사진</Text>
                    </View>
                  )}
                  <View style={styles.coverPhotoBadge}>
                    <Text style={[styles.coverPhotoBadgeText, isCompactCanvas && { fontSize: 7.5 }]}>대표 사진 📸</Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.coverFooterArea}
                  onPress={handleOpenEditTitleModal}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[
                      styles.coverFamilySignature,
                      {
                        color: currentTheme.text,
                        ...fontStyle,
                        fontSize: Math.round((isCompactCanvas ? 8.5 : 9.5) * fontScale),
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {coverSignature || '우리 가족의 따뜻한 이야기'}
                  </Text>
                  <Text style={[styles.coverHardcoverFootnote, (isCompactCanvas || isCompactViewer) && { fontSize: 7, marginTop: 1 }]}>
                    16P Hardcover 양장제본 · 랑데뷰 160g
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {coverStyle === 'full' && (
            <TouchableOpacity
              style={styles.coverFullPhotoContainer}
              onPress={() => handleOpenPhotoPicker('cover')}
              activeOpacity={0.88}
            >
              {effectiveCoverPhoto ? (
                <Image source={{ uri: effectiveCoverPhoto }} style={styles.coverPhotoImg} resizeMode="cover" />
              ) : (
                <View style={styles.coverPhotoEmptyPlaceholder}>
                  <Camera size={32} color="#A8A29E" />
                  <Text style={styles.coverPhotoEmptyText}>표지 사진</Text>
                </View>
              )}
              <TouchableOpacity
                style={styles.coverFullPhotoOverlay}
                onPress={handleOpenEditTitleModal}
                activeOpacity={0.8}
              >
                <Text style={[styles.coverFullTitle, { ...fontStyle, fontSize: Math.round((isViewer ? 20 : isFull ? 17 : 14) * fontScale) }]} numberOfLines={2}>
                  {bookTitle}
                </Text>
                <Text style={[styles.coverFullSub, { ...fontStyle, fontSize: Math.round((isViewer ? 12 : 10.5) * fontScale) }]} numberOfLines={1}>
                  {bookSubtitle}
                </Text>
              </TouchableOpacity>
              {!isViewer && (
                <View style={styles.coverPhotoBadge}>
                  <Text style={styles.coverPhotoBadgeText}>풀블리드 화보형 📸</Text>
                </View>
              )}
            </TouchableOpacity>
          )}

          {coverStyle === 'minimal' && (
            <View style={styles.coverMinimalContainer}>
              <View style={styles.coverMinimalCenter}>
                <Heart size={isCompactCanvas ? 22 : 28} color={currentTheme.accent} style={{ marginBottom: isCompactCanvas ? 8 : 12 }} />
                <TouchableOpacity
                  onPress={handleOpenEditTitleModal}
                  activeOpacity={0.75}
                  style={{ alignItems: 'center' }}
                >
                  <Text
                    style={[styles.coverMinimalTitle, { color: currentTheme.text, ...fontStyle, fontSize: Math.round((isViewer ? 22 : isFull ? 19 : 15) * fontScale) }]}
                    numberOfLines={2}
                  >
                    {bookTitle}
                  </Text>
                  <View style={[styles.coverMinimalHairline, { backgroundColor: currentTheme.accent }]} />
                  <Text
                    style={[styles.coverMinimalSub, { color: currentTheme.accent, ...fontStyle, fontSize: Math.round((isViewer ? 13 : isFull ? 11.5 : 10) * fontScale) }]}
                    numberOfLines={2}
                  >
                    {bookSubtitle}
                  </Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                onPress={handleOpenEditTitleModal}
                activeOpacity={0.75}
                style={{ alignItems: 'center' }}
              >
                <Text style={[styles.coverFamilySignature, { color: currentTheme.text, ...fontStyle }, isCompactCanvas && { fontSize: 8.5 }]}>
                  {coverSignature || '우리 가족의 따뜻한 이야기'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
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
            <Text style={styles.colophonText}>판형: 150×210mm A5 세로형 16P 하드커버 양장제본</Text>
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
                  <Image source={{ uri: primaryPhotoUri }} style={styles.slotImageFull} resizeMode="cover" />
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
                  <Image source={{ uri: secondaryPhotoUri }} style={styles.slotImageFull} resizeMode="cover" />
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
                <Image source={{ uri: primaryPhotoUri }} style={styles.slotImageFull} resizeMode="cover" />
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

      if (selectedThemeId === 'storybook') {
        const firstTopic = displayTopics[0];
        const speakerLines = firstTopic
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
            <Image source={{ uri: hybridPhotoUri }} style={styles.slotImageFull} resizeMode="cover" />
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
          <Text style={styles.headerBookTitle}>{currentVolObj.label}</Text>
          {saveStatus === 'saving' ? (
            <View style={{ backgroundColor: '#F5F5F4', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, marginLeft: 4 }}>
              <Text style={{ fontSize: 9, fontWeight: '700', color: '#78716C' }}>저장 중</Text>
            </View>
          ) : saveStatus === 'saved' ? (
            <View style={{ backgroundColor: '#F0FDF4', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, marginLeft: 4 }}>
              <Text style={{ fontSize: 9, fontWeight: '700', color: '#15803D' }}>저장됨 ✓</Text>
            </View>
          ) : null}
          {isVolumeLocked && (
            <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 5, paddingVertical: 2, borderRadius: 6, marginLeft: 4 }}>
              <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#15803D' }}>발간 완료</Text>
            </View>
          )}
          <ChevronDown size={13} color="#78716C" style={{ marginLeft: 2 }} />
        </TouchableOpacity>

        {/* 우측 컨트롤: 주문내역 + 한 장씩 / 전체 보기 전환 */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <TouchableOpacity
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: '#FFFFFF',
              borderWidth: 1,
              borderColor: '#E7E5E4',
              paddingHorizontal: 7,
              paddingVertical: 5,
              borderRadius: 9,
            }}
            onPress={handleOpenOrderHistory}
            activeOpacity={0.8}
          >
            <Package size={11} color="#1C1917" style={{ marginRight: 3 }} />
            <Text style={{ fontSize: 10, fontWeight: '700', color: '#1C1917' }}>주문</Text>
          </TouchableOpacity>

          <View style={styles.headerModeSwitcher}>
            <TouchableOpacity
              style={[styles.headerModeTab, studioViewMode === 'layout' && styles.headerModeTabActive]}
              onPress={() => setStudioViewMode('layout')}
              activeOpacity={0.8}
            >
              <BookOpen size={11} color={studioViewMode === 'layout' ? colors.primary : colors.text.secondary} style={{ marginRight: 2 }} />
              <Text style={[styles.headerModeTabText, studioViewMode === 'layout' && styles.headerModeTabTextActive]}>
                한 장씩
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.headerModeTab, studioViewMode === 'scroll' && styles.headerModeTabActive]}
              onPress={() => setStudioViewMode('scroll')}
              activeOpacity={0.8}
            >
              <Scroll size={11} color={studioViewMode === 'scroll' ? colors.primary : colors.text.secondary} style={{ marginRight: 2 }} />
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
          {/* 통합 스마트 컨트롤 HUD 바 */}
          <View style={styles.canvasHudBar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.canvasHudScrollContent}
            >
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
                        Alert.alert('사진 완성 ✨', '표지와 모든 내지 사진(8/8장)이 모두 채워져 있어요!');
                      }
                    }}
                    activeOpacity={0.8}
                  >
                    <CheckCircle2
                      size={12}
                      color={photoCompletionInfo.filledCount === photoCompletionInfo.totalCount ? '#16A34A' : '#FF6B47'}
                      style={{ marginRight: 4 }}
                    />
                    <Text
                      style={[
                        styles.hudChipText,
                        photoCompletionInfo.filledCount === photoCompletionInfo.totalCount && { color: '#15803D' },
                      ]}
                    >
                      완성도 {photoCompletionInfo.filledCount}/{photoCompletionInfo.totalCount}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.hudChip, { backgroundColor: '#FFF5F2', borderColor: '#FFD5CC' }]}
                    onPress={handleAutoFillEmptyPhotos}
                    activeOpacity={0.8}
                  >
                    <Wand2 size={11} color="#FF6B47" style={{ marginRight: 4 }} />
                    <Text style={[styles.hudChipText, { color: '#FF6B47', fontWeight: '800' }]}>자동 채우기</Text>
                  </TouchableOpacity>
                </>
              )}

              {/* 테마 선택 칩 */}
              <TouchableOpacity
                style={styles.hudChip}
                onPress={() => (isVolumeLocked ? showLockedAlert() : setThemePickerModalVisible(true))}
                activeOpacity={0.8}
              >
                <Palette size={12} color={currentTheme.accent} style={{ marginRight: 4 }} />
                <Text style={styles.hudChipText}>{currentTheme.name}</Text>
                <ChevronDown size={11} color="#78716C" style={{ marginLeft: 3 }} />
              </TouchableOpacity>

              {/* 폰트 & 크기 선택 칩 */}
              <TouchableOpacity
                style={styles.hudChip}
                onPress={() => (isVolumeLocked ? showLockedAlert() : setFontPickerModalVisible(true))}
                activeOpacity={0.8}
              >
                <Type size={12} color="#FF6B47" style={{ marginRight: 4 }} />
                <Text style={styles.hudChipText}>
                  {bookFontFamily === 'serif' ? '명조' : bookFontFamily === 'sans' ? '고딕' : '손글씨'} · {bookFontSize === 'small' ? '소' : bookFontSize === 'large' ? '대' : '중'}
                </Text>
                <ChevronDown size={11} color="#78716C" style={{ marginLeft: 3 }} />
              </TouchableOpacity>

              {/* 낱장 페이지 선택 드롭다운 & 1페이지씩 넘김 화살표 */}
              <View style={styles.hudPageGroup}>
                <TouchableOpacity
                  style={[styles.hudArrowMini, currentPageNum === 0 && { opacity: 0.3 }]}
                  disabled={currentPageNum === 0}
                  onPress={() => handleGoToPage(currentPageNum - 1)}
                  activeOpacity={0.7}
                >
                  <ChevronLeft size={13} color="#1C1917" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.hudPageDropdown}
                  onPress={() => setPagePickerModalVisible(true)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.hudPageDropdownText}>
                    {currentPageNum === 0 ? '📘 겉표지' : `P.${currentPageNum} / ${TOTAL_PHOTOBOOK_PAGES}P`}
                  </Text>
                  <ChevronDown size={10} color="#78716C" style={{ marginLeft: 3 }} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.hudArrowMini, currentPageNum === TOTAL_PHOTOBOOK_PAGES && { opacity: 0.3 }]}
                  disabled={currentPageNum === TOTAL_PHOTOBOOK_PAGES}
                  onPress={() => handleGoToPage(currentPageNum + 1)}
                  activeOpacity={0.7}
                >
                  <ChevronRight size={13} color="#1C1917" />
                </TouchableOpacity>
              </View>

              {/* 크게 보기 (1:1 전체화면 뷰어) 버튼 */}
              <TouchableOpacity
                style={styles.singlePageViewerJumpBtn}
                onPress={() => handleOpenFullViewer(currentPageNum)}
                activeOpacity={0.8}
              >
                <Eye size={12} color="#FFFFFF" style={{ marginRight: 4 }} />
                <Text style={styles.singlePageViewerJumpBtnText}>크게 보기</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>

          {/* 가로 스크롤 페이징 캔버스 */}
          <ScrollView
            style={styles.canvasScrollView}
            contentContainerStyle={styles.canvasScrollContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={{ position: 'relative', width: windowWidth || Dimensions.get('window').width, justifyContent: 'center' }}>
              <ScrollView
                ref={pageScrollRef}
                horizontal
                pagingEnabled
                scrollEventThrottle={16}
                showsHorizontalScrollIndicator={false}
                onScroll={handlePageScroll}
                onMomentumScrollEnd={handleMomentumScrollEnd}
                onScrollEndDrag={handleMomentumScrollEnd}
                style={{ width: windowWidth || Dimensions.get('window').width }}
                contentContainerStyle={{ alignItems: 'center' }}
              >
                {PAGES_LIST.map((p) => {
                  const winW = windowWidth || Dimensions.get('window').width;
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
                  <Text style={[styles.formatSectionLabel, { marginBottom: 8 }]}>표지 디자인 스타일:</Text>
                  <View style={styles.formatSegmentContainer}>
                    {[
                      { id: 'storybook', label: '그림책', icon: BookOpen },
                      { id: 'classic', label: '액자형', icon: Camera },
                      { id: 'full', label: '화보형', icon: Image },
                      { id: 'minimal', label: '타이포', icon: Type },
                    ].map((styleItem) => {
                      const isSelected = coverStyle === styleItem.id;
                      const IconComp = styleItem.icon === Image ? Sparkles : styleItem.icon;
                      return (
                        <TouchableOpacity
                          key={styleItem.id}
                          style={[styles.formatSegmentTab, isSelected && styles.formatSegmentTabActive]}
                          onPress={() => {
                            setCoverStyle(styleItem.id);
                            broadcastPhotobookChange({ coverStyle: styleItem.id });
                          }}
                          activeOpacity={0.8}
                        >
                          <IconComp size={12} color={isSelected ? '#FF6B47' : '#78716C'} style={{ marginRight: 4 }} />
                          <Text style={[styles.formatSegmentTabText, isSelected && styles.formatSegmentTabTextActive]}>
                            {styleItem.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={[styles.dockSubActionRow, { marginTop: 10, marginBottom: 0 }]}>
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
                      ? '12,000 P · 100% 무료 실물 도서 교환'
                      : usedPoints > 0
                      ? `-${usedPoints.toLocaleString()}P 할인 + ${cashDiff.toLocaleString()}원 실물 주문`
                      : '12,000원 · 15×21cm A5 양장본 실물 주문'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        </>
      ) : (
        /* 스크롤 형식: 표지부터 16P까지 세로 연속 피드로 완독 감상 */
        <ScrollView
          style={styles.previewScrollFeed}
          contentContainerStyle={styles.previewScrollFeedContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.previewCoverCard, { backgroundColor: currentTheme.bg, borderColor: currentTheme.border, width: a5CanvasWidth, height: a5CanvasHeight }]}>
            {renderCoverPage(true)}
          </View>

          {SPREAD_DEFINITIONS.map((sDef, sIdx) => (
            <View key={sDef.spreadIndex} style={styles.previewSpreadFeedBlock}>
              <View style={styles.previewSpreadSectionHeader}>
                <View style={styles.previewSpreadTag}>
                  <Text style={styles.previewSpreadTagText}>P.{sDef.leftPage} - P.{sDef.rightPage}</Text>
                </View>
              </View>

              <View style={[styles.previewPageSingleCard, { backgroundColor: currentTheme.bg, borderColor: currentTheme.border, width: a5CanvasWidth, height: a5CanvasHeight }]}>
                <View style={styles.previewPageNumBadge}>
                  <Text style={styles.previewPageNumBadgeText}>P.{sDef.leftPage}</Text>
                </View>
                <View style={styles.previewPageSingleInner}>
                  {renderPage(sIdx, 'left', true)}
                </View>
              </View>

              <View style={[styles.previewPageSingleCard, { backgroundColor: currentTheme.bg, borderColor: currentTheme.border, width: a5CanvasWidth, height: a5CanvasHeight }]}>
                <View style={styles.previewPageNumBadge}>
                  <Text style={styles.previewPageNumBadgeText}>P.{sDef.rightPage}</Text>
                </View>
                <View style={styles.previewPageSingleInner}>
                  {renderPage(sIdx, 'right', true)}
                </View>
              </View>
            </View>
          ))}

          <View style={styles.previewBottomCtaCard}>
            <Text style={styles.previewBottomCtaTitle}>
              {isVolumeLocked ? '우리 가족의 소중한 완성본 도서 📖' : '우리 가족만의 15×21cm A5 이야기책 📖'}
            </Text>
            <Text style={styles.previewBottomCtaSub}>
              {isVolumeLocked
                ? '이 책은 실물 양장본 발간 및 인쇄 주문이 완료되어 영구 보존 모드로 열람됩니다.\n새로운 가족의 추억은 다음 권차에서 계속 만들어보세요!'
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
                    ? '가족 포인트 12,000 P로 실물 양장본 도서 100% 무료 교환하기 🎁'
                    : usedPoints > 0
                    ? `가족 포인트 -${usedPoints.toLocaleString()}P 할인받고 ${cashDiff.toLocaleString()}원 주문하기 📦`
                    : '12,000원에 실물 양장본 도서 주문하기 📦'}
                </Text>
              </TouchableOpacity>
            )}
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
        windowWidth={windowWidth}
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
