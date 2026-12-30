import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Image,
  Modal,
  TextInput,
  Alert,
  Platform,
  ActivityIndicator,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {
  Sparkles,
  X,
  Award,
  Check,
  Calendar,
  Camera,
  CheckCircle2,
  Bookmark,
  ChevronDown,
  FileText,
  Wand2,
  MessageSquare,
  Search,
  Plus,
  QrCode,
  Lock,
  Palette,
} from 'lucide-react-native';
import { supabase } from '../../lib/supabase';
import { generatePhotobookEssay } from '../../services/geminiService';
import {
  SPREAD_DEFINITIONS,
  MONTHLY_INTERVIEW_TOPICS_PRESET,
  CAPTION_PRESETS_POOL,
} from './photobookConstants';
import styles from './PhotobookStyles';
import { PhotobookVolumeOption } from './usePhotobookSync';
import {
  filterPhotobookChatPhotos,
  buildColorCollageUri,
  PhotobookChatPhotoColorSpec,
  PhotobookChatPhotoItem,
  PhotobookPhotoTrayFilter,
} from './photobookPhotoHelpers';
import PhotobookPhotoContent from './PhotobookPhotoContent';
import type { WeeklyColorArchiveEntry } from '../feed/colorChallengeConstants';

export type { PhotobookChatPhotoColorSpec, PhotobookChatPhotoItem };

export interface PhotobookEditorModalsProps {
  asOverlay?: boolean;
  effectiveFamilyId: string;

  // 1. 사진 트레이 모달
  photoPickerVisible: boolean;
  setPhotoPickerVisible: (v: boolean) => void;
  activePhotoSlotIndex: number | 'cover';
  currentSpreadIndex: number;
  customGalleryPhotos: string[];
  setCustomGalleryPhotos: React.Dispatch<React.SetStateAction<string[]>>;
  chatPhotos: PhotobookChatPhotoItem[];
  weeklyColorCollages?: WeeklyColorArchiveEntry[];
  spreadPhotos: Record<string | number, string[]>;
  setSpreadPhotos: React.Dispatch<React.SetStateAction<Record<string | number, string[]>>>;
  setCoverPhoto: React.Dispatch<React.SetStateAction<string | null>>;
  getSpreadPhotos: (sIdx: number) => string[];

  // 2. 권차 선택 모달
  volumePickerModalVisible: boolean;
  setVolumePickerModalVisible: (v: boolean) => void;
  volumeList: PhotobookVolumeOption[];
  selectedVolume: string;
  orderedVolumeIds: string[];
  handleSwitchVolume: (volId: string, volObj?: any) => void;
  handleAddNewVolume: () => void;

  // 3. 제목 편집 모달
  editTitleModalVisible: boolean;
  setEditTitleModalVisible: (v: boolean) => void;
  coverStyle: string;
  bookTitle: string;
  setBookTitle: React.Dispatch<React.SetStateAction<string>>;
  bookSubtitle: string;
  setBookSubtitle: React.Dispatch<React.SetStateAction<string>>;
  coverSignature: string;
  setCoverSignature: React.Dispatch<React.SetStateAction<string>>;

  // 4. AI 에세이 모달
  aiEssayModalVisible: boolean;
  setAiEssayModalVisible: (v: boolean) => void;
  targetEssayType: string;
  prologueEssay: string;
  setPrologueEssay: React.Dispatch<React.SetStateAction<string>>;
  epilogueEssay: string;
  setEpilogueEssay: React.Dispatch<React.SetStateAction<string>>;
  spreadCaptions: Record<string | number, string>;
  setSpreadCaptions: React.Dispatch<React.SetStateAction<Record<string | number, string>>>;
  isStorybookMode: boolean;
  activeFamilyList: any[];

  // 5. 스몰톡 질문 교체 모달
  topicPickerModalVisible: boolean;
  setTopicPickerModalVisible: (v: boolean) => void;
  selectedTopicSlot: number;
  setSelectedTopicSlot: React.Dispatch<React.SetStateAction<number>>;
  currentPageNum: number;
  activeSingleSide: 'left' | 'right';
  getPageFormat: (sIdx: number, side: string) => string;
  handleSetPageFormat: (newFormat: string, targetPage?: number) => void;
  currentInterviewTopics: any[];
  customSpreadTopics: Record<string | number, any>;
  setCustomSpreadTopics: React.Dispatch<React.SetStateAction<Record<string | number, any>>>;
  smallTalkArchiveList: any[];

  // 6. 부록 모달
  appendixModalVisible: boolean;
  setAppendixModalVisible: (v: boolean) => void;
  answeredSmallTalkCount: number;

  // 공통 실시간 브로드캐스트
  broadcastPhotobookChange: (updatedPartial?: any) => void;
}

export default function PhotobookEditorModals({
  asOverlay = false,
  effectiveFamilyId,
  photoPickerVisible,
  setPhotoPickerVisible,
  activePhotoSlotIndex,
  currentSpreadIndex,
  customGalleryPhotos,
  setCustomGalleryPhotos,
  chatPhotos,
  weeklyColorCollages = [],
  spreadPhotos,
  setSpreadPhotos,
  setCoverPhoto,
  getSpreadPhotos,
  volumePickerModalVisible,
  setVolumePickerModalVisible,
  volumeList,
  selectedVolume,
  orderedVolumeIds,
  handleSwitchVolume,
  handleAddNewVolume,
  editTitleModalVisible,
  setEditTitleModalVisible,
  coverStyle,
  bookTitle,
  setBookTitle,
  bookSubtitle,
  setBookSubtitle,
  coverSignature,
  setCoverSignature,
  aiEssayModalVisible,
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
  topicPickerModalVisible,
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
  appendixModalVisible,
  setAppendixModalVisible,
  answeredSmallTalkCount,
  broadcastPhotobookChange,
}: PhotobookEditorModalsProps) {
  // 사진 트레이 가족 사진 필터 상태 ('전체' | '컬러 챌린지')
  const [photoTrayFilter, setPhotoTrayFilter] = useState<PhotobookPhotoTrayFilter>('all');

  useEffect(() => {
    if (!photoPickerVisible) {
      setPhotoTrayFilter('all');
    }
  }, [photoPickerVisible]);

  const safeChatPhotos = useMemo(
    () => (Array.isArray(chatPhotos) ? chatPhotos : []),
    [chatPhotos]
  );

  const colorChallengePhotos = useMemo(
    () => filterPhotobookChatPhotos(safeChatPhotos, 'color_challenge'),
    [safeChatPhotos]
  );

  const safeColorCollages = useMemo(
    () => (Array.isArray(weeklyColorCollages) ? weeklyColorCollages.filter((e) => e?.collagePhotos?.length > 0) : []),
    [weeklyColorCollages]
  );

  const colorCollagesByWeekKey = useMemo(() => {
    const map: Record<string, WeeklyColorArchiveEntry> = {};
    for (const entry of safeColorCollages) {
      map[entry.weekKey] = entry;
    }
    return map;
  }, [safeColorCollages]);

  const displayedChatPhotos = useMemo(
    () => filterPhotobookChatPhotos(safeChatPhotos, photoTrayFilter),
    [safeChatPhotos, photoTrayFilter]
  );

  // 제목 편집 모달 내부 입력 상태 (타이핑 시 메인 캔버스 리렌더링 격리)
  // 모달이 닫힘→열림으로 전환되는 순간에만 초기화하여 작성 중 원격 실시간 동기화로 입력값이 덮어씌워지는 문제 방지
  const [tempTitle, setTempTitle] = useState(bookTitle);
  const [tempSubtitle, setTempSubtitle] = useState(bookSubtitle);
  const [tempSignature, setTempSignature] = useState(coverSignature);
  const prevEditTitleVisibleRef = useRef(false);

  useEffect(() => {
    const justOpened = editTitleModalVisible && !prevEditTitleVisibleRef.current;
    prevEditTitleVisibleRef.current = editTitleModalVisible;
    if (justOpened) {
      setTempTitle(bookTitle);
      setTempSubtitle(bookSubtitle);
      setTempSignature(coverSignature);
    }
  }, [editTitleModalVisible, bookTitle, bookSubtitle, coverSignature]);

  // AI 에세이 모달 내부 입력/로딩 상태
  const [customEssayInput, setCustomEssayInput] = useState('');
  const [isGeneratingAiEssay, setIsGeneratingAiEssay] = useState(false);
  const prevAiEssayVisibleRef = useRef(false);
  const prevEssayTypeRef = useRef(targetEssayType);

  useEffect(() => {
    const justOpened = aiEssayModalVisible && !prevAiEssayVisibleRef.current;
    const typeChangedWhileOpen = aiEssayModalVisible && prevEssayTypeRef.current !== targetEssayType;
    prevAiEssayVisibleRef.current = aiEssayModalVisible;
    prevEssayTypeRef.current = targetEssayType;

    if (!justOpened && !typeChangedWhileOpen) return;
    if (targetEssayType === 'prologue') {
      setCustomEssayInput(prologueEssay);
    } else if (targetEssayType === 'epilogue') {
      setCustomEssayInput(epilogueEssay);
    } else if (String(targetEssayType).startsWith('spread_')) {
      const sIdxNum = Number(String(targetEssayType).replace('spread_', ''));
      const existing = spreadCaptions[sIdxNum];
      const fallbackPreset =
        CAPTION_PRESETS_POOL.storybook[
          (sIdxNum - 1 + CAPTION_PRESETS_POOL.storybook.length) %
            CAPTION_PRESETS_POOL.storybook.length
        ];
      setCustomEssayInput(existing || fallbackPreset);
    }
  }, [aiEssayModalVisible, targetEssayType, prologueEssay, epilogueEssay, spreadCaptions]);

  // 스몰톡 문답 교체 모달 내부 검색·필터 상태
  const [topicSearchQuery, setTopicSearchQuery] = useState('');
  const [selectedArchiveMonth, setSelectedArchiveMonth] = useState<string>('all');
  const [isMonthPickerExpanded, setIsMonthPickerExpanded] = useState<boolean>(false);

  const availableArchiveMonths = useMemo(() => {
    const monthMap = new Map<
      string,
      { id: string; label: string; year: number; month: number; count: number }
    >();
    (smallTalkArchiveList || []).forEach((item: any) => {
      const ym = item.yearMonth || (item.date ? String(item.date).slice(0, 7) : '');
      if (ym && ym.includes('-')) {
        const parts = ym.split('-');
        const year = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10);
        const label = item.yearMonthLabel || `${year}년 ${month}월`;
        const cur = monthMap.get(ym);
        if (cur) {
          cur.count += 1;
        } else {
          monthMap.set(ym, { id: ym, label, year, month, count: 1 });
        }
      }
    });
    return Array.from(monthMap.values()).sort((a, b) => b.id.localeCompare(a.id));
  }, [smallTalkArchiveList]);

  const groupedArchiveYears = useMemo(() => {
    const groups: Record<
      number,
      { id: string; label: string; year: number; month: number; count: number }[]
    > = {};
    availableArchiveMonths.forEach((m) => {
      if (!groups[m.year]) groups[m.year] = [];
      groups[m.year].push(m);
    });
    return Object.keys(groups)
      .map(Number)
      .sort((a, b) => b - a)
      .map((year) => ({
        year,
        months: groups[year].sort((a, b) => b.month - a.month),
      }));
  }, [availableArchiveMonths]);

  const currentMonthInfo = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const curMonthId = `${curYear}-${String(curMonth + 1).padStart(2, '0')}`;
    const curMatch = availableArchiveMonths.find((m) => m.id === curMonthId);
    return {
      id: curMonthId,
      label: `현재달 (${curMonth + 1}월)`,
      year: curYear,
      month: curMonth + 1,
      count: curMatch ? curMatch.count : 0,
    };
  }, [availableArchiveMonths]);

  const selectedArchiveMonthLabel = useMemo(() => {
    if (selectedArchiveMonth === 'all') return '전체 기간';
    const found = availableArchiveMonths.find((m) => m.id === selectedArchiveMonth);
    return found ? found.label : selectedArchiveMonth;
  }, [selectedArchiveMonth, availableArchiveMonths]);

  const filteredArchiveList = useMemo(() => {
    return (smallTalkArchiveList || []).filter((item: any) => {
      if (selectedArchiveMonth !== 'all') {
        const ym = item.yearMonth || (item.date ? String(item.date).slice(0, 7) : '');
        if (ym !== selectedArchiveMonth) return false;
      }
      if (topicSearchQuery.trim()) {
        const query = topicSearchQuery.trim().toLowerCase();
        const topicText = (item.topic || '').toLowerCase();
        return topicText.includes(query);
      }
      return true;
    });
  }, [smallTalkArchiveList, selectedArchiveMonth, topicSearchQuery]);

  // 사진 선택 핸들러
  const handleSelectPhoto = (photoUri: string) => {
    if (activePhotoSlotIndex === 'cover') {
      setCoverPhoto(photoUri);
      setPhotoPickerVisible(false);
      // 로컬 파일 경로(file://)는 다른 가족 기기(PC 등)에서 열 수 없으므로 브로드캐스트하지 않음
      if (photoUri && !photoUri.startsWith('file://')) {
        broadcastPhotobookChange({ coverPhoto: photoUri });
      }
      return;
    }
    const currentPhotos = getSpreadPhotos(currentSpreadIndex);
    const updated = [...(spreadPhotos[currentSpreadIndex] || currentPhotos)];
    updated[activePhotoSlotIndex] = photoUri;
    const nextSpreadPhotos = { ...spreadPhotos, [currentSpreadIndex]: updated };
    setSpreadPhotos(nextSpreadPhotos);
    setPhotoPickerVisible(false);
    if (photoUri && !photoUri.startsWith('file://')) {
      broadcastPhotobookChange({ spreadPhotos: nextSpreadPhotos });
    }
  };

  // 본인 기기 사진첩(갤러리)에서 직접 사진 불러오기 (크로스 디바이스 클라우드 동기화 지원)
  const handlePickFromDeviceGallery = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('권한 필요', '포토북에 사진을 수록하려면 사진첩(갤러리) 접근 권한이 필요합니다.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.88,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const localPickedUri = asset.uri;

        // 1. 현재 사용자 기기 화면에만 즉각 반영 (원격 가족에게는 업로드 완료 후 정규 https:// URL로 전송)
        if (activePhotoSlotIndex === 'cover') {
          setCoverPhoto(localPickedUri);
          setPhotoPickerVisible(false);
        } else {
          const currentPhotos = getSpreadPhotos(currentSpreadIndex);
          const updated = [...(spreadPhotos[currentSpreadIndex] || currentPhotos)];
          updated[activePhotoSlotIndex] = localPickedUri;
          setSpreadPhotos({ ...spreadPhotos, [currentSpreadIndex]: updated });
          setPhotoPickerVisible(false);
        }

        // 2. 다른 가족 기기(PC, 다른 스마트폰)에서도 열릴 수 있도록 Supabase Storage 업로드 시도
        let cloudPhotoUrl: string | null = null;
        try {
          if (effectiveFamilyId && effectiveFamilyId !== 'default-family' && asset.base64) {
            const fileName = `${effectiveFamilyId}/photobook_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.jpg`;

            // 크로스 플랫폼 바이너리 바이트 변환 (React Native & Web 호환)
            const cleanB64 = asset.base64.replace(/^data:image\/[a-zA-Z0-9.+_-]+;base64,/, '');
            const binary = atob(cleanB64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) {
              bytes[i] = binary.charCodeAt(i);
            }

            const { error: uploadError } = await supabase.storage
              .from('family-photos')
              .upload(fileName, bytes, {
                cacheControl: '3600',
                upsert: true,
                contentType: 'image/jpeg',
              });

            if (!uploadError) {
              const {
                data: { publicUrl },
              } = supabase.storage.from('family-photos').getPublicUrl(fileName);
              if (publicUrl) cloudPhotoUrl = publicUrl;
            } else {
              console.warn('⚠️ Supabase Storage 업로드 오류 (버킷 및 정책 확인 필요):', uploadError.message);
            }
          }
        } catch (uploadErr) {
          console.warn('⚠️ 포토북 사진 클라우드 변환 안내:', uploadErr);
        }

        // 3. 클라우드 URL 생성 성공 시 원격 가족 브로드캐스트 + DB 동기화
        if (cloudPhotoUrl) {
          const nextList = [
            cloudPhotoUrl,
            ...customGalleryPhotos.filter(
              (u) => u && !u.startsWith('file://') && u !== cloudPhotoUrl
            ),
          ];
          setCustomGalleryPhotos(nextList);
          if (activePhotoSlotIndex === 'cover') {
            setCoverPhoto(cloudPhotoUrl);
            broadcastPhotobookChange({
              customGalleryPhotos: nextList,
              coverPhoto: cloudPhotoUrl,
            });
          } else {
            const currentPhotos = getSpreadPhotos(currentSpreadIndex);
            const updated = [...(spreadPhotos[currentSpreadIndex] || currentPhotos)];
            updated[activePhotoSlotIndex] = cloudPhotoUrl;
            const nextSpreadPhotos = { ...spreadPhotos, [currentSpreadIndex]: updated };
            setSpreadPhotos(nextSpreadPhotos);
            broadcastPhotobookChange({
              customGalleryPhotos: nextList,
              spreadPhotos: nextSpreadPhotos,
            });
          }
        } else if (effectiveFamilyId && effectiveFamilyId !== 'default-family') {
          Alert.alert(
            '사진 클라우드 저장 실패',
            '네트워크 또는 저장소 오류로 사진이 서버에 업로드되지 않았습니다.\n이 상태로 주문하면 인쇄 본에 해당 사진이 누락될 수 있으니, 잠시 후 사진을 다시 선택해 주세요.'
          );
        }
      }
    } catch (err) {
      console.warn('사진첩 선택 오류:', err);
      Alert.alert('오류', '사진첩에서 사진을 가져오는 중 오류가 발생했습니다.');
    }
  };

  // 사진첩에서 가져온 사진 목록에서 삭제하기
  const handleDeleteCustomPhoto = (targetUri: string) => {
    Alert.alert(
      '사진 삭제',
      '사진첩 등록 목록에서 이 사진을 삭제하시겠습니까?\n(이미 포토북 페이지에 수록된 사진은 유지됩니다)',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '삭제',
          style: 'destructive',
          onPress: () => {
            const nextList = customGalleryPhotos.filter((u) => u !== targetUri);
            setCustomGalleryPhotos(nextList);
            broadcastPhotobookChange({ customGalleryPhotos: nextList });
          },
        },
      ]
    );
  };

  // AI 프롤로그(P.1) & 에필로그(P.16) 문학 에세이 실시간 집필 (geminiService 위임)
  const handleGenerateAiEssay = async (type: string = targetEssayType) => {
    setIsGeneratingAiEssay(true);

    const topicSnippets: string[] = [];
    if (Array.isArray(smallTalkArchiveList) && smallTalkArchiveList.length > 0) {
      smallTalkArchiveList.slice(0, 6).forEach((item: any) => {
        let ansStr = '';
        if (Array.isArray(item.answers)) {
          ansStr = item.answers
            .slice(0, 3)
            .map(
              (a: any) => `${a.user_name || a.name || '가족'}: "${a.response_text || a.text || ''}"`
            )
            .join(', ');
        }
        topicSnippets.push(`- 질문: "${item.topic}" ${ansStr ? `(답변: ${ansStr})` : ''}`);
      });
    } else {
      MONTHLY_INTERVIEW_TOPICS_PRESET.slice(0, 3).forEach((monthSet) => {
        monthSet.forEach((t) => {
          topicSnippets.push(`- 질문: "${t.topic}"`);
        });
      });
    }

    const memberNames = activeFamilyList.map((m) => m.name || m.role).join(', ');
    const essayText = await generatePhotobookEssay({
      type: type === 'epilogue' ? 'epilogue' : 'prologue',
      memberNames,
      topicSnippets,
      style: isStorybookMode ? 'storybook' : 'essay',
    });

    setCustomEssayInput(essayText);
    setIsGeneratingAiEssay(false);
  };

  const handleApplyAiEssay = (textToApply?: string) => {
    const finalTxt = textToApply !== undefined ? textToApply : customEssayInput;
    if (targetEssayType === 'prologue') {
      setPrologueEssay(finalTxt);
      broadcastPhotobookChange({ prologueEssay: finalTxt });
    } else if (targetEssayType === 'epilogue') {
      setEpilogueEssay(finalTxt);
      broadcastPhotobookChange({ epilogueEssay: finalTxt });
    } else if (String(targetEssayType).startsWith('spread_')) {
      const sIdxNum = Number(String(targetEssayType).replace('spread_', ''));
      const nextCaptions = { ...spreadCaptions, [sIdxNum]: finalTxt };
      setSpreadCaptions(nextCaptions);
      broadcastPhotobookChange({ spreadCaptions: nextCaptions });
    }
    setAiEssayModalVisible(false);
    Alert.alert(
      targetEssayType === 'prologue'
        ? '프롤로그 반영 완료 📖'
        : targetEssayType === 'epilogue'
        ? '에필로그 반영 완료 📖'
        : '그림책 문장 반영 완료 📖',
      '가족의 이야기가 실시간으로 도서에 수록되었습니다!'
    );
  };

  // 1. 사진 트레이 콘텐츠
  const renderPhotoPickerContent = () => (
    <View style={styles.modalBackdrop}>
      <View style={styles.pickerSheetCard}>
        <View style={styles.sheetHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sheetTitle}>포토북 수록 사진 선택</Text>
            <Text style={styles.sheetSub}>내 폰 사진첩이나 가족 피드 공유 사진 중 선택하세요.</Text>
          </View>
          <TouchableOpacity onPress={() => setPhotoPickerVisible(false)} style={styles.closeBtn}>
            <X size={20} color="#1C1917" />
          </TouchableOpacity>
        </View>

        {/* 📱 1. 내 사진첩에서 직접 불러오기 버튼 (Primary CTA) */}
        <TouchableOpacity
          style={styles.pickFromGalleryCtaBtn}
          onPress={handlePickFromDeviceGallery}
          activeOpacity={0.85}
        >
          <Camera size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
          <Text style={styles.pickFromGalleryCtaBtnText}>
            내 사진첩(갤러리)에서 사진 가져오기 📱
          </Text>
        </TouchableOpacity>

        <ScrollView contentContainerStyle={styles.photoGridScroll} showsVerticalScrollIndicator={false}>
          {/* A. 내 사진첩에서 최근 불러온 사진 목록 */}
          {customGalleryPhotos.length > 0 && (
            <View style={{ width: '100%', marginBottom: 18 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Text style={styles.photoTraySectionTitle}>
                  📱 사진첩에서 가져온 사진 ({customGalleryPhotos.length}장)
                </Text>
                <Text style={{ fontSize: 11, color: '#A8A29E', fontWeight: '600' }}>
                  ✕ 버튼으로 삭제 가능
                </Text>
              </View>
              <View style={styles.photoTrayGridRow}>
                {customGalleryPhotos
                  .filter((uri) => !(Platform.OS === 'web' && typeof uri === 'string' && uri.startsWith('file://')))
                  .map((uri, idx) => (
                    <View key={`custom-${idx}`} style={styles.gridThumbBox}>
                      <TouchableOpacity
                        style={{ width: '100%', height: '100%' }}
                        onPress={() => handleSelectPhoto(uri)}
                        activeOpacity={0.8}
                      >
                        <Image source={{ uri }} style={styles.gridThumbImage} resizeMode="cover" />
                      </TouchableOpacity>

                      {/* 우측 상단 삭제 (✕) 배지 버튼 */}
                      <TouchableOpacity
                        style={styles.deletePhotoBadgeBtn}
                        onPress={() => handleDeleteCustomPhoto(uri)}
                        activeOpacity={0.7}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <X size={11} color="#FFFFFF" strokeWidth={2.8} />
                      </TouchableOpacity>
                    </View>
                  ))}
              </View>
            </View>
          )}

          {/* B. 가족 피드 공유 사진 & 주간 컬러 콜라주 목록 */}
          <View style={{ width: '100%' }}>
            <Text style={styles.photoTraySectionTitle}>
              {photoTrayFilter === 'color_collage'
                ? `주간 컬러 콜라주 (${safeColorCollages.length}주)`
                : `가족 공유 사진 (${displayedChatPhotos.length}장)`}
            </Text>

            <View style={styles.photoTrayFilterRow}>
              <TouchableOpacity
                style={[
                  styles.photoTrayFilterChip,
                  photoTrayFilter === 'all' && styles.photoTrayFilterChipActive,
                ]}
                onPress={() => setPhotoTrayFilter('all')}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: photoTrayFilter === 'all' }}
              >
                <Text
                  style={[
                    styles.photoTrayFilterChipText,
                    photoTrayFilter === 'all' && styles.photoTrayFilterChipTextActive,
                  ]}
                >
                  전체 ({safeChatPhotos.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.photoTrayFilterChip,
                  photoTrayFilter === 'color_collage' && styles.photoTrayFilterChipActive,
                ]}
                onPress={() => setPhotoTrayFilter('color_collage')}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: photoTrayFilter === 'color_collage' }}
              >
                <Palette
                  size={13}
                  color={photoTrayFilter === 'color_collage' ? '#FF6B47' : '#78716C'}
                  strokeWidth={2.2}
                />
                <Text
                  style={[
                    styles.photoTrayFilterChipText,
                    photoTrayFilter === 'color_collage' && styles.photoTrayFilterChipTextActive,
                  ]}
                >
                  컬러 콜라주 ({safeColorCollages.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.photoTrayFilterChip,
                  photoTrayFilter === 'color_challenge' && styles.photoTrayFilterChipActive,
                ]}
                onPress={() => setPhotoTrayFilter('color_challenge')}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: photoTrayFilter === 'color_challenge' }}
              >
                <Text
                  style={[
                    styles.photoTrayFilterChipText,
                    photoTrayFilter === 'color_challenge' && styles.photoTrayFilterChipTextActive,
                  ]}
                >
                  컬러 챌린지 ({colorChallengePhotos.length})
                </Text>
              </TouchableOpacity>
            </View>

            {photoTrayFilter === 'color_collage' ? (
              safeColorCollages.length === 0 ? (
                <View style={styles.emptyNotice}>
                  <Palette size={30} color="#A8A29E" style={{ marginBottom: 6 }} />
                  <Text style={styles.emptyNoticeText}>
                    아직 완성된 주간 컬러 콜라주가 없습니다.
                  </Text>
                  <Text style={styles.emptyNoticeSubText}>
                    가족 피드에서 주간 컬러 챌린지 사진을 올리면 가족 합본 콜라주를 바로 포토북에 넣을 수 있어요!
                  </Text>
                </View>
              ) : (
                <View style={styles.collagePickerGrid}>
                  {safeColorCollages.map((entry) => {
                    const spec = entry.colorSpec;
                    const collageUri = buildColorCollageUri(entry.weekKey);
                    return (
                      <TouchableOpacity
                        key={`collage-pick-${entry.weekKey}`}
                        style={[
                          styles.collagePickerCard,
                          { borderColor: spec?.borderHex || '#E7E0D5' },
                        ]}
                        onPress={() => handleSelectPhoto(collageUri)}
                        activeOpacity={0.84}
                        accessibilityRole="button"
                        accessibilityLabel={`${entry.weekLabel} ${spec?.name || '컬러'} 콜라주 선택`}
                      >
                        <View style={styles.collagePickerPreviewBox}>
                          <PhotobookPhotoContent
                            uri={collageUri}
                            colorCollagesByWeekKey={colorCollagesByWeekKey}
                            compact
                          />
                        </View>
                        <View style={styles.collagePickerMeta}>
                          <View style={styles.collagePickerColorRow}>
                            <View
                              style={[
                                styles.colorChallengeThumbDot,
                                { backgroundColor: spec?.hex || '#FF6B47' },
                              ]}
                            />
                            <Text
                              style={[
                                styles.collagePickerColorName,
                                { color: spec?.accentTextHex || '#1C1917' },
                              ]}
                              numberOfLines={1}
                            >
                              {spec?.name || '컬러'} ({entry.collagePhotos.length}장)
                            </Text>
                          </View>
                          <Text style={styles.collagePickerWeekText} numberOfLines={1}>
                            {entry.weekLabel}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )
            ) : displayedChatPhotos.length === 0 ? (
              photoTrayFilter === 'color_challenge' ? (
                <View style={styles.emptyNotice}>
                  <Palette size={30} color="#A8A29E" style={{ marginBottom: 6 }} />
                  <Text style={styles.emptyNoticeText}>
                    아직 컬러 챌린지 사진이 없습니다.
                  </Text>
                  <Text style={styles.emptyNoticeSubText}>
                    가족 피드에서 주간 컬러 챌린지 사진을 올리면 여기에서 바로 골라 배치할 수 있어요!
                  </Text>
                </View>
              ) : (
                <View style={styles.emptyNotice}>
                  <Camera size={32} color="#A8A29E" style={{ marginBottom: 6 }} />
                  <Text style={styles.emptyNoticeText}>가족 피드에 공유된 사진이 없습니다.</Text>
                  <Text style={styles.emptyNoticeSubText}>
                    위의 [내 사진첩에서 사진 가져오기] 버튼을 눌러 기기 내 사진을 넣어보세요!
                  </Text>
                </View>
              )
            ) : (
              <View style={styles.photoTrayGridRow}>
                {displayedChatPhotos.map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.gridThumbBox}
                    onPress={() => handleSelectPhoto(item.uri)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={
                      item.colorSpec
                        ? `${item.colorSpec.name} 컬러 챌린지 사진 선택`
                        : '가족 공유 사진 선택'
                    }
                  >
                    <Image source={{ uri: item.uri }} style={styles.gridThumbImage} resizeMode="cover" />
                    {item.colorSpec && (
                      <View style={styles.colorChallengeThumbBadge} pointerEvents="none">
                        <View
                          style={[
                            styles.colorChallengeThumbDot,
                            { backgroundColor: item.colorSpec.hex || '#FF6B47' },
                          ]}
                        />
                        <Text style={styles.colorChallengeThumbLabel} numberOfLines={1}>
                          {item.colorSpec.name}
                        </Text>
                      </View>
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      </View>
    </View>
  );

  // 2. 권차 선택 콘텐츠
  const renderVolumePickerContent = () => (
    <View style={styles.modalBackdrop}>
      <View style={styles.volumeSheetCard}>
        <View style={styles.sheetHeader}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
              <Bookmark size={15} color="#FF6B47" strokeWidth={2.5} style={{ marginRight: 6 }} />
              <Text style={styles.sheetTitle}>가족 기록 도서(권차) 선택</Text>
            </View>
            <Text style={styles.sheetSub}>6개월 활동 단위로 완간되는 우리 가족 이야기책을 선택하세요.</Text>
          </View>
          <TouchableOpacity onPress={() => setVolumePickerModalVisible(false)} style={styles.closeBtn}>
            <X size={20} color="#1C1917" />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.volumeListScroll} showsVerticalScrollIndicator={false}>
          {volumeList.map((v, idx) => {
            const isSelected = selectedVolume === v.id;
            return (
              <TouchableOpacity
                key={v.id}
                style={[styles.volumeOptionCard, isSelected && styles.volumeOptionCardActive]}
                onPress={() => handleSwitchVolume(v.id, v)}
                activeOpacity={0.85}
              >
                <View style={[styles.volumeBadgeCircle, isSelected && styles.volumeBadgeCircleActive]}>
                  <Text style={[styles.volumeBadgeCircleText, isSelected && styles.volumeBadgeCircleTextActive]}>
                    {v.title}
                  </Text>
                </View>

                <View style={{ flex: 1, marginHorizontal: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                    <Text style={[styles.volumeOptionTitle, isSelected && styles.volumeOptionTitleActive]}>
                      {v.label} · {v.period}
                    </Text>
                    {orderedVolumeIds.includes(v.id) ? (
                      <View style={{ backgroundColor: '#DCFCE7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                        <Lock size={10} color="#15803D" strokeWidth={2.5} />
                        <Text style={{ fontSize: 10, fontWeight: '800', color: '#15803D' }}>발간 완료</Text>
                      </View>
                    ) : idx === 0 ? (
                      <View style={styles.activeVolTag}>
                        <Text style={styles.activeVolTagText}>집필 중</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.volumeOptionDesc}>{v.desc}</Text>
                </View>

                <View style={[styles.volumeRadioCircle, isSelected && styles.volumeRadioCircleActive]}>
                  {isSelected && <Check size={13} color="#FFFFFF" strokeWidth={3} />}
                </View>
              </TouchableOpacity>
            );
          })}

          {/* ➕ 새 권차(이야기책) 추가하기 버튼 */}
          <TouchableOpacity
            style={styles.addVolumeCtaBtn}
            onPress={handleAddNewVolume}
            activeOpacity={0.85}
          >
            <Plus size={16} color="#FF6B47" strokeWidth={2.5} style={{ marginRight: 6 }} />
            <Text style={styles.addVolumeCtaText}>새 이야기책(권차) 추가하기</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </View>
  );

  // 3. 제목 & 표지 서명(가족 각인) 편집 콘텐츠
  const renderEditTitleModalContent = () => {
    return (
      <View style={[styles.modalBackdrop, { justifyContent: 'center' }]}>
        <View style={styles.editTitleModalCard}>
          <Text style={styles.editTitleHeading}>책 제목 & 가족 각인 편집</Text>
          <Text style={styles.formInputLabel}>책 제목</Text>
          <TextInput
            style={styles.formInput}
            value={tempTitle}
            onChangeText={setTempTitle}
            placeholder="예: 우리 가족의 첫 번째 이야기"
            placeholderTextColor="#A8A29E"
          />
          <Text style={styles.formInputLabel}>표지 가족 각인 (지은이/서명)</Text>
          <TextInput
            style={styles.formInput}
            value={tempSignature}
            onChangeText={setTempSignature}
            placeholder="예: 우리 가족 엮음 · 2026"
            placeholderTextColor="#A8A29E"
          />
          <View style={styles.modalBtnRow}>
            <TouchableOpacity
              style={styles.modalCancelBtn}
              onPress={() => setEditTitleModalVisible(false)}
            >
              <Text style={styles.modalCancelBtnText}>취소</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.modalSaveBtn}
              onPress={() => {
                if (!tempTitle.trim()) {
                  Alert.alert('알림', '제목을 입력해주세요.');
                  return;
                }
                const newT = tempTitle.trim();
                const newSub = tempSubtitle.trim();
                const newSig = tempSignature.trim() || '우리 가족의 따뜻한 이야기';
                setBookTitle(newT);
                setBookSubtitle(newSub);
                setCoverSignature(newSig);
                broadcastPhotobookChange({ bookTitle: newT, bookSubtitle: newSub, coverSignature: newSig });
                setEditTitleModalVisible(false);
              }}
            >
              <Text style={styles.modalSaveBtnText}>저장</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  // 4. AI 에세이 콘텐츠
  const renderAiEssayModalContent = () => {
    const isPrologueTarget = targetEssayType === 'prologue';
    const isEpilogueTarget = targetEssayType === 'epilogue';
    const isSpreadStoryTarget = String(targetEssayType).startsWith('spread_');
    const spreadIdxNum = isSpreadStoryTarget
      ? Number(String(targetEssayType).replace('spread_', ''))
      : 0;
    const spreadLeftPageNum = SPREAD_DEFINITIONS[spreadIdxNum]?.leftPage || currentPageNum;

    const modalTitle = isPrologueTarget
      ? 'AI 프롤로그 (여는 글) 집필'
      : isEpilogueTarget
      ? 'AI 에필로그 (맺는 글) 집필'
      : `P.${spreadLeftPageNum} 그림책 이야기 편집`;

    const modalSub = isPrologueTarget
      ? '가족들과 나눈 스몰톡 문답을 바탕으로 따뜻한 여는 글을 완성합니다.'
      : isEpilogueTarget
      ? '가족의 온기 기록을 갈무리하는 감동적인 맺는 글을 완성합니다.'
      : '이 페이지에 담길 그림책 문장을 직접 쓰거나 AI로 다듬어 보세요.';

    const inputLabel = isPrologueTarget
      ? '📖 프롤로그 본문 문구'
      : isEpilogueTarget
      ? '✍️ 에필로그 본문 문구'
      : `📖 P.${spreadLeftPageNum} 이야기 문구`;

    const presetList = isPrologueTarget
      ? [
          '서로 다른 하루를 보낸 우리가 한자리에 모여 속마음을 털어놓던 매 순간이 눈부신 기적이었습니다.',
          '가장 평범했던 우리 가족의 오늘이 훗날 꺼내볼 가장 애틋하고 빛나는 페이지가 됩니다.',
          '말하지 않아도 전해지던 마음, 식탁 위에 피어난 웃음꽃을 이 책의 첫 페이지에 새깁니다.',
        ]
      : isEpilogueTarget
      ? [
          '180번의 질문과 수많은 대화 속에 우리 가족의 사랑은 더욱 단단하고 깊어졌습니다.',
          '책장을 덮어도 우리 가족의 이야기는 계속됩니다. 언제나 서로의 가장 든든한 품이 되어주길.',
          '그리울 때마다 펼쳐볼 우리들의 청춘과 사랑의 앨범, 함께여서 참 고맙습니다.',
        ]
      : CAPTION_PRESETS_POOL.storybook;

    const applyLabel = isPrologueTarget
      ? 'P.1 프롤로그에 수록하기'
      : isEpilogueTarget
      ? 'P.16 에필로그에 수록하기'
      : `P.${spreadLeftPageNum} 페이지에 수록하기`;

    return (
      <View style={styles.modalBackdrop}>
        <View style={[styles.pickerSheetCard, { maxHeight: '88%' }]}>
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={styles.sheetTitle} numberOfLines={1}>
                {modalTitle}
              </Text>
              <Text style={styles.sheetSub}>{modalSub}</Text>
            </View>
            <TouchableOpacity onPress={() => setAiEssayModalVisible(false)} style={styles.closeBtn}>
              <X size={20} color="#1C1917" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ paddingBottom: 30 }} showsVerticalScrollIndicator={false}>
            {/* AI 자동 생성 CTA 배너 */}
            <TouchableOpacity
              style={styles.aiGenerateCtaCard}
              onPress={() => handleGenerateAiEssay(targetEssayType)}
              disabled={isGeneratingAiEssay}
              activeOpacity={0.85}
            >
              <View style={styles.aiGenerateIconBox}>
                {isGeneratingAiEssay ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Wand2 size={20} color="#FFFFFF" />
                )}
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={styles.aiGenerateCtaTitle}>
                    {isGeneratingAiEssay ? 'Gemini AI 작가가 집필 중...' : 'Gemini AI 감성 작가 자동 집필'}
                  </Text>
                  <View style={styles.aiModelBadge}>
                    <Text style={styles.aiModelBadgeText}>AI 3.5</Text>
                  </View>
                </View>
                <Text style={styles.aiGenerateCtaDesc}>
                  {(() => {
                    const answeredCount = (smallTalkArchiveList || []).filter(
                      (item: any) =>
                        item?.isAnswered && Array.isArray(item?.answers) && item.answers.length > 0
                    ).length;
                    return answeredCount > 0
                      ? `가족 스몰톡 ${answeredCount}개 문답을 바탕으로 따뜻한 에세이를 씁니다.`
                      : '가족들의 따뜻한 일상을 문학적 에세이로 빚어냅니다.';
                  })()}
                </Text>
              </View>
            </TouchableOpacity>

            {/* 에세이 직접 편집 인풋창 */}
            <Text style={styles.essayInputSectionTitle}>{inputLabel}</Text>
            <View style={styles.essayInputCard}>
              <TextInput
                style={styles.essayTextInput}
                multiline
                numberOfLines={6}
                value={customEssayInput}
                onChangeText={setCustomEssayInput}
                placeholder="직접 글귀를 작성하거나 위의 AI 집필 버튼을 눌러보세요..."
                placeholderTextColor="#A8A29E"
              />
            </View>

            {/* 추천 프리셋 문구 리스트 */}
            <Text style={styles.presetSectionTitle}>추천 감성 글귀 프리셋</Text>
            {presetList.map((presetText, pIdx) => (
              <TouchableOpacity
                key={pIdx}
                style={styles.captionPresetItem}
                onPress={() => setCustomEssayInput(presetText)}
                activeOpacity={0.8}
              >
                <Text style={[styles.captionPresetText, { lineHeight: 19 }]}>"{presetText}"</Text>
              </TouchableOpacity>
            ))}

            {/* 하단 적용 버튼 */}
            <View style={[styles.captionModalBtnRow, { marginTop: 16 }]}>
              <TouchableOpacity
                style={[styles.captionApplyBtn, { flex: 1, backgroundColor: '#7C3AED' }]}
                onPress={() => handleApplyAiEssay(customEssayInput)}
                activeOpacity={0.85}
              >
                <Check size={16} color="#FFFFFF" style={{ marginRight: 4 }} />
                <Text style={styles.captionApplyBtnText}>{applyLabel}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    );
  };

  // 5. 스몰톡 질문 교체 콘텐츠
  const renderTopicPickerContent = () => {
    const activeFormat: string = getPageFormat(currentSpreadIndex, activeSingleSide);
    return (
      <View style={styles.modalBackdrop}>
        <View style={[styles.pickerSheetCard, { maxHeight: '90%' }]}>
          {/* 상단 헤더: 현재 편집 중인 페이지 번호 명시 */}
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                <View style={styles.modalPageTag}>
                  <Text style={styles.modalPageTagText}>P.{currentPageNum} 편집</Text>
                </View>
              </View>
              <Text style={styles.sheetTitle} numberOfLines={1}>스몰톡 인터뷰 문답 교체</Text>
              <Text style={styles.sheetSub}>
                {activeFormat === 'photo'
                  ? '현재 페이지는 사진 전용 레이아웃입니다.'
                  : activeFormat === 'hybrid'
                  ? '사진+스몰톡(포맷3) 페이지의 대표 질문을 원하는 문답으로 교체하세요.'
                  : '현재 페이지에 수록할 질문 슬롯(Q1~Q3)을 고르고 원하는 문답으로 교체하세요.'}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setTopicPickerModalVisible(false)} style={styles.closeBtn}>
              <X size={20} color="#1C1917" />
            </TouchableOpacity>
          </View>

          {/* 사진 전용 페이지인 경우: 레이아웃 변경 유도 안내 박스 */}
          {activeFormat === 'photo' ? (
            <View style={styles.photoPageFormatGuideBox}>
              <View style={styles.guideIconRow}>
                <Camera size={20} color="#FF6B47" />
                <Text style={styles.guideTitleText}>현재 P.{currentPageNum}은 사진 전용 페이지입니다</Text>
              </View>
              <Text style={styles.guideDescText}>
                스몰톡 문답을 이 페이지에 수록하려면 레이아웃 포맷을 [포맷2: 스몰톡] 또는 [포맷3: 사진+톡]으로 변경해 주세요.
              </Text>
              <View style={styles.guideActionRow}>
                <TouchableOpacity
                  style={[styles.guideActionBtn, { backgroundColor: '#FF6B47' }]}
                  onPress={() => {
                    handleSetPageFormat('smalltalk', currentPageNum);
                    Alert.alert('포맷 변경 완료 ✨', `P.${currentPageNum}이 [포맷2: 스몰톡] 레이아웃으로 변경되었습니다.`);
                  }}
                  activeOpacity={0.8}
                >
                  <FileText size={13} color="#FFFFFF" style={{ marginRight: 4 }} />
                  <Text style={[styles.guideActionBtnText, { color: '#FFFFFF' }]}>포맷2 (스몰톡)으로 변경</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.guideActionBtn, { backgroundColor: '#FFF5F2', borderColor: '#FFD5CC', borderWidth: 1 }]}
                  onPress={() => {
                    handleSetPageFormat('hybrid', currentPageNum);
                    Alert.alert('포맷 변경 완료 ✨', `P.${currentPageNum}이 [포맷3: 사진+스몰톡] 레이아웃으로 변경되었습니다.`);
                  }}
                  activeOpacity={0.8}
                >
                  <Sparkles size={13} color="#FF6B47" style={{ marginRight: 4 }} />
                  <Text style={[styles.guideActionBtnText, { color: '#FF6B47' }]}>포맷3 (사진+톡)으로 변경</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <>
              {/* A. 교체 대상 슬롯 선택 카드 리스트 */}
              <View style={{ marginBottom: 12 }}>
                <Text style={styles.slotTargetLabel}>
                  {activeFormat === 'hybrid'
                    ? '교체 대상 질문 (대표 슬롯):'
                    : `P.${currentPageNum} 수록 질문 중 교체할 대상 선택:`}
                </Text>
                <View style={{ gap: 6, marginTop: 6 }}>
                  {(activeFormat === 'hybrid' ? [0] : [0, 1, 2]).map((slotIdx) => {
                    const isSelectedSlot = selectedTopicSlot === slotIdx;
                    const slotTopicText = currentInterviewTopics[slotIdx]?.topic || `질문 ${slotIdx + 1}`;
                    return (
                      <TouchableOpacity
                        key={slotIdx}
                        style={[styles.slotItemCard, isSelectedSlot && styles.slotItemCardActive]}
                        onPress={() => setSelectedTopicSlot(slotIdx)}
                        activeOpacity={0.8}
                      >
                        <View style={[styles.slotBadge, isSelectedSlot && styles.slotBadgeActive]}>
                          <Text style={[styles.slotBadgeText, isSelectedSlot && styles.slotBadgeTextActive]}>
                            Q{slotIdx + 1}
                          </Text>
                        </View>
                        <Text
                          style={[styles.slotItemTopicText, isSelectedSlot && styles.slotItemTopicTextActive]}
                          numberOfLines={1}
                        >
                          "{slotTopicText}"
                        </Text>
                        {isSelectedSlot && (
                          <CheckCircle2 size={15} color="#FF6B47" style={{ marginLeft: 6 }} />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* B. 가족 스몰톡 기록 검색 및 목록 */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <MessageSquare size={14} color="#FF6B47" style={{ marginRight: 6 }} />
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#1C1917' }}>
                    가족 실제 문답 기록 ({filteredArchiveList.length}개)
                  </Text>
                </View>
                <Text style={{ fontSize: 11, color: '#78716C', fontWeight: '600' }}>
                  탭하여 Q{selectedTopicSlot + 1}에 즉시 교체
                </Text>
              </View>

              {/* 연·월 기간 필터 바 */}
              <View style={styles.topicMonthChipsRow}>
                <TouchableOpacity
                  style={[
                    styles.topicMonthChipBtn,
                    selectedArchiveMonth !== currentMonthInfo.id && styles.topicMonthChipBtnActive,
                  ]}
                  onPress={() => setIsMonthPickerExpanded((prev) => !prev)}
                  activeOpacity={0.8}
                >
                  <Calendar
                    size={13}
                    color={selectedArchiveMonth !== currentMonthInfo.id ? '#FFFFFF' : '#FF6B47'}
                    style={{ marginRight: 5 }}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.topicMonthChipBtnText,
                      selectedArchiveMonth !== currentMonthInfo.id && styles.topicMonthChipBtnTextActive,
                    ]}
                  >
                    {selectedArchiveMonth !== currentMonthInfo.id ? selectedArchiveMonthLabel : '연·월 선택'}
                  </Text>
                  <ChevronDown
                    size={13}
                    color={selectedArchiveMonth !== currentMonthInfo.id ? '#FFFFFF' : '#78716C'}
                    style={{
                      marginLeft: 3,
                      transform: [{ rotate: isMonthPickerExpanded ? '180deg' : '0deg' }],
                    }}
                  />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.topicMonthChipBtn,
                    selectedArchiveMonth === currentMonthInfo.id && styles.topicMonthChipBtnActive,
                  ]}
                  onPress={() => {
                    setSelectedArchiveMonth(currentMonthInfo.id);
                    setIsMonthPickerExpanded(false);
                  }}
                  activeOpacity={0.8}
                >
                  <Calendar
                    size={13}
                    color={selectedArchiveMonth === currentMonthInfo.id ? '#FFFFFF' : '#78716C'}
                    style={{ marginRight: 5 }}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.topicMonthChipBtnText,
                      selectedArchiveMonth === currentMonthInfo.id && styles.topicMonthChipBtnTextActive,
                    ]}
                  >
                    {currentMonthInfo.label} ({currentMonthInfo.count}개)
                  </Text>
                </TouchableOpacity>
              </View>

              {/* 연·월 선택기 확장 패널 (아코디언 그리드) */}
              {isMonthPickerExpanded && (
                <View style={styles.topicPeriodPickerExpandedCard}>
                  <View style={styles.topicPeriodPickerHeader}>
                    <Text style={styles.topicPeriodPickerHeading}>조회할 연·월 선택</Text>
                    <TouchableOpacity
                      style={[
                        styles.topicPeriodPickerAllBtn,
                        selectedArchiveMonth === 'all' && styles.topicPeriodPickerAllBtnActive,
                      ]}
                      onPress={() => {
                        setSelectedArchiveMonth('all');
                        setIsMonthPickerExpanded(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.topicPeriodPickerAllBtnText,
                          selectedArchiveMonth === 'all' && styles.topicPeriodPickerAllBtnTextActive,
                        ]}
                      >
                        전체 기간 ({smallTalkArchiveList.length}개)
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {groupedArchiveYears.map((group) => (
                    <View key={group.year} style={styles.topicPeriodYearGroup}>
                      <Text style={styles.topicPeriodYearTitle}>{group.year}년</Text>
                      <View style={styles.topicPeriodMonthGrid}>
                        {group.months.map((m) => {
                          const isSelected = selectedArchiveMonth === m.id;
                          return (
                            <TouchableOpacity
                              key={m.id}
                              style={[
                                styles.topicPeriodMonthCell,
                                isSelected && styles.topicPeriodMonthCellActive,
                              ]}
                              onPress={() => {
                                setSelectedArchiveMonth(m.id);
                                setIsMonthPickerExpanded(false);
                              }}
                              activeOpacity={0.7}
                            >
                              <Text
                                style={[
                                  styles.topicPeriodMonthCellText,
                                  isSelected && styles.topicPeriodMonthCellTextActive,
                                ]}
                              >
                                {m.month}월
                              </Text>
                              <Text
                                style={[
                                  styles.topicPeriodMonthCellCount,
                                  isSelected && styles.topicPeriodMonthCellCountActive,
                                ]}
                              >
                                {m.count}개
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </View>
              )}

              {/* 검색창 */}
              <View style={styles.topicSearchBox}>
                <Search size={14} color="#78716C" style={{ marginRight: 6 }} />
                <TextInput
                  style={styles.topicSearchInput}
                  value={topicSearchQuery}
                  onChangeText={setTopicSearchQuery}
                  placeholder={selectedArchiveMonth === 'all' ? '가족과 나눈 질문 검색...' : `${selectedArchiveMonthLabel} 질문 검색...`}
                  placeholderTextColor="#A8A29E"
                />
                {topicSearchQuery ? (
                  <TouchableOpacity onPress={() => setTopicSearchQuery('')}>
                    <X size={14} color="#78716C" />
                  </TouchableOpacity>
                ) : null}
              </View>

              {/* C. 아카이브 리스트 */}
              <ScrollView contentContainerStyle={{ paddingBottom: 28 }} showsVerticalScrollIndicator={false}>
                {filteredArchiveList.map((item: any, aIdx: number) => {
                  const answersMap: Record<string, string> = {};
                  if (Array.isArray(item.answers)) {
                    item.answers.forEach((ans: any) => {
                      const authorId = ans.user_id || ans.userId || ans.id;
                      if (authorId) answersMap[authorId] = ans.response_text || ans.responseText || ans.text;
                    });
                  }

                  return (
                    <TouchableOpacity
                      key={item.id || aIdx}
                      style={styles.archiveTopicItemCard}
                      onPress={() => {
                        const updated = [...currentInterviewTopics];
                        updated[selectedTopicSlot] = {
                          id: item.id || `archive-${aIdx}`,
                          date: item.dateLabel || item.yearMonthLabel || '가족 아카이브',
                          topic: item.topic,
                          answers:
                            Object.keys(answersMap).length > 0
                              ? answersMap
                              : item.answers || updated[selectedTopicSlot]?.answers || {},
                        };
                        const nextCustomTopics = { ...customSpreadTopics, [currentSpreadIndex]: updated };
                        setCustomSpreadTopics(nextCustomTopics);
                        broadcastPhotobookChange({ customSpreadTopics: nextCustomTopics });
                        setTopicPickerModalVisible(false);
                        Alert.alert(
                          '아카이브 질문 반영 완료 ✨',
                          `가족들이 답변한 실제 기록이 P.${currentPageNum} Q${selectedTopicSlot + 1}에 수록되었습니다!`
                        );
                      }}
                      activeOpacity={0.8}
                    >
                      <View style={styles.archiveTopicItemHeader}>
                        <Text style={styles.archiveTopicItemDate}>
                          {item.dateLabel || item.yearMonthLabel || `${aIdx + 1}번째 질문`}
                        </Text>
                        {item.isAnswered && (
                          <View style={styles.archiveAnsweredBadge}>
                            <Text style={styles.archiveAnsweredBadgeText}>답변 완료 ✨</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.archiveTopicItemTitle}>"{item.topic}"</Text>
                      {Array.isArray(item.answers) && item.answers.length > 0 && (
                        <Text style={styles.archiveTopicAnswerCount}>
                          총 {item.answers.length}명의 가족 답변 수록됨
                        </Text>
                      )}
                    </TouchableOpacity>
                  );
                })}

                {filteredArchiveList.length === 0 && (
                  <View style={styles.emptyArchiveBox}>
                    <Text style={styles.emptyArchiveText}>
                      {topicSearchQuery
                        ? '검색 결과와 일치하는 스몰톡 기록이 없습니다.'
                        : `${selectedArchiveMonthLabel}에 등록된 스몰톡 기록이 없습니다.`}
                    </Text>
                  </View>
                )}
              </ScrollView>
            </>
          )}
        </View>
      </View>
    );
  };

  // 6. 부록 모달 콘텐츠
  const renderAppendixModalContent = () => (
    <View style={styles.modalBackdrop}>
      <View style={[styles.pickerSheetCard, { maxHeight: '88%' }]}>
        <View style={styles.sheetHeader}>
          <View style={{ flex: 1, marginRight: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
              <View style={styles.modalPageTag}>
                <Text style={styles.modalPageTagText}>P.15 부록</Text>
              </View>
            </View>
            <Text style={styles.sheetTitle} numberOfLines={1}>스몰톡 아카이브 색인 및 디지털 연동</Text>
            <Text style={styles.sheetSub}>
              권말 P.15에는 통계 리포트와 대표 문답이 인쇄되며, 전수 문답은 QR코드로 연결됩니다.
            </Text>
          </View>
          <TouchableOpacity onPress={() => setAppendixModalVisible(false)} style={styles.closeBtn}>
            <X size={20} color="#1C1917" />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: 30 }} showsVerticalScrollIndicator={false}>
          <View style={styles.appendixNoticeBox}>
            <Award size={16} color="#FF6B47" style={{ marginRight: 6 }} />
            <Text style={styles.appendixNoticeText}>
              총 {smallTalkArchiveList.length}개 질문 중 {answeredSmallTalkCount}개 완료 · 실물 책 QR코드 스캔 시 전수 열람 가능
            </Text>
          </View>

          <View style={styles.appendixQrGuideCard}>
            <View style={styles.appendixQrIconCircle}>
              <QrCode size={24} color="#FF6B47" />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.appendixQrGuideTitle}>A5 실물 책 맞춤형 하이브리드 부록</Text>
              <Text style={styles.appendixQrGuideDesc}>
                180개에 달하는 방대한 질문과 가족들의 장문 답변은 실물 책 P.15의 전용 QR코드를 통해 스마트폰에서 언제든 편리하게 검색하고 열람할 수 있습니다.
              </Text>
            </View>
          </View>

          <Text style={{ fontSize: 13, fontWeight: '800', color: '#1C1917', marginTop: 14, marginBottom: 8 }}>
            📋 연동된 가족 문답 목록 ({smallTalkArchiveList.length}개)
          </Text>

          {smallTalkArchiveList.length === 0 ? (
            <View style={{ padding: 30, alignItems: 'center' }}>
              <Text style={{ color: '#78716C', fontSize: 13 }}>아직 등록된 스몰톡 문답이 없습니다.</Text>
            </View>
          ) : (
            <View style={styles.appendixGrid}>
              {smallTalkArchiveList.map((item: any, i: number) => {
                const isDone = Boolean(item.isAnswered || (item.answers && item.answers.length > 0));
                return (
                  <View key={item.id || i} style={styles.appendixRow}>
                    <Text style={styles.appendixDate}>{item.dateLabel || `Day ${i + 1}`}</Text>
                    <Text style={styles.appendixQuestion} numberOfLines={1}>
                      {item.topic}
                    </Text>
                    {isDone ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                        <Check size={12} color="#10B981" />
                        <Text style={{ fontSize: 10, color: '#10B981', fontWeight: '800' }}>완료</Text>
                      </View>
                    ) : (
                      <Text style={{ fontSize: 10, color: '#A8A29E' }}>대기</Text>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      </View>
    </View>
  );

  // 전체화면 뷰어 내부 인-뷰어 오버레이 렌더링 모드 (네이티브 중복 Modal 충돌 방지)
  if (asOverlay) {
    return (
      <>
        {photoPickerVisible && (
          <View style={styles.inViewerModalOverlay}>{renderPhotoPickerContent()}</View>
        )}
        {topicPickerModalVisible && (
          <View style={styles.inViewerModalOverlay}>{renderTopicPickerContent()}</View>
        )}
        {editTitleModalVisible && (
          <View style={styles.inViewerModalOverlay}>{renderEditTitleModalContent()}</View>
        )}
        {aiEssayModalVisible && (
          <View style={styles.inViewerModalOverlay}>{renderAiEssayModalContent()}</View>
        )}
        {appendixModalVisible && (
          <View style={styles.inViewerModalOverlay}>{renderAppendixModalContent()}</View>
        )}
      </>
    );
  }

  return (
    <>
      {/* 4. 사진 트레이 선택 모달 (Photo Picker Tray) */}
      <Modal
        visible={photoPickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPhotoPickerVisible(false)}
      >
        {photoPickerVisible && renderPhotoPickerContent()}
      </Modal>

      {/* 5. 가족 기록(권차) 선택 모달 (Volume Picker Modal) */}
      <Modal
        visible={volumePickerModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setVolumePickerModalVisible(false)}
      >
        {volumePickerModalVisible && renderVolumePickerContent()}
      </Modal>

      {/* 도서 제목 편집 모달 */}
      <Modal
        visible={editTitleModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setEditTitleModalVisible(false)}
      >
        {editTitleModalVisible && renderEditTitleModalContent()}
      </Modal>

      {/* 6-B. AI 스몰톡 에세이(프롤로그 / 에필로그) 집필 & 편집 모달 */}
      <Modal
        visible={aiEssayModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAiEssayModalVisible(false)}
      >
        {aiEssayModalVisible && renderAiEssayModalContent()}
      </Modal>

      {/* 7. 스몰톡 질문 교체 및 아카이브 담기 모달 */}
      <Modal
        visible={topicPickerModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setTopicPickerModalVisible(false)}
      >
        {topicPickerModalVisible && renderTopicPickerContent()}
      </Modal>

      {/* 8. 180문답 전수 인덱스 부록 모달 (Appendix Modal) */}
      <Modal
        visible={appendixModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAppendixModalVisible(false)}
      >
        {appendixModalVisible && renderAppendixModalContent()}
      </Modal>
    </>
  );
}
