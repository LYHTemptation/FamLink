import React from 'react';
import { View, Image, Text, StyleSheet, type StyleProp, type ImageStyle, type ViewStyle } from 'react-native';
import { Palette } from 'lucide-react-native';
import {
  getAdaptiveCollageRowCounts,
  type WeeklyColorArchiveEntry,
} from '../feed/colorChallengeConstants';
import { parseColorCollageWeekKey } from './photobookPhotoHelpers';

export interface PhotobookPhotoContentProps {
  uri: string;
  style?: StyleProp<ImageStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  colorCollagesByWeekKey?: Record<string, WeeklyColorArchiveEntry>;
  compact?: boolean;
  showColorTag?: boolean;
}

/**
 * 포토북 슬롯 이미지 공용 렌더러
 * - 일반 사진 URI: 기존 <Image resizeMode="cover" /> 그대로 렌더링
 * - 가상 컬러 콜라주 URI('color-collage://YYYY-Www'): 해당 주차의 1~10장 적응형 벤토 그리드를 렌더링
 */
export default function PhotobookPhotoContent({
  uri,
  style,
  containerStyle,
  colorCollagesByWeekKey,
  compact = false,
  showColorTag = false,
}: PhotobookPhotoContentProps): React.ReactElement {
  const weekKey = parseColorCollageWeekKey(uri);
  if (!weekKey) {
    return <Image source={{ uri }} style={style} resizeMode="cover" />;
  }

  const entry = colorCollagesByWeekKey?.[weekKey];
  const photos = entry?.collagePhotos || [];
  const spec = entry?.colorSpec;
  const softBg = spec?.softBg || '#FAF8F3';
  const borderHex = spec?.borderHex || '#E7E0D5';
  const swatchHex = spec?.hex || '#FF6B47';
  const accentHex = spec?.accentTextHex || '#57534E';

  if (photos.length === 0) {
    return (
      <View style={[styles.fallbackBox, { backgroundColor: softBg }, containerStyle]}>
        <Palette size={compact ? 14 : 22} color={accentHex} />
        {!compact && (
          <Text style={[styles.fallbackText, { color: accentHex }]} numberOfLines={1}>
            {spec?.name ? `${spec.name} 콜라주` : weekKey}
          </Text>
        )}
      </View>
    );
  }

  const rowCounts = getAdaptiveCollageRowCounts(photos.length);
  const isDense = rowCounts.length >= 3 || rowCounts.some((c) => c >= 3);
  const gap = compact ? (isDense ? 1.5 : 2) : isDense ? 3 : 4;
  const cellRadius = compact ? 2 : isDense ? 4 : 6;

  let cursor = 0;
  return (
    <View
      style={[
        styles.collageRoot,
        { backgroundColor: softBg, padding: gap, gap },
        containerStyle,
      ]}
    >
      {rowCounts.map((cols, rowIdx) => {
        const startIdx = cursor;
        cursor += cols;
        return (
          <View key={`pb-collage-row-${weekKey}-${rowIdx}`} style={[styles.collageRow, { gap }]}>
            {Array.from({ length: cols }, (_, colIdx) => {
              const photo = photos[startIdx + colIdx];
              if (!photo) return null;
              return (
                <View
                  key={`pb-collage-cell-${weekKey}-${photo.postId}-${startIdx + colIdx}`}
                  style={[
                    styles.collageCell,
                    { borderRadius: cellRadius, borderColor: borderHex },
                  ]}
                >
                  <Image
                    source={{ uri: photo.uri }}
                    style={styles.collageImg}
                    resizeMode="cover"
                  />
                </View>
              );
            })}
          </View>
        );
      })}

      {showColorTag && !compact && spec?.name && (
        <View style={styles.colorTagPill} pointerEvents="none">
          <View style={[styles.colorTagDot, { backgroundColor: swatchHex }]} />
          <Text style={styles.colorTagText} numberOfLines={1}>
            {spec.name} · {photos.length}장
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  collageRoot: {
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  collageRow: {
    flex: 1,
    flexDirection: 'row',
  },
  collageCell: {
    flex: 1,
    overflow: 'hidden',
    borderWidth: 0.75,
    backgroundColor: '#FFFFFF',
  },
  collageImg: {
    width: '100%',
    height: '100%',
  },
  fallbackBox: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: 6,
  },
  fallbackText: {
    fontSize: 11,
    fontWeight: '700',
  },
  colorTagPill: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(28, 25, 23, 0.74)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  colorTagDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  colorTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
