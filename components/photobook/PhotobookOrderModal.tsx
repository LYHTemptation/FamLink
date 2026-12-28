import React, { useState, useMemo, useEffect } from 'react';
import {
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  Alert,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import {
  X,
  Award,
  Check,
  Gift,
  CheckCircle2,
  Info,
  Search,
  Lock,
  Copy,
  ChevronDown,
  ChevronUp,
} from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import { colors } from '../../theme';
import { createPhotobookOrderInDB } from '../../services/photobookService';
import {
  openAddressSearch,
  searchKoreanAddressByKeyword,
  AddressSearchResult,
} from '../../utils/daumPostcode';
import { withKoreanParticle } from '../../utils/koreanParticles';
import {
  TOTAL_PHOTOBOOK_PAGES,
  PHOTO_SPREAD_MAX_INDEX,
  SPREAD_DEFINITIONS,
  PHOTOBOOK_POINT_PRICE,
  PHOTOBOOK_EXTRA_COPY_POINT,
} from './photobookConstants';
import {
  FAMLINK_BANK_ACCOUNT,
  FAMLINK_BANK_LABEL,
} from './PhotobookOrderHistoryModal';
import styles from './PhotobookStyles';
import { UserProfile } from '../../types/domain';
import { PhotobookVolumeOption } from './usePhotobookSync';

export interface RunOrderPreFlightCheckParams {
  effectiveCoverPhoto: string | null;
  getSpreadPhotos: (sIdx: number) => string[];
  onNavigateToEmptyPage: (pageNum: number) => void;
  onProceedToOrderModal: () => void;
}

// [Pre-flight Check] 주문 전 표지 + 7개 사진 페이지(P.2~14)의 빈 슬롯 및 미업로드 로컬(file://) 사진 사전 점검
export function runOrderPreFlightCheck({
  effectiveCoverPhoto,
  getSpreadPhotos,
  onNavigateToEmptyPage,
  onProceedToOrderModal,
}: RunOrderPreFlightCheckParams) {
  const missingPages: Array<{ label: string; pageNum: number }> = [];
  const localOnlyPages: string[] = [];

  if (!effectiveCoverPhoto) {
    missingPages.push({ label: '표지', pageNum: 0 });
  } else if (typeof effectiveCoverPhoto === 'string' && effectiveCoverPhoto.startsWith('file://')) {
    localOnlyPages.push('표지');
  }

  for (let sIdx = 0; sIdx <= PHOTO_SPREAD_MAX_INDEX; sIdx++) {
    const sDef = SPREAD_DEFINITIONS[sIdx];
    const sPhotos = getSpreadPhotos(sIdx);
    const rightPhoto = sPhotos[2] || sPhotos[1];
    if (!rightPhoto) {
      missingPages.push({ label: `P.${sDef.rightPage}`, pageNum: sDef.rightPage });
    } else if (typeof rightPhoto === 'string' && rightPhoto.startsWith('file://')) {
      localOnlyPages.push(`P.${sDef.rightPage}`);
    }
  }

  if (localOnlyPages.length > 0) {
    Alert.alert(
      '업로드 미완료 사진 확인',
      `클라우드에 저장되지 않은 사진(${localOnlyPages.join(', ')})이 있습니다.\n인쇄 시 누락될 수 있으니 사진을 다시 선택해 업로드한 뒤 주문해 주세요.`,
      [
        { text: '사진 다시 선택하기', style: 'cancel' },
        { text: '그래도 주문 진행', onPress: onProceedToOrderModal },
      ]
    );
    return;
  }

  if (missingPages.length > 0) {
    const firstEmpty = missingPages[0];
    const labels = missingPages.map((p) => p.label).join(', ');
    Alert.alert(
      '비어 있는 사진 페이지 안내',
      `아직 사진이 채워지지 않은 페이지가 ${missingPages.length}곳 있어요.\n(${labels})\n\n그대로 주문을 진행하시겠어요?\n(취소 시 ${withKoreanParticle(firstEmpty.label, '으로/로')} 이동합니다)`,
      [
        {
          text: `${withKoreanParticle(firstEmpty.label, '으로/로')} 이동`,
          style: 'cancel',
          onPress: () => onNavigateToEmptyPage(firstEmpty.pageNum),
        },
        {
          text: '그대로 주문 진행',
          style: 'default',
          onPress: onProceedToOrderModal,
        },
      ]
    );
    return;
  }

  onProceedToOrderModal();
}

export interface PhotobookOrderModalProps {
  visible: boolean;
  asOverlay?: boolean;
  onClose: () => void;
  currentUserProfile?: UserProfile | null;
  currentUserName: string;
  currentFamilyPoints: number;
  selectedVolume: string;
  currentVolObj: PhotobookVolumeOption;
  bookTitle: string;
  bookSubtitle: string;
  effectiveCoverPhoto: string | null;
  coverSignature: string;
  coverStyle: string;
  selectedThemeId: string;
  bookFontFamily: string;
  bookFontSize: string;
  spreadPhotos: Record<string | number, string[]>;
  spreadLayouts: Record<string | number, string>;
  pageFormats: Record<string, string>;
  spreadCaptions: Record<string | number, string>;
  customSpreadTopics: Record<string | number, any>;
  prologueEssay: string;
  epilogueEssay: string;
  chatPhotos: Array<{ id: string; uri: string; sender: string; createdAt: string }>;
  smallTalkState?: any;
  smallTalkArchiveList: any[];
  activeFamilyList: any[];
  getPageFormat: (sIdx: number, side: string) => string;
  getSpreadPhotos: (sIdx: number) => string[];
  getSpreadInterviewTopics: (sIdx: number) => any[];
  onDeductPoints?: (pts: number, reason: string) => Promise<boolean> | boolean | void;
  onSyncPointsBalance?: (
    newBalance: number,
    txMeta?: { type?: 'earn' | 'spend'; amount: number; reason: string; category?: string }
  ) => void;
  onPointsDeducted: (usedPoints: number, exactNewBalance?: number) => void;
  onSendOrderNotice?: (orderInfo: any) => Promise<void> | void;
  onVolumeOrdered: (volumeId: string) => void;
  onStartNextVolume: () => void;
}

export default function PhotobookOrderModal({
  visible,
  asOverlay = false,
  onClose,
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
  onPointsDeducted,
  onSendOrderNotice,
  onVolumeOrdered,
  onStartNextVolume,
}: PhotobookOrderModalProps) {
  // 주문 관련 폼 상태
  const [orderName, setOrderName] = useState(currentUserProfile?.name || '');
  const [orderPhone, setOrderPhone] = useState(currentUserProfile?.phone || '');
  const [orderPostalCode, setOrderPostalCode] = useState('');
  const [orderAddress, setOrderAddress] = useState(currentUserProfile?.address || '');
  const [orderDetailAddress, setOrderDetailAddress] = useState('');
  const [orderShippingMemo, setOrderShippingMemo] = useState('문 앞에 놓아주세요');
  const [orderAddCopy, setOrderAddCopy] = useState(false); // 부모님/선물용 추가 1권 (+12,000원 또는 +12,000 P)
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [termsExpanded, setTermsExpanded] = useState(false);

  // 모달이 닫힐 때 약관 아코디언 상태를 초기화하여 재진입 시 깔끔한 요약 상태로 시작
  useEffect(() => {
    if (!visible) {
      setTermsExpanded(false);
    }
  }, [visible]);

  // 비동기 로드된 currentUserProfile이 있을 때, 비어 있는 기본 배송지 필드만 안전하게 보완
  useEffect(() => {
    if (!visible || !currentUserProfile) return;
    if (currentUserProfile.name) {
      setOrderName((prev) => (prev.trim() ? prev : currentUserProfile.name || ''));
    }
    if (currentUserProfile.phone) {
      setOrderPhone((prev) => (prev.trim() ? prev : currentUserProfile.phone || ''));
    }
    if (currentUserProfile.address) {
      setOrderAddress((prev) => (prev.trim() ? prev : currentUserProfile.address || ''));
    }
  }, [visible, currentUserProfile]);

  // 모바일 인앱 도로명 주소 검색 상태
  const [mobileAddrSearchVisible, setMobileAddrSearchVisible] = useState(false);
  const [mobileAddrKeyword, setMobileAddrKeyword] = useState('');
  const [mobileAddrResults, setMobileAddrResults] = useState<AddressSearchResult[]>([]);
  const [isSearchingMobileAddr, setIsSearchingMobileAddr] = useState(false);

  // 하이브리드 유연 결제 토크노믹스 (12,000 P 전액 무료 교환 + 부족분 계좌이체)
  const targetPoints = orderAddCopy
    ? PHOTOBOOK_POINT_PRICE + PHOTOBOOK_EXTRA_COPY_POINT
    : PHOTOBOOK_POINT_PRICE;
  const usedPoints = Math.min(currentFamilyPoints, targetPoints);
  const cashDiff = Math.max(0, targetPoints - usedPoints);
  const isFullyCovered = cashDiff === 0;

  // 카카오(다음) 공식 우편번호 및 모바일 인앱 도로명 주소 검색 연동
  const handleSearchAddress = () => {
    openAddressSearch(
      ({ zonecode, fullAddress }) => {
        setOrderPostalCode(zonecode);
        setOrderAddress(fullAddress);
      },
      () => {
        setMobileAddrSearchVisible((prev) => !prev);
      }
    );
  };

  const handleRunMobileAddressQuery = async () => {
    const q = mobileAddrKeyword.trim();
    if (!q) {
      Alert.alert('알림', '도로명, 건물명 또는 지번을 입력해 주세요. (예: 테헤란로 152)');
      return;
    }
    setIsSearchingMobileAddr(true);
    try {
      const list = await searchKoreanAddressByKeyword(q);
      setMobileAddrResults(list);
      if (list.length === 0) {
        Alert.alert(
          '검색 결과 없음',
          '일치하는 도로명 주소를 찾지 못했습니다.\n검색어를 다시 입력하거나 아래 입력칸에 우편번호와 주소를 직접 입력해 주세요.'
        );
      }
    } catch (addrErr) {
      console.warn('[Photobook] Mobile address search error:', addrErr);
      Alert.alert(
        '주소 검색 오류',
        '네트워크 상태로 인해 주소 검색에 실패했습니다.\n잠시 후 다시 시도하시거나 아래 입력칸에 주소를 직접 입력해 주세요.'
      );
    } finally {
      setIsSearchingMobileAddr(false);
    }
  };

  // 🔍 주문 전 16P 자동 사전 검수(빈 사진·미답변 페이지 점검) — 모달이 닫혀 있을 때는 연산 생략
  const preflightCheck = useMemo(() => {
    if (!visible) {
      return {
        emptyPhotoPages: [] as number[],
        emptyTalkPages: [] as number[],
        isAllReady: true,
      };
    }
    const emptyPhotoPages: number[] = [];
    const emptyTalkPages: number[] = [];

    if (!effectiveCoverPhoto) {
      emptyPhotoPages.push(0);
    }

    for (let pageNum = 1; pageNum <= TOTAL_PHOTOBOOK_PAGES; pageNum++) {
      const sIdx = Math.floor((pageNum - 1) / 2);
      const side: 'left' | 'right' = pageNum % 2 === 1 ? 'left' : 'right';
      const sDef = SPREAD_DEFINITIONS[sIdx] || SPREAD_DEFINITIONS[0];
      const format: string = getPageFormat(sIdx, side);
      const sPhotos = getSpreadPhotos(sIdx);
      const isSplit = (spreadLayouts[`${sIdx}_${side}`] ?? spreadLayouts[sIdx]) === 'wide';

      if (format === 'photo' || format === 'hybrid') {
        const primaryPhoto = side === 'right' ? sPhotos[2] || sPhotos[1] : sPhotos[0];
        const secondaryPhoto = sPhotos[side === 'left' ? 1 : 3];
        if (!primaryPhoto || (format === 'photo' && isSplit && !secondaryPhoto)) {
          emptyPhotoPages.push(pageNum);
        }
      }

      if (
        (format === 'smalltalk' || format === 'hybrid') &&
        sDef.category !== 'prologue' &&
        sDef.category !== 'epilogue'
      ) {
        const hasCustomCaption = Boolean(
          typeof spreadCaptions?.[sIdx] === 'string' && spreadCaptions[sIdx].trim().length > 0
        );
        const topics = getSpreadInterviewTopics(sIdx);
        const checkTargets = format === 'hybrid' ? topics.slice(0, 1) : topics.slice(0, 3);
        const hasAnyAnswer =
          hasCustomCaption ||
          checkTargets.some(
            (t: any) =>
              (Array.isArray(t?.rawAnswers) && t.rawAnswers.length > 0) ||
              activeFamilyList.some((m: any) =>
                Boolean(
                  (m.id && t.answers?.[m.id]) ||
                    (m.profileId && t.answers?.[m.profileId]) ||
                    (m.name && t.answers?.[m.name]) ||
                    m.answer
                )
              )
          );
        if (!hasAnyAnswer) {
          emptyTalkPages.push(pageNum);
        }
      }
    }

    return {
      emptyPhotoPages,
      emptyTalkPages,
      isAllReady: emptyPhotoPages.length === 0 && emptyTalkPages.length === 0,
    };
  }, [
    visible,
    effectiveCoverPhoto,
    coverStyle,
    pageFormats,
    spreadPhotos,
    spreadLayouts,
    spreadCaptions,
    customSpreadTopics,
    chatPhotos,
    smallTalkState,
    smallTalkArchiveList,
    activeFamilyList,
    getPageFormat,
    getSpreadPhotos,
    getSpreadInterviewTopics,
  ]);

  // 주문 완료 처리 (하이브리드: 12,000 P 무료 교환 또는 포인트 할인 + 차액 계좌이체)
  const processOrderSubmission = async () => {
    setIsSubmittingOrder(true);

    const orderDateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `ORD-${orderDateStr}-${randomSuffix}`;

    const bookSnapshot = {
      volume_id: selectedVolume || 'vol-1',
      title: bookTitle || '우리 가족 이야기',
      subtitle: bookSubtitle || '',
      cover_photo_url: effectiveCoverPhoto || null,
      cover_signature: coverSignature || '',
      cover_style: 'storybook',
      theme_id: selectedThemeId || 'linen',
      font_family: bookFontFamily || 'serif',
      font_size: bookFontSize || 'medium',
      spread_photos: spreadPhotos || {},
      spread_layouts: spreadLayouts || {},
      page_formats: pageFormats || {},
      spread_captions: spreadCaptions || {},
      custom_spread_topics: customSpreadTopics || {},
      prologue_essay: prologueEssay || '',
      epilogue_essay: epilogueEssay || '',
      ordered_by: currentUserName,
      ordered_at: new Date().toISOString(),
    };

    const fullShippingAddress = orderDetailAddress.trim()
      ? `${orderAddress.trim()} ${orderDetailAddress.trim()}`
      : orderAddress.trim();

    const isValidUUID = (val?: string | null) =>
      typeof val === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);

    const targetFamilyId = isValidUUID(currentUserProfile?.family_id)
      ? (currentUserProfile?.family_id ?? null)
      : null;
    const targetProfileId = isValidUUID(currentUserProfile?.id)
      ? (currentUserProfile?.id ?? null)
      : null;

    const pointReason = `실물 포토북 ${orderAddCopy ? '2권' : '1권'} ${isFullyCovered ? '100% 무료 교환' : '포인트 차감 주문'}`;

    const orderRecord = {
      family_id: targetFamilyId,
      profile_id: targetProfileId,
      volume_id: selectedVolume || 'vol-1',
      order_number: orderNumber,
      book_title: bookTitle || '우리 가족 이야기',
      cover_type:
        coverStyle === 'hardcover'
          ? '하드커버 (양장본)'
          : coverStyle === 'softcover'
          ? '소프트커버'
          : '양장본',
      page_count: TOTAL_PHOTOBOOK_PAGES || 24,
      recipient_name: orderName.trim(),
      recipient_phone: orderPhone.trim(),
      postal_code: orderPostalCode.trim(),
      shipping_address: fullShippingAddress,
      shipping_memo: orderShippingMemo.trim() || '문 앞 배송 부탁드립니다',
      points_deducted: usedPoints,
      book_snapshot: bookSnapshot,
      status: isFullyCovered ? 'pending' : 'pending_payment',
      point_reason: pointReason,
      user_name: currentUserName,
    };

    // Supabase 포토북 원자적 주문 트랜잭션 RPC 우선 호출 (미배포 환경에서는 자동 폴백)
    const createdOrder = await createPhotobookOrderInDB(orderRecord);
    if (!createdOrder || !createdOrder.ok) {
      setIsSubmittingOrder(false);
      if (createdOrder?.errorCode === 'INSUFFICIENT_POINTS') {
        Alert.alert(
          '가족 포인트 부족',
          '다른 가족 구성원이 포인트를 사용하여 보유 포인트가 부족합니다.\n최신 잔액을 확인한 뒤 다시 시도해 주세요.'
        );
      } else if (createdOrder?.errorCode === 'VOLUME_ALREADY_ORDERED') {
        onVolumeOrdered(selectedVolume);
        Alert.alert(
          '이미 주문된 권차',
          '이 권차는 이미 발간 주문이 접수되어 소장 모드로 잠금 처리되었습니다.'
        );
      } else {
        Alert.alert(
          '주문 접수 실패',
          '네트워크 또는 서버 오류로 주문을 저장하지 못했습니다.\n포인트는 차감되지 않았으니 잠시 후 다시 시도해 주세요.'
        );
      }
      return;
    }

    // 권차 잠금(is_locked) 반영 및 다른 가족 기기에 실시간 브로드캐스트 전파
    onVolumeOrdered(selectedVolume);

    // 원자적 RPC가 DB에서 포인트 차감+원장 기록을 이미 완료한 경우 중복 차감 방지
    if (createdOrder.atomicHandledPoints) {
      if (usedPoints > 0 || typeof createdOrder.new_balance === 'number') {
        onPointsDeducted(usedPoints, createdOrder.new_balance);
        if (onSyncPointsBalance && typeof createdOrder.new_balance === 'number') {
          onSyncPointsBalance(createdOrder.new_balance, {
            type: 'spend',
            amount: usedPoints,
            reason: pointReason,
            category: 'photobook',
          });
        }
      }
    } else if (onDeductPoints && usedPoints > 0) {
      // RPC 미배포 구버전 DB 폴백 시 클라이언트 차감 유지
      await Promise.resolve(onDeductPoints(usedPoints, pointReason));
      onPointsDeducted(usedPoints);
    }

    setIsSubmittingOrder(false);
    onClose();

    if (onSendOrderNotice) {
      const orderPayload = {
        orderNumber,
        bookTitle,
        volume: selectedVolume,
        copies: orderAddCopy ? 2 : 1,
        totalPrice: cashDiff,
        pointsUsed: usedPoints,
        recipient: orderName.trim(),
        address: fullShippingAddress,
        postalCode: orderPostalCode.trim(),
      };
      onSendOrderNotice(`[포토북카드] ${JSON.stringify(orderPayload)}`);
    }

    if (isFullyCovered) {
      Alert.alert(
        '양장본 실물 포토북 무료 교환 완료! 📦',
        `[${bookTitle}] 총 ${orderAddCopy ? '2권 (선물용 1권 포함)' : '1권'}이 인쇄 제작에 들어갑니다.\n\n• 주문번호: ${orderNumber}\n• 가족 포인트 사용: -${usedPoints.toLocaleString()} P (100% 전액 교환)\n• 실결제 금액: 0원 (무료 배송)\n• 정밀 POD 인쇄 (150×210mm A5 클래식 ${TOTAL_PHOTOBOOK_PAGES}P 랑데뷰 160g 양장본)\n• 예상 배송일: 영업일 기준 3~4일 이내\n\n주문 접수된 권차는 원본 보존을 위해 수정이 잠금 처리되며, 다음 권차에서 새로운 이야기를 담아보세요! ✨`,
        [
          { text: '소장본 감상하기', style: 'cancel' },
          { text: '다음 권차 시작하기 ✨', onPress: onStartNextVolume },
        ]
      );
    } else {
      Alert.alert(
        '양장본 인쇄 주문 접수 완료 (입금 대기) 📦',
        `[${bookTitle}] 총 ${orderAddCopy ? '2권 (선물용 1권 포함)' : '1권'} 주문이 접수되었습니다.\n\n• 주문번호: ${orderNumber}\n• 가족 포인트 할인: -${usedPoints.toLocaleString()} P\n• 입금하실 금액: ${cashDiff.toLocaleString()}원 (배송비 무료)\n• 입금 계좌: 카카오뱅크 3333-28-5683901 (예금주: FamLink)\n• 입금자명: ${orderName.trim()}\n\n입금 확인 즉시 정밀 POD 양장본 인쇄 제작이 시작됩니다! ✨\n\n주문 접수된 권차는 원본 보존을 위해 수정이 잠금 처리되며, 다음 권차에서 새로운 이야기를 이어갈 수 있습니다!`,
        [
          { text: '소장본 감상하기', style: 'cancel' },
          { text: '다음 권차 시작하기 ✨', onPress: onStartNextVolume },
        ]
      );
    }
  };

  const handleExecuteOrder = async () => {
    if (!orderName.trim() || !orderPhone.trim() || !orderPostalCode.trim() || !orderAddress.trim()) {
      Alert.alert('알림', '받는 분 성함, 연락처, 우편번호, 배송지 주소를 모두 입력해주세요.');
      return;
    }

    Alert.alert(
      '실물 양장본 주문 확정 📦',
      `[${bookTitle}] 총 ${orderAddCopy ? '2권' : '1권'}을 주문하시겠습니까?\n\n⚠️ 필수 확인 사항:\n주문 접수 후 인쇄가 시작되면 현재 권차(${currentVolObj.label})는 원본 보존을 위해 더 이상 사진과 글을 수정할 수 없습니다(소장 모드 전환).\n\n완성된 내용에 이상이 없는지 확인하셨다면 주문을 확정해 주세요.`,
      [
        { text: '다시 확인하기', style: 'cancel' },
        {
          text: '주문 확정하기',
          onPress: processOrderSubmission,
        },
      ]
    );
  };

  const renderContent = () => (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.modalBackdrop}
    >
      <View style={styles.orderSheetCard}>
        <View style={styles.sheetHeader}>
          <View style={{ flex: 1, marginRight: 12 }}>
            <Text style={styles.sheetTitle}>실물 양장 포토북 주문</Text>
            <Text style={styles.sheetSub}>
              {isFullyCovered
                ? '가족 포인트로 소중한 기록을 무료 제작할 수 있어요.'
                : '보유 포인트를 모두 사용하고, 남은 금액만 계좌이체로 결제할 수 있어요.'}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <X size={20} color="#1C1917" />
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.orderFormScroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* 도서 명세 요약 */}
          <View style={styles.orderSummaryCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <Text style={[styles.orderBookTitle, { flex: 1, marginRight: 8 }]} numberOfLines={1}>{bookTitle}</Text>
              <View style={{ backgroundColor: '#FFEDD5', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <Lock size={11} color="#EA580C" strokeWidth={2.4} />
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#C2410C' }}>인쇄 시작 시 잠금</Text>
              </View>
            </View>
            <Text style={styles.orderBookSub}>
              150×210mm A5 세로형 · {TOTAL_PHOTOBOOK_PAGES}페이지 · 무광 하드커버 양장제본 · 세네카 책등 6mm 인쇄
            </Text>
            <View style={styles.priceDivider} />
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>기본 1권</Text>
              <Text style={[styles.priceVal, { color: colors.primary, fontWeight: '800' }]}>
                {PHOTOBOOK_POINT_PRICE.toLocaleString()}원 · {PHOTOBOOK_POINT_PRICE.toLocaleString()} P 교환 가능
              </Text>
            </View>
          </View>

          {/* 🔍 주문 전 16P 자동 사전 검수(빈 사진·미답변 페이지 점검) 카드 */}
          <View
            style={{
              backgroundColor: preflightCheck.isAllReady ? '#F0FDF4' : '#FFFBEB',
              borderWidth: 1,
              borderColor: preflightCheck.isAllReady ? '#BBF7D0' : '#FDE68A',
              borderRadius: 12,
              padding: 11,
              marginBottom: 12,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 3, gap: 6 }}>
              {preflightCheck.isAllReady ? (
                <CheckCircle2 size={14} color="#16A34A" strokeWidth={2.5} />
              ) : (
                <Info size={14} color="#D97706" strokeWidth={2.5} />
              )}
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '800',
                  color: preflightCheck.isAllReady ? '#166534' : '#92400E',
                }}
              >
                {preflightCheck.isAllReady
                  ? `인쇄 사전 검수 완료 · 모든 ${TOTAL_PHOTOBOOK_PAGES}페이지가 알차게 채워졌습니다 ✨`
                  : '인쇄 전 확인 · 비어 있는 페이지가 감지되었습니다'}
              </Text>
            </View>
            {!preflightCheck.isAllReady && (
              <Text style={{ fontSize: 12, color: '#B45309', lineHeight: 18 }}>
                {preflightCheck.emptyPhotoPages.length > 0
                  ? `• 사진이 비어 있는 페이지: ${preflightCheck.emptyPhotoPages.map((p) => (p === 0 ? '겉표지' : `P.${p}`)).join(', ')}\n`
                  : ''}
                {preflightCheck.emptyTalkPages.length > 0
                  ? `• 답변이 비어 있는 문답 페이지: ${preflightCheck.emptyTalkPages.map((p) => `P.${p}`).join(', ')}\n`
                  : ''}
                주문 전에 해당 페이지를 채우거나 다른 사진/문답으로 교체하면 더 완성도 높은 책이 됩니다.
              </Text>
            )}
          </View>

          {/* 🌟 가족 활동 포인트 현황 카드 (DB 실시간 동기화) */}
          <View style={styles.pointsDiscountCard}>
            <View style={styles.pointsHeaderRow}>
              <View style={styles.pointsTitleGroup}>
                <Award size={16} color="#059669" style={{ marginRight: 6 }} />
                <Text style={styles.pointsTitleText}>온 가족 활동 포인트</Text>
              </View>
              <View style={styles.holdingPointsBadge}>
                <Text style={styles.holdingPointsBadgeText}>
                  보유 {currentFamilyPoints.toLocaleString()} P
                </Text>
              </View>
            </View>

            {isFullyCovered ? (
              <View
                style={[
                  styles.pointsApplyBtn,
                  { borderColor: '#059669', backgroundColor: '#ECFDF5' },
                ]}
              >
                <View
                  style={[
                    styles.pointsCheckSquare,
                    { backgroundColor: '#059669', borderColor: '#059669' },
                  ]}
                >
                  <Check size={12} color="#FFFFFF" strokeWidth={3} />
                </View>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.pointsApplyTitle}>
                    100% 무료 교환 가능 ✨
                  </Text>
                  <Text style={styles.pointsApplySub}>
                    가족 포인트 -{usedPoints.toLocaleString()} P가 전액 적용되어 실결제 금액은 0원(무료 배송)입니다!
                  </Text>
                </View>
                <Text style={[styles.pointsDiscountAmt, { color: '#059669', fontWeight: '800' }]}>
                  -{usedPoints.toLocaleString()} P
                </Text>
              </View>
            ) : (
              <View style={[styles.pointsApplyBtn, { borderColor: '#FDBA74', backgroundColor: '#FFF7ED' }]}>
                <View style={[styles.pointsCheckSquare, { backgroundColor: '#EA580C', borderColor: '#EA580C' }]}>
                  <Check size={12} color="#FFFFFF" strokeWidth={3} />
                </View>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={[styles.pointsApplyTitle, { color: '#C2410C' }]}>
                    보유 {usedPoints.toLocaleString()} P 전액 할인 적용 ✨
                  </Text>
                  <Text style={[styles.pointsApplySub, { color: '#9A3412' }]}>
                    {usedPoints > 0
                      ? `보유한 포인트 ${usedPoints.toLocaleString()} P를 전액 할인받고, 남은 차액 ${cashDiff.toLocaleString()}원만 계좌이체로 결제하여 바로 제작할 수 있어요!`
                      : `보유 포인트가 없어도 전액 계좌이체(${cashDiff.toLocaleString()}원)로 지금 바로 실물 책을 주문할 수 있어요!`}
                  </Text>
                </View>
                {usedPoints > 0 && (
                  <Text style={[styles.pointsDiscountAmt, { color: '#C2410C', fontWeight: '800' }]}>
                    -{usedPoints.toLocaleString()}원
                  </Text>
                )}
              </View>
            )}
          </View>

          {/* 추가 옵션: 조부모님/선물용 1권 추가 (+12,000원 / +12,000 P) */}
          <TouchableOpacity
            style={[styles.addCopyBox, orderAddCopy && styles.addCopyBoxActive]}
            onPress={() => setOrderAddCopy(!orderAddCopy)}
            activeOpacity={0.85}
          >
            <View style={styles.addCopyCheckbox}>
              {orderAddCopy && <Check size={14} color="#FFFFFF" strokeWidth={3} />}
            </View>
            <View style={{ flex: 1, marginRight: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                <Text style={styles.addCopyTitle}>부모님/조부모님 선물용 +1권 추가</Text>
                <View style={[styles.discountBadge, { backgroundColor: '#FFF5F2', borderColor: '#FFE8E0', borderWidth: 1 }]}>
                  <Text style={[styles.discountBadgeText, { color: colors.primary }]}>선물용</Text>
                </View>
              </View>
              <Text style={styles.addCopySub}>
                권당 +{PHOTOBOOK_EXTRA_COPY_POINT.toLocaleString()}원 (포인트 사용 가능)으로 함께 제작해 드려요.
              </Text>
            </View>
            <Text style={[styles.addCopyPriceText, { color: colors.primary }]}>
              +{PHOTOBOOK_EXTRA_COPY_POINT.toLocaleString()}원
            </Text>
          </TouchableOpacity>

          {/* 총 결제 예정 금액 배너 */}
          <View style={styles.totalPriceBanner}>
            <View style={{ flex: 1, marginRight: 10 }}>
              <Text style={styles.totalPriceLabel}>
                {isFullyCovered ? '사용할 가족 포인트' : '최종 결제 금액 (무료배송)'}
              </Text>
              <Text style={styles.totalPriceSubNotice}>
                {isFullyCovered
                  ? '추가 결제 금액 0원 · 무료배송 ✨'
                  : usedPoints > 0
                  ? `가족 포인트 -${usedPoints.toLocaleString()} P 할인 적용 · 무료배송 ✨`
                  : '무료배송 포함'}
              </Text>
            </View>
            <Text style={[styles.totalPriceNumber, { color: colors.primary }]}>
              {isFullyCovered
                ? `${usedPoints.toLocaleString()} P`
                : `${cashDiff.toLocaleString()}원`}
            </Text>
          </View>

          {/* 계좌이체 입금 안내 카드 (차액이 있을 경우에만 표시) */}
          {cashDiff > 0 && (
            <View style={{ backgroundColor: '#F8FAFC', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                <Info size={14} color="#475569" style={{ marginRight: 6 }} />
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B' }}>
                  계좌이체 입금 안내 (인쇄비 지원)
                </Text>
              </View>
              <Text style={{ fontSize: 12, color: '#334155', fontWeight: '700', marginTop: 2 }}>
                카카오뱅크 3333-28-5683901 (FamLink)
              </Text>
              <Text style={{ fontSize: 12, color: '#64748B', marginTop: 4, lineHeight: 18 }}>
                • 입금자명을 아래 받는 분 성함('{orderName.trim() || '홍길동'}')과 동일하게 입금해 주시면 확인 후 즉시 제작에 들어갑니다.
              </Text>
            </View>
          )}

          {/* 배송지 입력 필드 */}
          <Text style={styles.formInputLabel}>받는 분 성함</Text>
          <TextInput
            style={styles.formInput}
            value={orderName}
            onChangeText={setOrderName}
            placeholder="성함을 입력하세요"
          />

          <Text style={styles.formInputLabel}>연락처</Text>
          <TextInput
            style={styles.formInput}
            value={orderPhone}
            onChangeText={setOrderPhone}
            placeholder="연락처를 입력하세요"
            keyboardType="phone-pad"
          />

          <Text style={styles.formInputLabel}>우편번호</Text>
          <View style={styles.addressRow}>
            <TextInput
              style={[styles.formInput, { flex: 1, marginBottom: 0 }]}
              value={orderPostalCode}
              onChangeText={setOrderPostalCode}
              placeholder="우편번호 (예: 06234)"
              keyboardType="numeric"
            />
            <TouchableOpacity
              style={styles.addressSearchBtn}
              onPress={handleSearchAddress}
              activeOpacity={0.8}
            >
              <Search size={14} color="#FFFFFF" style={{ marginRight: 4 }} />
              <Text style={styles.addressSearchBtnText}>주소 검색</Text>
            </TouchableOpacity>
          </View>

          {/* 📱 모바일 앱 전용 인앱 도로명·우편번호 실시간 검색창 */}
          {mobileAddrSearchVisible && (
            <View
              style={{
                backgroundColor: '#FFF5F2',
                borderWidth: 1,
                borderColor: '#FFE8E0',
                borderRadius: 12,
                padding: 12,
                marginBottom: 12,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#C2410C' }}>
                  🔍 도로명 · 지번 · 아파트명 검색
                </Text>
                <TouchableOpacity onPress={() => setMobileAddrSearchVisible(false)}>
                  <X size={15} color="#78716C" />
                </TouchableOpacity>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <TextInput
                  style={[styles.formInput, { flex: 1, marginBottom: 0, backgroundColor: '#FFFFFF', height: 42 }]}
                  value={mobileAddrKeyword}
                  onChangeText={setMobileAddrKeyword}
                  placeholder="예: 테헤란로 152, 판교역로 166"
                  returnKeyType="search"
                  onSubmitEditing={handleRunMobileAddressQuery}
                />
                <TouchableOpacity
                  style={[styles.addressSearchBtn, { height: 42, paddingHorizontal: 14 }]}
                  onPress={handleRunMobileAddressQuery}
                  disabled={isSearchingMobileAddr}
                  activeOpacity={0.8}
                >
                  <Text style={styles.addressSearchBtnText}>
                    {isSearchingMobileAddr ? '검색중' : '찾기'}
                  </Text>
                </TouchableOpacity>
              </View>

              {mobileAddrResults.length > 0 && (
                <View style={{ marginTop: 10, maxHeight: 190 }}>
                  {mobileAddrResults.slice(0, 5).map((item, idx) => (
                    <TouchableOpacity
                      key={`${item.zonecode}-${idx}`}
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: 10,
                        paddingVertical: 9,
                        paddingHorizontal: 11,
                        marginBottom: 6,
                        borderWidth: 1,
                        borderColor: '#F5F0E8',
                      }}
                      onPress={() => {
                        setOrderPostalCode(item.zonecode);
                        setOrderAddress(item.fullAddress);
                        setMobileAddrSearchVisible(false);
                      }}
                      activeOpacity={0.75}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
                        <View
                          style={{
                            backgroundColor: '#FF6B47',
                            borderRadius: 4,
                            paddingHorizontal: 5,
                            paddingVertical: 1,
                            marginRight: 6,
                          }}
                        >
                          <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#FFFFFF' }}>
                            {item.zonecode}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#1C1917', flex: 1 }} numberOfLines={1}>
                          {item.fullAddress}
                        </Text>
                      </View>
                      {Boolean(item.jibunAddress) && (
                        <Text style={{ fontSize: 11.5, color: '#78716C' }} numberOfLines={1}>
                          지번: {item.jibunAddress}
                        </Text>
                      )}
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          )}

          <Text style={styles.formInputLabel}>배송지 기본 주소</Text>
          <TextInput
            style={styles.formInput}
            value={orderAddress}
            onChangeText={setOrderAddress}
            placeholder="주소 검색 버튼을 눌러 주소를 선택하세요"
          />

          <Text style={styles.formInputLabel}>상세 주소 (동·호수 등)</Text>
          <TextInput
            style={styles.formInput}
            value={orderDetailAddress}
            onChangeText={setOrderDetailAddress}
            placeholder="상세 주소를 입력하세요 (예: 101동 1204호)"
          />

          <Text style={styles.formInputLabel}>배송 요청사항</Text>
          <TextInput
            style={styles.formInput}
            value={orderShippingMemo}
            onChangeText={setOrderShippingMemo}
            placeholder="배송 요청사항 (예: 문 앞에 놓아주세요)"
          />

          {/* 🔒 주문 전 안내 · 청약철회 및 품질 보증 아코디언 요약 카드 (12px+ 가독성) */}
          <View style={styles.orderNoticeAccordion}>
            <View style={styles.orderNoticeSummaryHeader}>
              <View style={styles.orderNoticeSummaryTitleRow}>
                <Lock size={15} color="#EA580C" strokeWidth={2.4} />
                <Text style={styles.orderNoticeSummaryTitle}>
                  주문 접수 후 인쇄가 시작되면 수정할 수 없습니다
                </Text>
              </View>
            </View>
            <Text style={styles.orderNoticeSummarySub}>
              1시간 이내 무료 취소 · 파본 100% 무료 재제작 · 주문 후 다음 권차 자동 생성
            </Text>

            <TouchableOpacity
              style={styles.orderNoticeToggleRow}
              onPress={() => setTermsExpanded((prev) => !prev)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityState={{ expanded: termsExpanded }}
            >
              <Text style={styles.orderNoticeToggleText}>
                {termsExpanded
                  ? '청약철회 · 품질 보증 및 주의사항 접기'
                  : '청약철회 · 품질 보증 및 주의사항 자세히 보기'}
              </Text>
              {termsExpanded ? (
                <ChevronUp size={16} color="#9A3412" />
              ) : (
                <ChevronDown size={16} color="#9A3412" />
              )}
            </TouchableOpacity>

            {termsExpanded && (
              <View style={styles.orderNoticeBody}>
                <View>
                  <Text style={styles.orderNoticeSectionTitle}>
                    1. 수정 잠금 및 다음 권차 안내
                  </Text>
                  <Text style={styles.orderNoticeBodyText}>
                    • 주문 접수 후 인쇄가 시작되면 현재 권차({currentVolObj.label})의 사진과 글은 원본 보존을 위해 수정할 수 없습니다(소장 모드 전환).{'\n'}
                    • 오탈자나 사진 배치가 올바른지 마지막으로 확인하신 후 주문해 주세요.{'\n'}
                    • 주문 완료 후에는 새로운 추억을 담을 수 있는 다음 권차(Vol. 2, Vol. 3...)가 자동으로 열립니다.
                  </Text>
                </View>

                <View>
                  <Text style={styles.orderNoticeSectionTitle}>
                    2. 맞춤 제작(POD) 청약철회 및 품질 보증
                  </Text>
                  <Text style={styles.orderNoticeBodyText}>
                    • 주문 접수 후 1시간 이내(인쇄 준비 전)에는 100% 즉시 취소 및 포인트·결제액 전액 복구가 가능합니다.{'\n'}
                    • 전자상거래법 제17조 제2항 제6호에 따라 인쇄소 제작 착수 이후에는 1:1 맞춤 도서 특성상 단순 변심 환불이 불가합니다.{'\n'}
                    • 파본·인쇄 불량·배송 파손 시 100% 무료 재제작 및 재배송해 드립니다.{'\n'}
                    • 상호: 팸링크(FamLink) | 사업자등록번호: 302-42-01661
                  </Text>
                </View>
              </View>
            )}
          </View>

          {!isFullyCovered && (
            <View
              style={{
                backgroundColor: '#FFF7ED',
                borderWidth: 1,
                borderColor: '#FED7AA',
                borderRadius: 12,
                padding: 12,
                marginBottom: 12,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#C2410C', marginBottom: 2 }}>
                  무통장 입금 계좌 안내
                </Text>
                <Text style={{ fontSize: 12, color: '#9A3412', fontWeight: '600' }}>
                  {FAMLINK_BANK_LABEL}
                </Text>
              </View>
              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: '#FFFFFF',
                  borderWidth: 1,
                  borderColor: '#FDBA74',
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 8,
                }}
                onPress={async () => {
                  try {
                    await Clipboard.setStringAsync(FAMLINK_BANK_ACCOUNT);
                    Alert.alert('계좌번호 복사 완료', `카카오뱅크 ${FAMLINK_BANK_ACCOUNT}가 복사되었습니다.`);
                  } catch (_) {
                    Alert.alert('입금 계좌 안내', FAMLINK_BANK_LABEL);
                  }
                }}
                activeOpacity={0.8}
              >
                <Copy size={13} color="#C2410C" style={{ marginRight: 4 }} />
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#C2410C' }}>계좌 복사</Text>
              </TouchableOpacity>
            </View>
          )}

          <TouchableOpacity
            style={styles.submitOrderBtn}
            onPress={handleExecuteOrder}
            disabled={isSubmittingOrder}
            activeOpacity={0.85}
          >
            <Gift size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={styles.submitOrderBtnText}>
              {isSubmittingOrder
                ? '주문 신청 접수 중...'
                : isFullyCovered
                ? `🎉 포인트로 총 ${orderAddCopy ? '2권' : '1권'} 무료 교환하기`
                : usedPoints > 0
                ? `포인트 할인 적용 · ${cashDiff.toLocaleString()}원 주문하기`
                : `${cashDiff.toLocaleString()}원 주문하기`}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );

  if (asOverlay) {
    if (!visible) return null;
    return <View style={styles.inViewerModalOverlay}>{renderContent()}</View>;
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {visible && renderContent()}
    </Modal>
  );
}
