import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Pressable,
  ScrollView,
  Image,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import {
  X,
  ArrowLeft,
  Palette,
  Check,
  Camera,
  CheckCircle2,
  Clock,
  Archive,
  Sparkles,
  BookOpen,
  Share2,
} from 'lucide-react-native';
import UserAvatar from '../UserAvatar';
import { colors } from '../../theme';
import { formatChatRoomTime } from '../../utils/messageHelpers';
import {
  WEEKLY_COLOR_PALETTE,
  WeeklyColorSpec,
  WeeklyColorArchiveSummary,
  WeeklyColorArchiveEntry,
  WeeklyColorArchiveStatus,
  WeeklyCollagePhotoItem,
  getQuarterLabelForWeekKey,
  getAdaptiveCollageRowCounts,
} from './colorChallengeConstants';
import {
  buildPostcardExportPayload,
  exportColorPostcard,
} from './colorPostcardExporter';
import { ResolvedSenderInfo } from './FeedPostCard';
import styles from './FeedStyles';

export interface ColorArchiveModalProps {
  visible: boolean;
  archive: WeeklyColorArchiveSummary;
  resolveSender: (
    profileId?: string,
    senderRole?: string,
    senderObj?: any,
    senderName?: string | null
  ) => ResolvedSenderInfo;
  onClose: () => void;
  onPressStartChallenge?: () => void;
}

const SWATCH_ROWS: ReadonlyArray<ReadonlyArray<WeeklyColorSpec>> = [
  WEEKLY_COLOR_PALETTE.slice(0, 4),
  WEEKLY_COLOR_PALETTE.slice(4, 8),
  WEEKLY_COLOR_PALETTE.slice(8, 12),
];

function formatPostcardDate(createdAt?: string, fallbackTimestamp?: string): string {
  if (createdAt) {
    const d = new Date(createdAt);
    if (!isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}.${m}.${day}`;
    }
  }
  return formatChatRoomTime(createdAt, fallbackTimestamp || '기록');
}

function getStatusMeta(status: WeeklyColorArchiveStatus): {
  label: string;
  badgeStyle: any;
  textStyle: any;
  iconColor: string;
} {
  if (status === 'completed') {
    return {
      label: '전원 완성',
      badgeStyle: styles.statusBadgeCompleted,
      textStyle: styles.statusBadgeTextCompleted,
      iconColor: '#065F46',
    };
  }
  if (status === 'in_progress') {
    return {
      label: '진행 중',
      badgeStyle: styles.statusBadgeInProgress,
      textStyle: styles.statusBadgeTextInProgress,
      iconColor: colors.primaryText,
    };
  }
  return {
    label: '보존됨',
    badgeStyle: styles.statusBadgeArchived,
    textStyle: styles.statusBadgeTextArchived,
    iconColor: colors.text.secondary,
  };
}

function StatusBadge({ status }: { status: WeeklyColorArchiveStatus }): React.ReactElement {
  const meta = getStatusMeta(status);
  return (
    <View style={[styles.statusBadge, meta.badgeStyle]}>
      {status === 'completed' ? (
        <CheckCircle2 size={12} color={meta.iconColor} />
      ) : status === 'in_progress' ? (
        <Clock size={12} color={meta.iconColor} />
      ) : (
        <Archive size={12} color={meta.iconColor} />
      )}
      <Text style={[styles.statusBadgeText, meta.textStyle]}>{meta.label}</Text>
    </View>
  );
}

export default function ColorArchiveModal({
  visible,
  archive,
  resolveSender,
  onClose,
  onPressStartChallenge,
}: ColorArchiveModalProps): React.ReactElement {
  const [selectedWeekKey, setSelectedWeekKey] = useState<string | null>(null);
  const [selectedColorFilterId, setSelectedColorFilterId] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{
    uri: string;
    authorName: string;
    dateLabel: string;
  } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const isMountedRef = useRef(true);
  const exportSessionIdRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      exportSessionIdRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!visible) {
      exportSessionIdRef.current += 1;
      setSelectedWeekKey(null);
      setSelectedColorFilterId(null);
      setPreviewPhoto(null);
      setIsExporting(false);
    }
  }, [visible]);

  useEffect(() => {
    exportSessionIdRef.current += 1;
    setIsExporting(false);
  }, [selectedWeekKey]);

  const collectedSet = useMemo(
    () => new Set(archive.collectedColorIds),
    [archive.collectedColorIds]
  );

  const selectedEntry: WeeklyColorArchiveEntry | null = useMemo(() => {
    if (!selectedWeekKey) return null;
    return archive.entries.find((e) => e.weekKey === selectedWeekKey) || null;
  }, [archive.entries, selectedWeekKey]);

  const filteredEntries = useMemo(() => {
    if (!selectedColorFilterId) return archive.entries;
    return archive.entries.filter(
      (e) => (e.colorSpec?.id || e.colorId) === selectedColorFilterId
    );
  }, [archive.entries, selectedColorFilterId]);

  const selectedFilterColorSpec = useMemo(() => {
    if (!selectedColorFilterId) return null;
    return WEEKLY_COLOR_PALETTE.find((c) => c.id === selectedColorFilterId) || null;
  }, [selectedColorFilterId]);

  // 연도/분기별 그룹핑 후 2열 행 배열로 분할
  const quarterSections = useMemo(() => {
    const groups: Array<{ quarterLabel: string; rows: WeeklyColorArchiveEntry[][] }> = [];
    const groupMap = new Map<string, WeeklyColorArchiveEntry[]>();
    for (const entry of filteredEntries) {
      const qLabel = getQuarterLabelForWeekKey(entry.weekKey);
      let list = groupMap.get(qLabel);
      if (!list) {
        list = [];
        groupMap.set(qLabel, list);
      }
      list.push(entry);
    }
    groupMap.forEach((list, quarterLabel) => {
      const rows: WeeklyColorArchiveEntry[][] = [];
      for (let i = 0; i < list.length; i += 2) {
        rows.push(list.slice(i, i + 2));
      }
      groups.push({ quarterLabel, rows });
    });
    return groups;
  }, [filteredEntries]);

  const handleRequestClose = useCallback(() => {
    if (previewPhoto) {
      setPreviewPhoto(null);
      return;
    }
    if (selectedEntry) {
      setSelectedWeekKey(null);
      return;
    }
    onClose();
  }, [previewPhoto, selectedEntry, onClose]);

  const handlePressSwatch = useCallback((spec: WeeklyColorSpec) => {
    setSelectedColorFilterId((prev) => (prev === spec.id ? null : spec.id));
  }, []);

  const handlePressDetailPhoto = useCallback(
    (photo: WeeklyCollagePhotoItem) => {
      const sender = resolveSender(
        photo.senderKey,
        photo.senderKey,
        null,
        photo.senderName
      );
      setPreviewPhoto({
        uri: photo.uri,
        authorName: sender.name,
        dateLabel: formatPostcardDate(photo.createdAt),
      });
    },
    [resolveSender]
  );

  const handleExportPostcard = useCallback(
    async (entry: WeeklyColorArchiveEntry) => {
      if (isExporting) return;
      const reqId = ++exportSessionIdRef.current;
      setIsExporting(true);
      try {
        const payload = buildPostcardExportPayload(entry, (input) => {
          const resolved = resolveSender(
            input.profileId || input.senderKey,
            input.sender || input.senderKey,
            input.senderObj,
            input.senderName
          );
          return resolved.name;
        });

        const result = await exportColorPostcard(payload);
        if (!isMountedRef.current || exportSessionIdRef.current !== reqId) return;

        if (result.method === 'cancelled') {
          return;
        }

        if (result.ok) {
          const fallbackNote =
            result.failedPhotoCount && result.failedPhotoCount > 0
              ? '\n(일부 외부 사진은 컬러 플레이스홀더로 안전하게 대체되었어요.)'
              : '';
          if (result.method === 'web-share') {
            Alert.alert(
              '엽서 공유 완료',
              `${payload.weekLabel} ${payload.colorName} 컬러 엽서 이미지를 공유했어요.${fallbackNote}`
            );
          } else if (result.method === 'web-download') {
            Alert.alert(
              '엽서 저장 완료',
              `${payload.weekLabel} ${payload.colorName} 컬러 엽서(PNG)를 저장했어요.${fallbackNote}`
            );
          } else {
            Alert.alert(
              '엽서 공유 완료',
              `${payload.weekLabel} ${payload.colorName} 컬러 엽서 요약을 공유했어요.`
            );
          }
          return;
        }

        Alert.alert(
          '엽서 저장 실패',
          result.error || '컬러 엽서를 만드는 중 문제가 발생했어요. 잠시 후 다시 시도해 주세요.'
        );
      } catch (err: any) {
        if (!isMountedRef.current || exportSessionIdRef.current !== reqId) return;
        Alert.alert(
          '엽서 저장 실패',
          err?.message || '컬러 엽서를 만드는 중 문제가 발생했어요. 잠시 후 다시 시도해 주세요.'
        );
      } finally {
        if (isMountedRef.current && exportSessionIdRef.current === reqId) {
          setIsExporting(false);
        }
      }
    },
    [isExporting, resolveSender]
  );

  const renderMiniCollage = (entry: WeeklyColorArchiveEntry) => {
    const spec = entry.colorSpec;
    const softBg = spec?.softBg || colors.background;
    const borderHex = spec?.borderHex || colors.borderDark;
    const accentHex = spec?.accentTextHex || colors.text.secondary;
    const rowCounts = getAdaptiveCollageRowCounts(entry.collagePhotos.length);
    const isDense = rowCounts.length >= 3 || rowCounts.some((c) => c >= 3);

    const renderCell = (slotIdx: number) => {
      const photo = entry.collagePhotos[slotIdx];
      if (photo) {
        return (
          <View
            key={`mini-${entry.weekKey}-${slotIdx}`}
            style={[
              styles.postcardMiniCell,
              isDense && styles.postcardMiniCellDense,
              { borderColor: borderHex },
            ]}
          >
            <Image
              source={{ uri: photo.uri }}
              style={styles.postcardMiniImage}
              resizeMode="cover"
            />
          </View>
        );
      }
      return (
        <View
          key={`mini-empty-${entry.weekKey}-${slotIdx}`}
          style={[
            styles.postcardMiniCell,
            isDense && styles.postcardMiniCellDense,
            styles.collageEmptyCell,
            { backgroundColor: softBg, borderColor: borderHex },
          ]}
        >
          <Camera size={isDense ? 10 : 13} color={accentHex} />
        </View>
      );
    };

    let cursor = 0;
    return (
      <View
        style={[
          styles.postcardMiniCollage,
          isDense && styles.postcardMiniCollageDense,
        ]}
      >
        {rowCounts.map((cols, rowIdx) => {
          const startIdx = cursor;
          cursor += cols;
          return (
            <View
              key={`mini-row-${entry.weekKey}-${rowIdx}`}
              style={[
                styles.postcardMiniCollageRow,
                isDense && styles.postcardMiniCollageRowDense,
              ]}
            >
              {Array.from({ length: cols }, (_, colIdx) =>
                renderCell(startIdx + colIdx)
              )}
            </View>
          );
        })}
      </View>
    );
  };

  const renderDetailView = (entry: WeeklyColorArchiveEntry) => {
    const spec = entry.colorSpec;
    const colorName = spec?.name || entry.colorId || '컬러';
    const accentHex = spec?.accentTextHex || colors.primaryText;
    const swatchHex = spec?.hex || colors.primary;
    const softBg = spec?.softBg || colors.primaryLight;
    const borderHex = spec?.borderHex || colors.borderDark;
    const effectiveTotal = Math.max(entry.totalMembers, entry.participantCount, 1);

    const largeRowCounts = getAdaptiveCollageRowCounts(entry.collagePhotos.length);
    const isLargeDense =
      largeRowCounts.length >= 3 || largeRowCounts.some((c) => c >= 3);

    const renderLargeCell = (slotIdx: number, colsInRow: number) => {
      const photo = entry.collagePhotos[slotIdx];
      const isCompactPill = colsInRow >= 3;
      if (photo) {
        const sender = resolveSender(
          photo.senderKey,
          photo.senderKey,
          null,
          photo.senderName
        );
        return (
          <TouchableOpacity
            key={`large-${entry.weekKey}-${slotIdx}`}
            style={[
              styles.postcardLargeCell,
              isLargeDense && styles.postcardLargeCellDense,
              { borderColor: borderHex },
            ]}
            activeOpacity={0.88}
            onPress={() => handlePressDetailPhoto(photo)}
            accessibilityRole="button"
            accessibilityLabel={`${sender.name}의 컬러 사진 크게 보기`}
          >
            <Image
              source={{ uri: photo.uri }}
              style={styles.postcardMiniImage}
              resizeMode="cover"
            />
            <View
              style={[
                styles.postcardLargeCellAuthorPill,
                isCompactPill && styles.postcardLargeCellAuthorPillCompact,
              ]}
            >
              <Text
                style={[
                  styles.postcardLargeCellAuthorText,
                  isCompactPill && styles.postcardLargeCellAuthorTextCompact,
                ]}
                numberOfLines={1}
              >
                {sender.name}
              </Text>
            </View>
          </TouchableOpacity>
        );
      }

      return (
        <View
          key={`large-empty-${entry.weekKey}-${slotIdx}`}
          style={[
            styles.postcardLargeCell,
            isLargeDense && styles.postcardLargeCellDense,
            styles.collageEmptyCell,
            { backgroundColor: softBg, borderColor: borderHex },
          ]}
        >
          <Camera size={isCompactPill ? 16 : 22} color={accentHex} />
        </View>
      );
    };

    return (
      <ScrollView
        key={`detail-${entry.weekKey}`}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.archiveScrollContent}
      >
        <View style={[styles.postcardDetailCard, { borderColor: borderHex }]}>
          {/* 엽서 상단 스탬프 헤더 */}
          <View style={styles.postcardDetailStampRow}>
            <View style={styles.postcardDetailTitleGroup}>
              <View
                style={[
                  styles.colorSwatchLarge,
                  { backgroundColor: swatchHex },
                ]}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={[styles.postcardDetailTitleText, { color: accentHex }]}
                  numberOfLines={1}
                >
                  {colorName}의 기록
                </Text>
                <Text style={styles.postcardDetailWeekSub}>
                  {entry.weekLabel}
                </Text>
              </View>
            </View>
            <View style={styles.postcardDetailRightMeta}>
              <StatusBadge status={entry.status} />
              <Text style={styles.postcardParticipantPill}>
                {entry.participantCount}/{effectiveTotal}명 참여
              </Text>
            </View>
          </View>

          {/* 적응형 컬러 콜라주 (1~10장 빈 칸 없는 벤토 그리드) */}
          <View
            style={[
              styles.postcardLargeCollage,
              isLargeDense && styles.postcardLargeCollageDense,
            ]}
          >
            {(() => {
              let cursor = 0;
              return largeRowCounts.map((cols, rowIdx) => {
                const startIdx = cursor;
                cursor += cols;
                return (
                  <View
                    key={`large-row-${entry.weekKey}-${rowIdx}`}
                    style={[
                      styles.postcardLargeCollageRow,
                      isLargeDense && styles.postcardLargeCollageRowDense,
                    ]}
                  >
                    {Array.from({ length: cols }, (_, colIdx) =>
                      renderLargeCell(startIdx + colIdx, cols)
                    )}
                  </View>
                );
              });
            })()}
          </View>

          {/* 점선 엽서 구분선 */}
          <View style={styles.postcardDashedDivider} />

          {/* 가족 각자의 한 줄 메모 */}
          <View style={styles.postcardMemoSectionHeader}>
            <Sparkles size={15} color={accentHex} />
            <Text style={styles.postcardMemoSectionTitle}>
              가족의 한 줄 메모 ({entry.memos.length})
            </Text>
          </View>

          <View style={styles.postcardMemoList}>
            {entry.memos.map((memo) => {
              const sender = resolveSender(
                memo.profileId,
                memo.sender,
                memo.senderObj,
                memo.senderName
              );
              const dateText = formatPostcardDate(memo.createdAt, memo.timestamp);
              return (
                <View key={`memo-${memo.postId}`} style={styles.postcardMemoItem}>
                  <UserAvatar avatar={sender.avatar} size={34} />
                  <View style={styles.postcardMemoBodyCol}>
                    <View style={styles.postcardMemoMetaRow}>
                      <Text style={styles.postcardMemoAuthor} numberOfLines={1}>
                        {sender.name}
                      </Text>
                      <Text style={styles.postcardMemoDate}>{dateText}</Text>
                    </View>
                    {memo.text ? (
                      <Text style={styles.postcardMemoText}>{memo.text}</Text>
                    ) : (
                      <Text style={styles.postcardMemoFallbackText}>
                        사진으로 이번 주 {colorName} 컬러를 남겼어요.
                      </Text>
                    )}
                  </View>
                </View>
              );
            })}
          </View>

          {/* 감성 엽서 하단 스탬프 */}
          <View style={styles.postcardFooterStamp}>
            <Text style={styles.postcardFooterText}>
              FamLink Color Postcard
            </Text>
            <Text style={styles.postcardFooterText}>{entry.weekKey}</Text>
          </View>
        </View>

        {/* 하단 컬러 엽서 저장 / 공유하기 CTA */}
        <View style={styles.postcardExportActionWrap}>
          <TouchableOpacity
            style={[
              styles.postcardExportBtn,
              isExporting && styles.postcardExportBtnDisabled,
            ]}
            activeOpacity={0.85}
            disabled={isExporting}
            onPress={() => handleExportPostcard(entry)}
            accessibilityRole="button"
            accessibilityLabel={
              isExporting
                ? '컬러 엽서 생성 중'
                : `${entry.weekLabel} ${colorName} 엽서 저장 및 공유하기`
            }
            accessibilityState={{ disabled: isExporting, busy: isExporting }}
          >
            {isExporting ? (
              <ActivityIndicator size="small" color={colors.text.inverse} />
            ) : (
              <Share2 size={17} color={colors.text.inverse} />
            )}
            <Text style={styles.postcardExportBtnText}>
              {isExporting ? '컬러 엽서 만드는 중...' : '엽서 저장 / 공유하기'}
            </Text>
          </TouchableOpacity>
          <Text style={styles.postcardExportHintText}>
            {Platform.OS === 'web'
              ? '4:5 감성 PNG 이미지로 저장하거나 바로 공유할 수 있어요'
              : '주차·색상명과 가족 한 줄 메모를 깔끔하게 공유할 수 있어요'}
          </Text>
        </View>
      </ScrollView>
    );
  };

  const renderListView = () => (
    <ScrollView
      key="archive-list"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.archiveScrollContent}
    >
      {/* 상단: 우리 가족 12색 컬러 도감 (N/12) 4×3 스와치 그리드 */}
      <View style={styles.dexCard}>
        <View style={styles.dexHeaderRow}>
          <Text style={styles.dexTitle}>
            {archive.completedRounds > 0
              ? `시즌 ${archive.currentRound} 컬러 도감 (${archive.currentRoundCollectedCount}/${archive.totalPaletteCount})`
              : `우리 가족 12색 컬러 도감 (${archive.collectedCount}/${archive.totalPaletteCount})`}
          </Text>
          {archive.completedRounds > 0 ? (
            <View style={styles.dexRoundBadge}>
              <Text style={styles.dexRoundBadgeText}>
                {archive.completedRounds}회 완주 🏆
              </Text>
            </View>
          ) : (
            <View style={styles.dexCountPill}>
              <Text style={styles.dexCountPillText}>
                {Math.round(
                  (archive.collectedCount / Math.max(1, archive.totalPaletteCount)) * 100
                )}
                %
              </Text>
            </View>
          )}
        </View>
        <Text style={styles.dexSubtitle}>
          {selectedFilterColorSpec
            ? `'${selectedFilterColorSpec.name}' 엽서만 모아보고 있어요. 같은 색을 다시 누르면 전체 보기로 돌아가요.`
            : archive.completedRounds > 0
              ? `12색 도감을 ${archive.completedRounds}회 완주했어요! 수집한 색을 누르면 해당 색상 엽서만 모아볼 수 있어요.`
              : '매주 가족과 함께 색을 모으면 도감이 채워져요. 수집한 색을 눌러 엽서를 모아보세요.'}
        </Text>

        <View style={styles.dexGridRows}>
          {SWATCH_ROWS.map((row, rowIdx) => (
            <View key={`swatch-row-${rowIdx}`} style={styles.dexGridRow}>
              {row.map((spec) => {
                const isCollected = collectedSet.has(spec.id);
                const collectedTimes = archive.collectedCountByColorId?.[spec.id] || 0;
                const isSelectedFilter = selectedColorFilterId === spec.id;
                if (isCollected) {
                  return (
                    <TouchableOpacity
                      key={spec.id}
                      style={[
                        styles.dexSwatchCell,
                        {
                          backgroundColor: spec.softBg,
                          borderColor: isSelectedFilter ? spec.accentTextHex : spec.borderHex,
                          borderWidth: isSelectedFilter ? 2.5 : 1.5,
                        },
                      ]}
                      activeOpacity={0.82}
                      onPress={() => handlePressSwatch(spec)}
                      accessibilityRole="button"
                      accessibilityLabel={`${spec.name} ${collectedTimes}회 수집, 엽서 필터`}
                    >
                      <View style={styles.dexSwatchCircleWrap}>
                        <View
                          style={[
                            styles.dexSwatchCircle,
                            { backgroundColor: spec.hex },
                          ]}
                        />
                        {collectedTimes >= 2 ? (
                          <View
                            style={[
                              styles.dexSwatchMultiBadge,
                              { backgroundColor: spec.accentTextHex },
                            ]}
                          >
                            <Text style={styles.dexSwatchMultiBadgeText}>
                              ×{collectedTimes}
                            </Text>
                          </View>
                        ) : (
                          <View
                            style={[
                              styles.dexSwatchCheckBadge,
                              { borderColor: spec.borderHex },
                            ]}
                          >
                            <Check size={10} color={spec.accentTextHex} strokeWidth={3} />
                          </View>
                        )}
                      </View>
                      <Text
                        style={[
                          styles.dexSwatchName,
                          { color: spec.accentTextHex },
                        ]}
                        numberOfLines={1}
                      >
                        {spec.name}
                      </Text>
                    </TouchableOpacity>
                  );
                }

                return (
                  <View
                    key={spec.id}
                    style={[styles.dexSwatchCell, styles.dexSwatchCellEmpty]}
                    accessible
                    accessibilityLabel={`${spec.name} 미수집`}
                  >
                    <View style={styles.dexSwatchEmptyCircle}>
                      <View
                        style={[
                          styles.dexSwatchEmptyDot,
                          { backgroundColor: spec.hex },
                        ]}
                      />
                    </View>
                    <Text style={styles.dexSwatchNameEmpty} numberOfLines={1}>
                      {spec.name}
                    </Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </View>

      {/* 하단: 주차별 컬러 엽서 2열 카드 그리드 (분기별 구분 + 색상 필터 지원) */}
      <View style={styles.postcardSectionHeader}>
        <Text style={styles.postcardSectionTitle}>
          {selectedFilterColorSpec
            ? `${selectedFilterColorSpec.name} 컬러 엽서`
            : '주차별 컬러 엽서'}
        </Text>
        <View style={styles.postcardSectionRightRow}>
          {selectedFilterColorSpec && (
            <TouchableOpacity
              style={styles.postcardFilterResetBtn}
              onPress={() => setSelectedColorFilterId(null)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="색상 필터 해제하고 전체 엽서 보기"
            >
              <Text style={styles.postcardFilterResetText}>전체 보기</Text>
            </TouchableOpacity>
          )}
          <Text style={styles.postcardSectionCount}>
            총 {filteredEntries.length}장
          </Text>
        </View>
      </View>

      {filteredEntries.length === 0 ? (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIconCircle}>
            <BookOpen size={24} color={colors.primaryText} />
          </View>
          <Text style={styles.emptyTitle}>아직 모인 컬러 엽서가 없어요</Text>
          <Text style={styles.emptySub}>
            이번 주 컬러 챌린지에 가족 사진을 올리면 주차별 컬러 엽서가 자동으로 보관돼요.
          </Text>
          {onPressStartChallenge && (
            <TouchableOpacity
              style={styles.emptyActionBtn}
              onPress={onPressStartChallenge}
              activeOpacity={0.85}
              accessibilityRole="button"
            >
              <Camera size={16} color={colors.text.inverse} />
              <Text style={styles.emptyActionText}>이번 주 챌린지 참여하기</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <View style={styles.postcardGridRows}>
          {quarterSections.map((section) => (
            <View key={section.quarterLabel} style={styles.quarterGroupBlock}>
              {quarterSections.length > 1 && (
                <View style={styles.quarterHeaderRow}>
                  <Text style={styles.quarterHeaderText}>{section.quarterLabel}</Text>
                  <View style={styles.quarterHeaderLine} />
                </View>
              )}
              {section.rows.map((row, rowIdx) => (
                <View key={`${section.quarterLabel}-row-${rowIdx}`} style={styles.postcardGridRow}>
              {row.map((entry) => {
                const spec = entry.colorSpec;
                const colorName = spec?.name || entry.colorId || '컬러';
                const accentHex = spec?.accentTextHex || colors.primaryText;
                const swatchHex = spec?.hex || colors.primary;
                const borderHex = spec?.borderHex || colors.border;

                return (
                  <TouchableOpacity
                    key={entry.weekKey}
                    style={[styles.postcardCard, { borderColor: borderHex }]}
                    activeOpacity={0.85}
                    onPress={() => setSelectedWeekKey(entry.weekKey)}
                    accessibilityRole="button"
                    accessibilityLabel={`${entry.weekLabel} ${colorName} 엽서 상세 보기`}
                  >
                    {renderMiniCollage(entry)}

                    <View style={styles.postcardMetaTopRow}>
                      <View style={styles.postcardColorRow}>
                        <View
                          style={[
                            styles.postColorDot,
                            { backgroundColor: swatchHex },
                          ]}
                        />
                        <Text
                          style={[
                            styles.postcardColorName,
                            { color: accentHex },
                          ]}
                          numberOfLines={1}
                        >
                          {colorName}
                        </Text>
                      </View>
                    </View>

                    <Text style={styles.postcardWeekLabel} numberOfLines={1}>
                      {entry.weekLabel}
                    </Text>

                    <StatusBadge status={entry.status} />
                  </TouchableOpacity>
                );
              })}
              {row.length === 1 && <View style={styles.postcardGridSpacer} />}
                </View>
              ))}
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleRequestClose}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.archiveSheet}>
          {/* 모달 헤더 (목록 vs 엽서 상세 보기) */}
          <View style={styles.archiveHeader}>
            <View style={styles.archiveHeaderLeft}>
              {selectedEntry ? (
                <TouchableOpacity
                  style={styles.archiveBackBtn}
                  onPress={() => setSelectedWeekKey(null)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="컬러 도감 목록으로 돌아가기"
                >
                  <ArrowLeft size={16} color={colors.text.primary} />
                  <Text style={styles.archiveBackBtnText}>목록</Text>
                </TouchableOpacity>
              ) : (
                <Palette size={20} color={colors.primaryText} />
              )}
              <Text style={styles.archiveTitle} numberOfLines={1}>
                {selectedEntry ? '컬러 엽서 상세' : '컬러 도감 & 엽서'}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.composerCloseBtn}
              onPress={onClose}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="컬러 도감 닫기"
            >
              <X size={18} color={colors.text.primary} />
            </TouchableOpacity>
          </View>

          {selectedEntry ? renderDetailView(selectedEntry) : renderListView()}
        </View>

        {/* 모달 내 사진 확대 프리뷰 (iOS 중첩 Modal 충돌 방지, 배경 탭으로 닫기 지원) */}
        {previewPhoto && (
          <Pressable
            style={styles.archivePhotoOverlay}
            onPress={() => setPreviewPhoto(null)}
            accessibilityRole="button"
            accessibilityLabel="사진 확대 배경 닫기"
          >
            <Pressable
              style={styles.archivePhotoOverlayCard}
              onPress={(e) => e.stopPropagation()}
            >
              <Image
                source={{ uri: previewPhoto.uri }}
                style={styles.archivePhotoOverlayImg}
                resizeMode="contain"
              />
              <View style={styles.archivePhotoOverlayMeta}>
                <Text
                  style={styles.archivePhotoOverlayAuthor}
                  numberOfLines={1}
                >
                  {previewPhoto.authorName} · {previewPhoto.dateLabel}
                </Text>
                <TouchableOpacity
                  style={styles.archivePhotoOverlayCloseBtn}
                  onPress={() => setPreviewPhoto(null)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="사진 확대 닫기"
                >
                  <X size={15} color={colors.text.inverse} />
                  <Text style={styles.archivePhotoOverlayCloseText}>닫기</Text>
                </TouchableOpacity>
              </View>
            </Pressable>
          </Pressable>
        )}
      </View>
    </Modal>
  );
}
