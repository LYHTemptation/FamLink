import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, Image } from 'react-native';
import { Palette, Camera, Trophy, ChevronDown, ChevronUp, CheckCircle2 } from 'lucide-react-native';
import { colors } from '../../theme';
import { scaleHomeFont, type StoredHomeMode } from '../../utils/homeMode';
import {
  WeeklyColorChallengeInfo,
  WeeklyChallengeStats,
  WeeklyCollagePhotoItem,
  COLOR_CHALLENGE_ALL_PARTICIPATED_POINTS,
  getAdaptiveCollageRowCounts,
} from './colorChallengeConstants';
import styles from './FeedStyles';

export interface ColorChallengeBannerProps {
  challenge: WeeklyColorChallengeInfo;
  stats: WeeklyChallengeStats;
  homeMode?: StoredHomeMode;
  defaultCollapsed?: boolean;
  onPressJoinChallenge: () => void;
  onPressCollagePhoto?: (photo: WeeklyCollagePhotoItem) => void;
}

export default function ColorChallengeBanner({
  challenge,
  stats,
  homeMode = 'default',
  defaultCollapsed = false,
  onPressJoinChallenge,
  onPressCollagePhoto,
}: ColorChallengeBannerProps): React.ReactElement {
  const [manualCollapsed, setManualCollapsed] = useState<boolean | null>(null);

  useEffect(() => {
    setManualCollapsed(null);
  }, [challenge.weekKey]);

  const isCollapsed = manualCollapsed !== null ? manualCollapsed : defaultCollapsed;
  const fs = (size: number) => scaleHomeFont(size, homeMode);
  const { color, weekLabel } = challenge;
  const totalMembers = Math.max(1, stats.totalMembers || 1);
  const progressRatio = Math.min(
    100,
    Math.round((stats.participantCount / totalMembers) * 100)
  );

  if (isCollapsed) {
    return (
      <TouchableOpacity
        style={[
          styles.bannerCompactCard,
          { borderColor: color.borderHex, backgroundColor: color.softBg },
        ]}
        onPress={() => setManualCollapsed(false)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="이번 주 컬러 챌린지 배너 펼치기"
      >
        <View style={styles.bannerCompactLeft}>
          <View
            style={[
              styles.colorSwatchLarge,
              { backgroundColor: color.hex },
            ]}
          />
          <View style={styles.bannerCompactTextCol}>
            <View style={styles.bannerCompactTitleRow}>
              <Text
                style={[
                  styles.bannerCompactTitle,
                  { color: color.accentTextHex, fontSize: fs(14) },
                ]}
                numberOfLines={1}
              >
                {color.name}
              </Text>
              <CheckCircle2 size={14} color={stats.isAllParticipated ? colors.success : color.accentTextHex} />
            </View>
            <Text
              style={[styles.bannerCompactMeta, { fontSize: fs(12) }]}
              numberOfLines={1}
            >
              {stats.isAllParticipated
                ? `전원 참여 완료! +${COLOR_CHALLENGE_ALL_PARTICIPATED_POINTS}P 달성`
                : `참여 완료 · 가족 ${stats.participantCount}/${totalMembers}명 참여 중`}
            </Text>
          </View>
        </View>
        <View style={styles.bannerToggleBtn}>
          <Text style={[styles.bannerToggleBtnText, { fontSize: fs(11.5) }]}>펼치기</Text>
          <ChevronDown size={14} color={colors.text.secondary} />
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <View
      style={[
        styles.bannerCard,
        { borderColor: color.borderHex },
      ]}
    >
      <View style={styles.bannerTopRow}>
        <View style={styles.bannerLabelRow}>
          <Palette size={16} color={color.accentTextHex} />
          <Text
            style={[
              styles.bannerEyebrow,
              { color: color.accentTextHex, fontSize: fs(12) },
            ]}
          >
            이번 주 컬러 챌린지
          </Text>
        </View>
        <View style={styles.bannerTopRightRow}>
          <View style={styles.bannerWeekPill}>
            <Text style={[styles.bannerWeekText, { fontSize: fs(11) }]}>{weekLabel}</Text>
          </View>
          <TouchableOpacity
            style={styles.bannerToggleBtn}
            onPress={() => setManualCollapsed(true)}
            activeOpacity={0.78}
            accessibilityRole="button"
            accessibilityLabel="이번 주 컬러 챌린지 배너 접기"
          >
            <Text style={[styles.bannerToggleBtnText, { fontSize: fs(11) }]}>접기</Text>
            <ChevronUp size={13} color={colors.text.secondary} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.bannerMainRow}>
        <View style={styles.bannerInfoCol}>
          <View>
            <View style={styles.colorHeadlineRow}>
              <View
                style={[
                  styles.colorSwatchLarge,
                  { backgroundColor: color.hex },
                ]}
              />
              <Text
                style={[
                  styles.colorTitleText,
                  { color: color.accentTextHex, fontSize: fs(19) },
                ]}
                numberOfLines={1}
              >
                {color.name}
              </Text>
            </View>

            <View
              style={[
                styles.hintBox,
                {
                  backgroundColor: color.softBg,
                  borderColor: color.borderHex,
                },
              ]}
            >
              <Text
                style={[
                  styles.hintText,
                  { fontSize: fs(12.5), lineHeight: fs(18) },
                ]}
              >
                {color.hint}
              </Text>
            </View>
          </View>

          <View>
            <View style={styles.progressHeaderRow}>
              <Text style={[styles.progressLabel, { fontSize: fs(12) }]}>가족 참여 현황</Text>
              <Text style={[styles.progressCountText, { fontSize: fs(12) }]}>
                {stats.participantCount}/{totalMembers}명 참여
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${progressRatio}%`,
                    backgroundColor: stats.isAllParticipated
                      ? colors.success
                      : color.hex,
                  },
                ]}
              />
            </View>
          </View>
        </View>

        {/* 적응형 컬러 콜라주 미리보기 (최대 4칸 + 5~10장 시 +N 배지) */}
        <View style={styles.collageCol}>
          {(() => {
            const photoCount = stats.collagePhotos.length;
            const previewSlotCount = stats.isAllParticipated
              ? Math.min(4, Math.max(1, photoCount))
              : Math.min(4, Math.max(1, totalMembers, photoCount));
            const rowCounts = getAdaptiveCollageRowCounts(previewSlotCount);
            const overflowCount = Math.max(0, photoCount - 4);
            let cursor = 0;

            return (
              <View style={styles.collageGrid}>
                {rowCounts.map((cols, rowIdx) => {
                  const startIdx = cursor;
                  cursor += cols;
                  return (
                    <View
                      key={`banner-collage-row-${rowIdx}`}
                      style={styles.collageRow}
                    >
                      {Array.from({ length: cols }, (_, colIdx) => {
                        const slotIdx = startIdx + colIdx;
                        const photo = stats.collagePhotos[slotIdx];
                        const showOverflow =
                          overflowCount > 0 && slotIdx === 3;

                        if (photo) {
                          return (
                            <TouchableOpacity
                              key={`collage-${photo.postId}-${slotIdx}`}
                              style={[
                                styles.collageCell,
                                { borderColor: color.borderHex },
                              ]}
                              activeOpacity={0.85}
                              onPress={() => onPressCollagePhoto?.(photo)}
                              accessibilityRole="button"
                              accessibilityLabel={
                                showOverflow
                                  ? `이번 주 컬러 챌린지 사진 외 ${overflowCount}장 더 보기`
                                  : `이번 주 컬러 챌린지 사진 ${slotIdx + 1} 크게 보기`
                              }
                            >
                              <Image
                                source={{ uri: photo.uri }}
                                style={styles.collageImage}
                                resizeMode="cover"
                              />
                              {showOverflow && (
                                <View style={styles.collageOverflowOverlay}>
                                  <Text style={styles.collageOverflowText}>
                                    +{overflowCount}
                                  </Text>
                                </View>
                              )}
                            </TouchableOpacity>
                          );
                        }

                        return (
                          <TouchableOpacity
                            key={`collage-empty-${slotIdx}`}
                            style={[
                              styles.collageCell,
                              styles.collageEmptyCell,
                              {
                                backgroundColor: color.softBg,
                                borderColor: color.borderHex,
                              },
                            ]}
                            activeOpacity={0.75}
                            onPress={onPressJoinChallenge}
                            accessibilityRole="button"
                            accessibilityLabel="이번 주 컬러 사진 올리기"
                          >
                            <Camera size={16} color={color.accentTextHex} />
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  );
                })}
              </View>
            );
          })()}
          <Text style={[styles.collageCaption, { fontSize: fs(11) }]}>
            {stats.collagePhotos.length > 0
              ? `컬러 콜라주 (${stats.collagePhotos.length}장)`
              : `컬러 콜라주 (0/${Math.min(10, totalMembers)})`}
          </Text>
        </View>
      </View>

      {stats.isAllParticipated && (
        <View style={styles.celebrationStrip}>
          <Trophy size={16} color="#065F46" />
          <Text style={[styles.celebrationStripText, { fontSize: fs(12.5) }]}>
            가족 전원 참여 완료! 보너스 +{COLOR_CHALLENGE_ALL_PARTICIPATED_POINTS}P 함께 달성했어요
          </Text>
        </View>
      )}
    </View>
  );
}
