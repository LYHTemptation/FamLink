import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Image,
  TextStyle,
} from 'react-native';
import { Camera, Edit3 } from 'lucide-react-native';
import { StudioTheme } from './photobookConstants';
import PhotobookPhotoContent from './PhotobookPhotoContent';
import type { WeeklyColorArchiveEntry } from '../feed/colorChallengeConstants';

export interface StorybookCoverViewProps {
  volumeNumber: string;
  bookTitle: string;
  coverSignature?: string;
  effectiveCoverPhoto: string | null;
  colorCollagesByWeekKey?: Record<string, WeeklyColorArchiveEntry>;
  theme: StudioTheme;
  fontStyle: TextStyle;
  fontScale: number;
  isViewer?: boolean;
  isFull?: boolean;
  isCompact?: boolean;
  onPressTitle: () => void;
  onPressPhoto: () => void;
}

/**
 * 레트로 그림책 스타일 겉표지
 * - 좌측 책등 모서리 검정 화살표 권차 배지 (1, 2, 3... 순차 증가)
 * - 상단 42%: 넉넉한 여백 + 사용자 편집 가능 명조 타이틀
 * - 하단 58%: 가족 대표 사진 + 우측 하단 작은 출판사 각인('팜링크')
 */
export function StorybookCoverView({
  volumeNumber,
  bookTitle,
  coverSignature,
  effectiveCoverPhoto,
  colorCollagesByWeekKey,
  theme,
  fontStyle,
  fontScale,
  isViewer = false,
  isFull = false,
  isCompact = false,
  onPressTitle,
  onPressPhoto,
}: StorybookCoverViewProps) {
  const titleFontSize = Math.round(
    (isViewer ? (isCompact ? 18 : 22) : isFull ? (isCompact ? 15 : 18) : 13.5) * fontScale
  );
  const titleLineHeight = Math.round(titleFontSize * 1.38);
  const signatureFontSize = Math.round(
    (isViewer ? (isCompact ? 9.5 : 11) : isFull ? (isCompact ? 8 : 9.5) : 7.5) * fontScale
  );
  const badgeHeight = isViewer ? (isCompact ? 28 : 34) : isCompact ? 22 : 26;
  const badgeWidth = isViewer ? (isCompact ? 40 : 48) : isCompact ? 32 : 38;
  const arrowSize = Math.floor(badgeHeight / 2);

  return (
    <View style={[styles.coverRoot, { backgroundColor: theme.bg || '#F6F1E4' }]}>
      {/* 상단 42%: 여백 + 좌측 권차 배지 + 제목 + 하단 가족 저자 각인 */}
      <View
        style={[
          styles.coverTopArea,
          { justifyContent: 'space-between', paddingBottom: isCompact ? 6 : 10 },
          isCompact && { paddingTop: 12, paddingRight: 10 },
        ]}
      >
        <View style={styles.coverHeaderRow}>
          {/* 좌측 책등 테마 포인트 오각형(화살표) 권차 배지: 1, 2, 3... */}
          <View style={styles.badgeWrap}>
            <View
              style={[
                styles.badgeRect,
                {
                  width: badgeWidth,
                  height: badgeHeight,
                  backgroundColor: theme.accent || '#1C1917',
                },
              ]}
            >
              <Text
                style={[
                  styles.badgeNumberText,
                  { fontSize: Math.round(badgeHeight * 0.56) },
                ]}
              >
                {volumeNumber}
              </Text>
            </View>
            <View
              style={{
                width: 0,
                height: 0,
                borderTopWidth: arrowSize,
                borderBottomWidth: arrowSize,
                borderLeftWidth: Math.round(arrowSize * 0.65),
                borderTopColor: 'transparent',
                borderBottomColor: 'transparent',
                borderLeftColor: theme.accent || '#1C1917',
              }}
            />
          </View>

          {/* 사용자 직접 편집 가능 제목 영역 */}
          <TouchableOpacity
            style={styles.coverTitleTapArea}
            onPress={onPressTitle}
            activeOpacity={0.75}
            disabled={isViewer}
          >
            <Text
              style={[
                styles.coverTitleText,
                fontStyle,
                {
                  color: theme.text || '#24221F',
                  fontSize: titleFontSize,
                  lineHeight: titleLineHeight,
                },
              ]}
              numberOfLines={3}
            >
              {bookTitle}
            </Text>
          </TouchableOpacity>
        </View>

        {/* 단행본 가족 저자 각인 (상단 여백 하단 우측 정렬) */}
        <TouchableOpacity
          onPress={onPressTitle}
          activeOpacity={0.75}
          disabled={isViewer}
          style={{ alignSelf: 'flex-end', paddingRight: 4 }}
        >
          <Text
            style={[
              fontStyle,
              {
                color: theme.accent || '#8C7E6D',
                fontSize: signatureFontSize,
                letterSpacing: 0.4,
                opacity: 0.85,
              },
            ]}
            numberOfLines={1}
          >
            {coverSignature?.trim() || '우리 가족의 따뜻한 이야기'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* 하단 58%: 얇은 경계선 + 가족 사진 + 우측 하단 출판사 각인 */}
      <TouchableOpacity
        style={[
          styles.coverBottomPhotoArea,
          { borderTopWidth: 1, borderTopColor: 'rgba(28, 25, 23, 0.08)' },
        ]}
        onPress={onPressPhoto}
        activeOpacity={0.88}
        disabled={isViewer}
      >
        {effectiveCoverPhoto ? (
          <PhotobookPhotoContent
            uri={effectiveCoverPhoto}
            style={styles.coverBottomPhotoImg}
            colorCollagesByWeekKey={colorCollagesByWeekKey}
            compact={isCompact}
          />
        ) : (
          <View style={[styles.coverBottomPhotoEmpty, { borderTopColor: theme.border || '#E2D9C5' }]}>
            <Camera size={isCompact ? 20 : 26} color="#8C7E6D" />
            <Text style={[styles.coverEmptyText, isCompact && { fontSize: 9 }]}>
              표지 가족 사진 선택
            </Text>
          </View>
        )}

        {/* 우측 하단 작은 출판사 각인 ('팜링크') */}
        <View style={styles.publisherImprintPill}>
          <Text
            style={[
              styles.publisherImprintText,
              fontStyle,
              { fontSize: isViewer ? 10 : isCompact ? 7.5 : 8.5 },
            ]}
          >
            팜링크
          </Text>
        </View>
      </TouchableOpacity>
    </View>
  );
}

export interface StorybookSpeakerLine {
  speaker: string;
  text: string;
}

export interface StorybookTextPageProps {
  chapterNumber: string;
  pageNum: number;
  topicQuestion?: string;
  speakerLines?: StorybookSpeakerLine[];
  customStoryLines?: string;
  pageKeywords?: string[];
  theme: StudioTheme;
  fontStyle: TextStyle;
  fontScale: number;
  isViewer?: boolean;
  isFull?: boolean;
  isCompact?: boolean;
  onPressChangeTopic?: () => void;
  onPressEditText?: () => void;
}

/** 한국어 이름 받침 유무에 따른 자연스러운 주격 조사('이'/'가') 선택 */
function withSubjectParticle(name: string): string {
  const clean = (name || '가족').trim();
  if (!clean) return '가족이';
  const lastCharCode = clean.charCodeAt(clean.length - 1);
  if (lastCharCode >= 0xac00 && lastCharCode <= 0xd7a3) {
    const hasBatchim = (lastCharCode - 0xac00) % 28 !== 0;
    return `${clean}${hasBatchim ? '이' : '가'}`;
  }
  return `${clean}가`;
}

/**
 * 레트로 그림책 내지 왼쪽 페이지 (《미술관에 갑니다》 배움책 오마주)
 * - 앱 UI 카드/말풍선/아바타 배지 전면 제거, 순수 단행본 여백 & 좌측 정렬 명조 조판
 * - 실제 스몰톡 질문 + 가족별 "엄마가 말합니다. \"...\"" 대화체 자동 조판
 * - 하단 얇은 수평선 아래 원작 시그니처 '이 장의 낱말' 3개 표기
 */
export function StorybookTextPage({
  chapterNumber,
  pageNum,
  topicQuestion,
  speakerLines = [],
  customStoryLines,
  pageKeywords = [],
  theme,
  fontStyle,
  fontScale,
  isViewer = false,
  isFull = false,
  isCompact = false,
  onPressChangeTopic,
  onPressEditText,
}: StorybookTextPageProps) {
  const bodySize = Math.round(
    (isViewer ? (isCompact ? 11.5 : 13.5) : isFull ? (isCompact ? 10.5 : 12) : 9.5) * fontScale
  );
  const bodyLineHeight = Math.round(bodySize * 1.62);
  const questionSize = Math.round(
    (isViewer ? (isCompact ? 11 : 12.5) : isFull ? (isCompact ? 10 : 11.5) : 9) * fontScale
  );
  const keywordSize = Math.round((isViewer ? 10 : isFull ? 9 : 8) * fontScale);
  const visibleSpeakers = speakerLines.slice(0, isCompact ? 2 : 3);
  const hasCustomText = Boolean(customStoryLines && customStoryLines.trim().length > 0);

  return (
    <View
      style={[
        styles.textPageRoot,
        { backgroundColor: theme.bg || '#F6F1E4' },
        isCompact && { paddingHorizontal: 12, paddingVertical: 10 },
      ]}
    >
      {/* 상단: 절제된 장 번호 */}
      <View style={styles.textPageTopHeader}>
        <Text style={[styles.chapterNumBadge, fontStyle, { color: '#8C7E6D' }]}>
          {chapterNumber}
        </Text>
      </View>

      {/* 중앙 본문: 여백 중심의 배움책 타이포그래피 */}
      <View style={styles.storyCenterBox}>
        {topicQuestion && !hasCustomText ? (
          <TouchableOpacity
            onPress={onPressChangeTopic}
            activeOpacity={0.75}
            disabled={isViewer || !onPressChangeTopic}
            style={{ marginBottom: isCompact ? 8 : 12 }}
          >
            <Text
              style={[
                styles.storybookQuestionLead,
                fontStyle,
                {
                  color: '#57534E',
                  fontSize: questionSize,
                  lineHeight: Math.round(questionSize * 1.5),
                },
              ]}
              numberOfLines={2}
            >
              {topicQuestion}
            </Text>
          </TouchableOpacity>
        ) : null}

        {hasCustomText ? (
          <TouchableOpacity
            onPress={onPressEditText}
            activeOpacity={0.75}
            disabled={isViewer || !onPressEditText}
          >
            <Text
              style={[
                styles.storyBodyText,
                fontStyle,
                {
                  color: theme.text || '#24221F',
                  fontSize: bodySize,
                  lineHeight: bodyLineHeight,
                },
              ]}
            >
              {customStoryLines}
            </Text>
          </TouchableOpacity>
        ) : visibleSpeakers.length > 0 ? (
          <TouchableOpacity
            onPress={onPressEditText}
            activeOpacity={0.78}
            disabled={isViewer || !onPressEditText}
            style={{ gap: isCompact ? 6 : 10 }}
          >
            {visibleSpeakers.map((entry, idx) => (
              <View key={`${entry.speaker}-${idx}`}>
                <Text
                  style={[
                    styles.storySpeakerNarrative,
                    fontStyle,
                    {
                      color: theme.text || '#24221F',
                      fontSize: bodySize,
                      lineHeight: bodyLineHeight,
                    },
                  ]}
                  numberOfLines={3}
                >
                  {`${withSubjectParticle(entry.speaker)} 말합니다.\n"${entry.text}"`}
                </Text>
              </View>
            ))}
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={onPressEditText}
            activeOpacity={0.75}
            disabled={isViewer || !onPressEditText}
          >
            <Text
              style={[
                styles.storyBodyText,
                fontStyle,
                {
                  color: '#8C7E6D',
                  fontSize: bodySize,
                  lineHeight: bodyLineHeight,
                },
              ]}
            >
              {isViewer
                ? '아직 기록된 가족 이야기가 없습니다.'
                : '아직 답변된 스몰톡이 없어요.\n터치해서 이야기를 직접 적거나\n스몰톡 질문을 교체해 보세요.'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* 하단: 원작 배움책 시그니처 '이 장의 낱말' 바 + 페이지 번호 */}
      <View style={styles.textPageBottomBlock}>
        {pageKeywords.length > 0 && (
          <View style={[styles.keyWordsStrip, { borderTopColor: theme.border || '#DED5C0' }]}>
            <Text style={[styles.keyWordsLabel, fontStyle]}>이 장의 낱말</Text>
            <Text
              style={[
                styles.keyWordsList,
                fontStyle,
                { color: theme.text || '#24221F', fontSize: keywordSize },
              ]}
              numberOfLines={1}
            >
              {pageKeywords.slice(0, 3).join('   ·   ')}
            </Text>
          </View>
        )}
        <Text style={[styles.pageNumFoot, fontStyle]}>{pageNum}</Text>
      </View>
      <BookGutterShadow side="left" />
    </View>
  );
}

/**
 * 진짜 양장 종이책 물성용 책등 접힘 그림자(Gutter Shadow)
 * - 왼쪽 페이지는 우측 모서리, 오른쪽 페이지는 좌측 모서리에 은은한 3단 음영 표시
 */
export function BookGutterShadow({ side }: { side: 'left' | 'right' }) {
  const isLeft = side === 'left';
  return (
    <View
      pointerEvents="none"
      style={[
        styles.gutterShadowRoot,
        isLeft ? { right: 0 } : { left: 0 },
      ]}
    >
      <View
        style={[
          styles.gutterLayerOuter,
          isLeft ? { right: 0 } : { left: 0 },
        ]}
      />
      <View
        style={[
          styles.gutterLayerMid,
          isLeft ? { right: 0 } : { left: 0 },
        ]}
      />
      <View
        style={[
          styles.gutterLayerCore,
          isLeft ? { right: 0 } : { left: 0 },
        ]}
      />
    </View>
  );
}

export interface StorybookProloguePageProps {
  volumeNumber: string;
  bookTitle: string;
  prologueEssay: string;
  pageNum: number;
  theme: StudioTheme;
  fontStyle: TextStyle;
  fontScale: number;
  isViewer?: boolean;
  isFull?: boolean;
  isCompact?: boolean;
  onPressEditTitle?: () => void;
  onPressEditPrologue?: () => void;
}

/**
 * 레트로 그림책 P.1 프롤로그 페이지 (여백 중심 단행본 표제지 & 여는 글)
 */
export function StorybookProloguePage({
  volumeNumber,
  bookTitle,
  prologueEssay,
  pageNum,
  theme,
  fontStyle,
  fontScale,
  isViewer = false,
  isFull = false,
  isCompact = false,
  onPressEditTitle,
  onPressEditPrologue,
}: StorybookProloguePageProps) {
  const titleSize = Math.round(
    (isViewer ? (isCompact ? 15 : 18) : isFull ? (isCompact ? 13.5 : 16) : 11.5) * fontScale
  );
  const bodySize = Math.round(
    (isViewer ? (isCompact ? 11.5 : 13) : isFull ? (isCompact ? 10.5 : 11.5) : 9) * fontScale
  );

  return (
    <View
      style={[
        styles.textPageRoot,
        { backgroundColor: theme.bg || '#F6F1E4' },
        isCompact && { paddingHorizontal: 12, paddingVertical: 10 },
      ]}
    >
      <View style={styles.textPageTopHeader}>
        <Text style={[styles.chapterNumBadge, fontStyle, { color: '#8C7E6D' }]}>
          제 {volumeNumber}권 · 여는 글
        </Text>
      </View>

      <View style={styles.storyCenterBox}>
        <TouchableOpacity
          onPress={onPressEditTitle}
          disabled={isViewer || !onPressEditTitle}
          activeOpacity={0.75}
          style={{ marginBottom: isCompact ? 10 : 16 }}
        >
          <Text
            style={[
              styles.storybookPrologueTitle,
              fontStyle,
              {
                color: theme.text || '#24221F',
                fontSize: titleSize,
                lineHeight: Math.round(titleSize * 1.4),
              },
            ]}
            numberOfLines={2}
          >
            {bookTitle}
          </Text>
          <View style={[styles.storybookShortRule, { backgroundColor: theme.border || '#D6CCB8' }]} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={onPressEditPrologue}
          disabled={isViewer || !onPressEditPrologue}
          activeOpacity={0.78}
        >
          <Text
            style={[
              styles.storyBodyText,
              fontStyle,
              {
                color: theme.text || '#24221F',
                fontSize: bodySize,
                lineHeight: Math.round(bodySize * 1.72),
              },
            ]}
          >
            {prologueEssay}
          </Text>
        </TouchableOpacity>
      </View>

      <Text style={[styles.pageNumFoot, fontStyle]}>{pageNum}</Text>
      <BookGutterShadow side="left" />
    </View>
  );
}

export interface StorybookEpiloguePageProps {
  volumeNumber: string;
  bookTitle: string;
  epilogueEssay: string;
  familyNames: string;
  pageNum: number;
  theme: StudioTheme;
  fontStyle: TextStyle;
  fontScale: number;
  isViewer?: boolean;
  isFull?: boolean;
  isCompact?: boolean;
  onPressEditEpilogue?: () => void;
}

/**
 * 레트로 그림책 P.16 에필로그 & 클래식 열화당풍 판권지
 */
export function StorybookEpiloguePage({
  volumeNumber,
  bookTitle,
  epilogueEssay,
  familyNames,
  pageNum,
  theme,
  fontStyle,
  fontScale,
  isViewer = false,
  isFull = false,
  isCompact = false,
  onPressEditEpilogue,
}: StorybookEpiloguePageProps) {
  const bodySize = Math.round(
    (isViewer ? (isCompact ? 11.5 : 13) : isFull ? (isCompact ? 10.5 : 11.5) : 9) * fontScale
  );
  const colophonSize = Math.round((isViewer ? 9.5 : isFull ? 8.5 : 7.5) * fontScale);

  return (
    <View
      style={[
        styles.textPageRoot,
        { backgroundColor: theme.bg || '#F6F1E4' },
        isCompact && { paddingHorizontal: 12, paddingVertical: 10 },
      ]}
    >
      <View style={styles.textPageTopHeader}>
        <Text style={[styles.chapterNumBadge, fontStyle, { color: '#8C7E6D' }]}>
          맺는 글
        </Text>
      </View>

      <View style={styles.storyCenterBox}>
        <TouchableOpacity
          onPress={onPressEditEpilogue}
          disabled={isViewer || !onPressEditEpilogue}
          activeOpacity={0.78}
        >
          <Text
            style={[
              styles.storyBodyText,
              fontStyle,
              {
                color: theme.text || '#24221F',
                fontSize: bodySize,
                lineHeight: Math.round(bodySize * 1.72),
              },
            ]}
          >
            {epilogueEssay}
          </Text>
        </TouchableOpacity>
      </View>

      {/* 클래식 단행본 판권지 */}
      <View style={styles.textPageBottomBlock}>
        <View style={[styles.colophonClassicBox, { borderTopColor: theme.border || '#DED5C0' }]}>
          <Text style={[styles.colophonClassicTitle, fontStyle, { color: theme.text || '#24221F', fontSize: colophonSize + 0.5 }]} numberOfLines={1}>
            제 {volumeNumber}권 · {bookTitle}
          </Text>
          <Text style={[styles.colophonClassicLine, fontStyle, { fontSize: colophonSize }]} numberOfLines={1}>
            지은이: {familyNames || '우리 가족'}
          </Text>
          <Text style={[styles.colophonClassicLine, fontStyle, { fontSize: colophonSize }]}>
            발행처: 팜링크 (FamLink) · 24P 양장본
          </Text>
        </View>
        <Text style={[styles.pageNumFoot, fontStyle]}>{pageNum}</Text>
      </View>
      <BookGutterShadow side="right" />
    </View>
  );
}

export interface StorybookWordIndexPageProps {
  volumeNumber: string;
  words: string[];
  pageNum: number;
  messageCount: number;
  smallTalkCount: number;
  photoCount: number;
  theme: StudioTheme;
  fontStyle: TextStyle;
  fontScale: number;
  isViewer?: boolean;
  isFull?: boolean;
}

/**
 * 레트로 그림책 15P 부록: '우리 가족 낱말 사전' (원작 뒷표지 낱말 목록 오마주)
 */
export function StorybookWordIndexPage({
  volumeNumber,
  words,
  pageNum,
  messageCount,
  smallTalkCount,
  photoCount,
  theme,
  fontStyle,
  fontScale,
  isViewer = false,
  isFull = false,
}: StorybookWordIndexPageProps) {
  const wordFontSize = Math.round((isViewer ? 12.5 : isFull ? 11 : 9) * fontScale);
  const titleSize = Math.round((isViewer ? 15 : isFull ? 13 : 10.5) * fontScale);

  return (
    <View style={[styles.wordPageRoot, { backgroundColor: theme.bg || '#F6F1E4' }]}>
      <View style={[styles.wordHeader, { borderBottomColor: theme.border || '#E2D9C5' }]}>
        <Text style={[styles.wordKicker, fontStyle]}>
          제 {volumeNumber}권 부록 · WORD INDEX
        </Text>
        <Text style={[styles.wordTitle, fontStyle, { color: theme.text || '#24221F', fontSize: titleSize }]}>
          이 책에 담긴 우리 가족 낱말
        </Text>
      </View>

      <View style={styles.wordGrid}>
        {words.map((word, idx) => (
          <View key={`${word}-${idx}`} style={styles.wordCell}>
            <Text style={[styles.wordIndexNum, fontStyle]}>
              {String(idx + 1).padStart(2, '0')}
            </Text>
            <Text
              style={[
                styles.wordItemText,
                fontStyle,
                { color: theme.text || '#24221F', fontSize: wordFontSize },
              ]}
              numberOfLines={1}
            >
              {word}
            </Text>
          </View>
        ))}
      </View>

      <View style={[styles.wordFooterStats, { borderTopColor: theme.border || '#E2D9C5' }]}>
        <Text style={[styles.wordFooterText, fontStyle]}>
          대화 {messageCount.toLocaleString()} · 문답 {smallTalkCount} · 사진 {photoCount}
        </Text>
      </View>

      <Text style={[styles.pageNumFoot, fontStyle]}>{pageNum}</Text>
      <BookGutterShadow side="left" />
    </View>
  );
}

const styles = StyleSheet.create({
  coverRoot: {
    flex: 1,
    width: '100%',
    height: '100%',
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  coverTopArea: {
    flex: 42,
    paddingTop: 18,
    paddingRight: 16,
    justifyContent: 'flex-start',
  },
  coverHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  badgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    marginRight: 12,
  },
  badgeRect: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeNumberText: {
    color: '#F6F1E4',
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  coverTitleTapArea: {
    flex: 1,
    paddingRight: 4,
  },
  coverTitleText: {
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  titleEditHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 5,
    opacity: 0.75,
  },
  titleEditHintText: {
    fontSize: 8.5,
    color: '#8C7E6D',
    fontWeight: '600',
  },
  coverBottomPhotoArea: {
    flex: 58,
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  coverBottomPhotoImg: {
    width: '100%',
    height: '100%',
  },
  coverBottomPhotoEmpty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#EDE5D2',
    borderTopWidth: 1,
  },
  coverEmptyText: {
    marginTop: 6,
    fontSize: 10.5,
    color: '#78716C',
    fontWeight: '600',
  },
  publisherImprintPill: {
    position: 'absolute',
    right: 10,
    bottom: 8,
    backgroundColor: 'rgba(246, 241, 228, 0.86)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
  },
  publisherImprintText: {
    color: '#24221F',
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  textPageRoot: {
    flex: 1,
    width: '100%',
    height: '100%',
    paddingHorizontal: 18,
    paddingVertical: 14,
    justifyContent: 'space-between',
  },
  textPageTopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subtleActionLink: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#DDD3BE',
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  subtleActionLinkText: {
    fontSize: 8.5,
    color: '#78716C',
    fontWeight: '600',
  },
  chapterNumBadge: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    opacity: 0.78,
  },
  storyCenterBox: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 6,
  },
  storybookQuestionLead: {
    fontWeight: '600',
    letterSpacing: -0.25,
    opacity: 0.88,
  },
  storySpeakerNarrative: {
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  storyBodyText: {
    fontWeight: '500',
    letterSpacing: -0.2,
  },
  inlineEditChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#DDD3BE',
    backgroundColor: 'rgba(255,255,255,0.55)',
  },
  inlineEditChipText: {
    fontSize: 9,
    color: '#78716C',
    fontWeight: '600',
  },
  textPageBottomBlock: {
    width: '100%',
  },
  keyWordsStrip: {
    borderTopWidth: 1,
    paddingTop: 6,
    marginBottom: 6,
    alignItems: 'flex-start',
  },
  keyWordsLabel: {
    fontSize: 7.5,
    color: '#8C7E6D',
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  keyWordsList: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  pageNumFoot: {
    fontSize: 9,
    color: '#8C7E6D',
    textAlign: 'center',
    letterSpacing: 1,
  },
  wordPageRoot: {
    flex: 1,
    width: '100%',
    height: '100%',
    paddingHorizontal: 14,
    paddingVertical: 14,
    justifyContent: 'space-between',
  },
  wordHeader: {
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  wordKicker: {
    fontSize: 8,
    color: '#8C7E6D',
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 2,
  },
  wordTitle: {
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  wordGrid: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingVertical: 8,
    alignContent: 'center',
  },
  wordCell: {
    width: '50%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingRight: 6,
  },
  wordIndexNum: {
    fontSize: 8,
    color: '#A89F91',
    marginRight: 6,
    fontWeight: '600',
  },
  wordItemText: {
    flex: 1,
    fontWeight: '600',
  },
  wordFooterStats: {
    paddingTop: 6,
    borderTopWidth: 1,
    alignItems: 'center',
    marginBottom: 4,
  },
  wordFooterText: {
    fontSize: 8.5,
    color: '#78716C',
    fontWeight: '600',
  },
  gutterShadowRoot: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 18,
    zIndex: 10,
  },
  gutterLayerOuter: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 16,
    backgroundColor: 'rgba(28, 25, 23, 0.025)',
  },
  gutterLayerMid: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 8,
    backgroundColor: 'rgba(28, 25, 23, 0.045)',
  },
  gutterLayerCore: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2.5,
    backgroundColor: 'rgba(28, 25, 23, 0.09)',
  },
  storybookPrologueTitle: {
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  storybookShortRule: {
    width: 26,
    height: 1.5,
    marginTop: 10,
  },
  colophonClassicBox: {
    borderTopWidth: 1,
    paddingTop: 8,
    marginBottom: 6,
    gap: 2,
  },
  colophonClassicTitle: {
    fontWeight: '700',
    letterSpacing: -0.2,
    marginBottom: 1,
  },
  colophonClassicLine: {
    color: '#78716C',
    fontWeight: '500',
  },
});
