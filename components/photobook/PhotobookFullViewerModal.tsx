import React from 'react';
import {
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  Modal,
  Platform,
} from 'react-native';
import {
  ShoppingBag,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react-native';
import { colors, WEB_APP_MAX_WIDTH } from '../../theme';
import { TOTAL_PHOTOBOOK_PAGES } from './photobookConstants';
import styles from './PhotobookStyles';

export interface PhotobookPageDescriptor {
  pageNum: number;
  isCover: boolean;
  sIdx?: number;
  side?: 'left' | 'right';
  sDef?: any;
  label: string;
}

export interface PhotobookFullViewerModalProps {
  visible: boolean;
  viewerPageNum: number;
  setViewerPageNum: (pageNum: number) => void;
  onClose: () => void;
  onHardwareBackPress: () => void;
  onGoToViewerPage: (pageNum: number) => void;
  onOpenOrderModal: () => void;
  viewerScrollRef: React.RefObject<any>;
  windowWidth: number;
  isCompactViewerHeight: boolean;
  viewerCanvasWidth: number;
  viewerCanvasHeight: number;
  pagesList: PhotobookPageDescriptor[];
  currentTheme: { bg: string; border: string; [key: string]: any };
  renderCoverPage: (isFull?: boolean, isViewer?: boolean) => React.ReactNode;
  renderPage: (
    sIdx: number,
    side: 'left' | 'right',
    isFull?: boolean,
    isViewer?: boolean
  ) => React.ReactNode;
  overlayModals?: React.ReactNode;
}

export default function PhotobookFullViewerModal({
  visible,
  viewerPageNum,
  setViewerPageNum,
  onClose,
  onHardwareBackPress,
  onGoToViewerPage,
  onOpenOrderModal,
  viewerScrollRef,
  windowWidth,
  isCompactViewerHeight,
  viewerCanvasWidth,
  viewerCanvasHeight,
  pagesList,
  currentTheme,
  renderCoverPage,
  renderPage,
  overlayModals,
}: PhotobookFullViewerModalProps) {
  const rawWinW = windowWidth || Dimensions.get('window').width;
  const effectiveWinW =
    Platform.OS === 'web' ? Math.min(rawWinW, WEB_APP_MAX_WIDTH) : rawWinW;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={false}
      statusBarTranslucent
      onRequestClose={onHardwareBackPress}
    >
      <View style={styles.fullViewerWebOuter}>
      <View style={styles.fullViewerContainer}>
        {/* 상단 내비게이션 바: [편집으로 돌아가기], [P.X / 16P], [주문하기] */}
        <View style={styles.fullViewerHeader}>
          <TouchableOpacity
            style={styles.fullViewerCloseBtn}
            onPress={onClose}
            activeOpacity={0.8}
          >
            <X size={16} color={colors.text.secondary} style={{ marginRight: 4 }} />
            <Text style={styles.fullViewerCloseText}>편집으로 돌아가기</Text>
          </TouchableOpacity>

          <View style={styles.fullViewerPageBadge}>
            <Text style={styles.fullViewerPageBadgeText}>
              {viewerPageNum === 0
                ? '📘 하드커버 겉표지'
                : `P.${viewerPageNum} / ${TOTAL_PHOTOBOOK_PAGES}P`}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.fullViewerOrderBtn}
            onPress={onOpenOrderModal}
            activeOpacity={0.85}
          >
            <ShoppingBag size={13} color="#FFFFFF" style={{ marginRight: 4 }} />
            <Text style={styles.fullViewerOrderBtnText}>주문하기</Text>
          </TouchableOpacity>
        </View>

        {/* 중앙 가로 페이징 실물 책 리더 스크롤뷰 (150×210mm A5 세로형 1:1.4 비율) */}
        <ScrollView
          ref={viewerScrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onMomentumScrollEnd={(e) => {
            const { contentOffset, layoutMeasurement } = e.nativeEvent;
            const pageW = layoutMeasurement?.width || effectiveWinW;
            if (pageW > 0) {
              const newP = Math.round(contentOffset.x / pageW);
              if (newP >= 0 && newP <= TOTAL_PHOTOBOOK_PAGES) {
                setViewerPageNum(newP);
              }
            }
          }}
          style={{ flex: 1, width: effectiveWinW }}
          contentContainerStyle={{ alignItems: 'center' }}
        >
          {pagesList.map((p) => {
            const pagePadV = isCompactViewerHeight ? 4 : 12;
            if (p.isCover) {
              return (
                <View
                  key="viewer-cover"
                  style={{
                    width: effectiveWinW,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingVertical: pagePadV,
                  }}
                >
                  <View
                    style={[
                      styles.viewerPageFrame,
                      {
                        backgroundColor: currentTheme.bg,
                        borderColor: currentTheme.border,
                        width: viewerCanvasWidth,
                        height: viewerCanvasHeight,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.viewerPageInner,
                        isCompactViewerHeight && { padding: 10 },
                      ]}
                    >
                      {renderCoverPage(true, true)}
                    </View>
                  </View>
                </View>
              );
            }

            const sIdx = p.sIdx ?? 0;
            const side = p.side ?? 'left';
            const { pageNum } = p;
            return (
              <View
                key={`viewer-p-${pageNum}`}
                style={{
                  width: effectiveWinW,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingVertical: pagePadV,
                }}
              >
                <View
                  style={[
                    styles.viewerPageFrame,
                    {
                      backgroundColor: currentTheme.bg,
                      borderColor: currentTheme.border,
                      width: viewerCanvasWidth,
                      height: viewerCanvasHeight,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.viewerPageInner,
                      isCompactViewerHeight && { padding: 10 },
                    ]}
                  >
                    {renderPage(sIdx, side, true, true)}
                  </View>
                </View>
              </View>
            );
          })}
        </ScrollView>

        {/* 하단 페이지 점프 컨트롤 바: [이전 장], 스와이프 안내, [다음 장] */}
        <View style={styles.fullViewerBottomBar}>
          <TouchableOpacity
            style={[styles.viewerNavArrowBtn, viewerPageNum === 0 && { opacity: 0.3 }]}
            disabled={viewerPageNum === 0}
            onPress={() => onGoToViewerPage(viewerPageNum - 1)}
            activeOpacity={0.7}
          >
            <ChevronLeft size={15} color={colors.text.primary} style={{ marginRight: 2 }} />
            <Text style={styles.viewerNavArrowText}>이전 장</Text>
          </TouchableOpacity>

          <View style={styles.viewerGuideInfo}>
            <Text style={styles.viewerGuideInfoText}>
              💡 사진이나 질문을 터치하여 실물 크기로 바로 편집하세요
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.viewerNavArrowBtn,
              viewerPageNum === TOTAL_PHOTOBOOK_PAGES && { opacity: 0.3 },
            ]}
            disabled={viewerPageNum === TOTAL_PHOTOBOOK_PAGES}
            onPress={() => onGoToViewerPage(viewerPageNum + 1)}
            activeOpacity={0.7}
          >
            <Text style={styles.viewerNavArrowText}>다음 장</Text>
            <ChevronRight size={15} color={colors.text.primary} style={{ marginLeft: 2 }} />
          </TouchableOpacity>
        </View>

        {/* 인-뷰어 오버레이 모달들 (네이티브 중복 Modal 충돌 없이 즉시 표시) */}
        {overlayModals}
      </View>
      </View>
    </Modal>
  );
}
