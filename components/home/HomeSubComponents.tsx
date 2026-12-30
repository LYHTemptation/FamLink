import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { Send, Sparkles, X, Smile, Heart, ChevronRight } from 'lucide-react-native';
import { colors, commonStyles, MODAL_CARD_MAX_WIDTH } from '../../theme';
import { scaleHomeFont, type HomeMode, type StoredHomeMode } from '../../utils/homeMode';
import styles from './HomeStyles';

export interface HomeSmallTalkCardProps {
  topicCategory: string;
  topicTitle: string;
  myResponse?: string;
  answeredMembersCount: number;
  totalMembersCount: number;
  allAnswered: boolean;
  actorId: any;
  homeMode?: StoredHomeMode | null;
  onAddResponse?: (textOrId: any, maybeText?: string) => Promise<any> | void;
  onNavigateSmallTalk: () => void;
}

function HomeSmallTalkCardComponent({
  topicCategory,
  topicTitle,
  myResponse,
  answeredMembersCount,
  totalMembersCount,
  allAnswered,
  actorId,
  homeMode = null,
  onAddResponse,
  onNavigateSmallTalk,
}: HomeSmallTalkCardProps): React.ReactElement {
  const isParentsMode = homeMode === 'parents';
  const fs = (size: number) => scaleHomeFont(size, homeMode);
  // ⚡ 타이핑 상태를 HomeSmallTalkCard 내부에 격리하여 입력 시 홈 대시보드 전체 리렌더링 방지
  const [smallTalkInputText, setSmallTalkInputText] = useState('');
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false);

  const handleQuickSubmitSmallTalk = async () => {
    const trimmed = smallTalkInputText.trim();
    if (!trimmed) {
      Alert.alert('알림', '답변 내용을 입력해주세요.');
      return;
    }
    if (onAddResponse) {
      setIsSubmittingAnswer(true);
      const wasAlreadyAnswered = Boolean(myResponse);
      try {
        const result = await onAddResponse(actorId, trimmed);
        if (result === false || (result && typeof result === 'object' && result.ok === false)) {
          return;
        }
        setSmallTalkInputText('');
        const earnedPoints =
          result && typeof result === 'object' && typeof result.awardedPoints === 'number'
            ? result.awardedPoints
            : wasAlreadyAnswered
            ? 0
            : 5;
        Alert.alert(
          earnedPoints > 0 ? '답변 등록 완료 🎉' : '답변 수정 완료 ✍️',
          earnedPoints > 0
            ? `스몰톡 답변이 등록되고 +${earnedPoints} 가족 포인트가 적립되었습니다!`
            : '스몰톡 답변이 수정되었습니다. (오늘 답변 포인트는 이미 적립되었습니다)'
        );
      } catch (e) {
        console.error('Error submitting smalltalk answer from home:', e);
      } finally {
        setIsSubmittingAnswer(false);
      }
    } else {
      Alert.alert('안내', '스몰톡 화면으로 이동하여 답변을 등록해주세요.');
      onNavigateSmallTalk();
    }
  };

  return (
    <View style={styles.cardSection}>
      <View
        style={[
          styles.dashboardCard,
          styles.smallTalkHomeCard,
          isParentsMode && styles.smallTalkHomeCardParentsHero,
        ]}
      >
        {isParentsMode && (
          <View style={styles.smallTalkParentsHeroBanner}>
            <Heart size={14} color={colors.primaryText} fill={colors.primaryLight} />
            <Text style={styles.smallTalkParentsHeroBannerText}>
              오늘 안부 한 줄
            </Text>
          </View>
        )}

        {/* 상단 헤더: 라벨 + 포인트 뱃지 + 스몰톡 전체 보기 */}
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardHeaderLeftCol}>
            <View style={styles.smallTalkBadgeRow}>
              <Text
                style={[
                  styles.cardSubLabel,
                  styles.smallTalkSubLabel,
                  isParentsMode && { fontSize: fs(12) },
                ]}
              >
                오늘의 스몰톡
              </Text>
              <View style={styles.smallTalkPointsPill}>
                <Text
                  style={[
                    styles.smallTalkPointsPillText,
                    isParentsMode && { fontSize: fs(12) },
                  ]}
                >
                  +5 P
                </Text>
              </View>
            </View>
            <Text
              style={[
                styles.smallTalkCategoryText,
                isParentsMode && { fontSize: fs(12) },
              ]}
            >
              {topicCategory}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.cardHeaderPillBtn}
            onPress={onNavigateSmallTalk}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.cardHeaderPillText,
                isParentsMode && { fontSize: fs(12) },
              ]}
            >
              전체 보기 →
            </Text>
          </TouchableOpacity>
        </View>

        {/* 질문 본문 */}
        <TouchableOpacity
          onPress={onNavigateSmallTalk}
          activeOpacity={0.85}
          style={styles.smallTalkQuestionBox}
        >
          <Text
            style={[
              styles.smallTalkQuestionText,
              isParentsMode && { fontSize: fs(18), lineHeight: fs(25) },
            ]}
          >
            {topicTitle}
          </Text>
        </TouchableOpacity>

        {/* 카드 구분선 */}
        <View style={[styles.cardDivider, styles.smallTalkDivider]} />

        {/* 답변 입력 또는 내 답변 노출 영역 */}
        {myResponse ? (
          <View style={styles.myAnswerDoneBox}>
            <View style={styles.myAnswerHeaderRow}>
              <View style={styles.myAnswerBadge}>
                <Text style={styles.myAnswerCheckIcon}>✓</Text>
                <Text
                  style={[
                    styles.myAnswerBadgeText,
                    isParentsMode && { fontSize: fs(12) },
                  ]}
                  numberOfLines={1}
                >
                  내 답변 완료 (+5P 적립됨)
                </Text>
              </View>
              <TouchableOpacity
                style={styles.myAnswerEditTouch}
                onPress={onNavigateSmallTalk}
                activeOpacity={0.7}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <Text
                  style={[
                    styles.myAnswerEditBtn,
                    isParentsMode && { fontSize: fs(12) },
                  ]}
                  numberOfLines={1}
                >
                  수정 ✍️
                </Text>
              </TouchableOpacity>
            </View>
            <Text
              style={[
                styles.myAnswerContentText,
                isParentsMode && { fontSize: fs(14), lineHeight: fs(21) },
              ]}
              numberOfLines={2}
            >
              "{myResponse}"
            </Text>
          </View>
        ) : (
          <View style={styles.quickAnswerInputContainer}>
            <TextInput
              style={[
                styles.quickAnswerInput,
                isParentsMode && { fontSize: fs(14), paddingVertical: 11 },
              ]}
              placeholder="답변을 남겨보세요... (+5P)"
              placeholderTextColor={colors.text.secondary}
              value={smallTalkInputText}
              onChangeText={setSmallTalkInputText}
              multiline={false}
              returnKeyType="send"
              onSubmitEditing={handleQuickSubmitSmallTalk}
            />
            {(() => {
              const isSubmitDisabled = !smallTalkInputText.trim() || isSubmittingAnswer;
              return (
                <TouchableOpacity
                  style={[
                    styles.quickAnswerSubmitBtn,
                    isParentsMode && { paddingHorizontal: 15, paddingVertical: 11 },
                    isSubmitDisabled && styles.quickAnswerSubmitBtnDisabled,
                  ]}
                  onPress={handleQuickSubmitSmallTalk}
                  disabled={isSubmitDisabled}
                  activeOpacity={0.85}
                >
                  <Send
                    size={isParentsMode ? 16 : 14}
                    color={isSubmitDisabled ? colors.text.secondary : '#FFFFFF'}
                    style={{ marginRight: 4 }}
                  />
                  <Text
                    style={[
                      styles.quickAnswerSubmitBtnText,
                      isSubmitDisabled && styles.quickAnswerSubmitBtnTextDisabled,
                      isParentsMode && { fontSize: fs(13) },
                    ]}
                  >
                    등록
                  </Text>
                </TouchableOpacity>
              );
            })()}
          </View>
        )}

        {/* 하단 가족 참여 진행 현황 */}
        <View
          style={[
            styles.smallTalkFooterRow,
            isParentsMode && { flexWrap: 'wrap', gap: 4 },
          ]}
        >
          <Text
            style={[
              styles.smallTalkParticipationText,
              isParentsMode && { fontSize: fs(12) },
            ]}
          >
            가족 참여:{' '}
            <Text style={{ fontWeight: '800', color: '#1C1917' }}>
              {answeredMembersCount}명
            </Text>{' '}
            / {totalMembersCount}명
          </Text>
          <Text
            style={[
              styles.smallTalkBonusHint,
              isParentsMode && { fontSize: fs(12) },
            ]}
          >
            {allAnswered
              ? '🎉 전원 완료 (+30P 보너스 달성!)'
              : '모두 참여 시 +30 P 보너스 🎁'}
          </Text>
        </View>
      </View>
    </View>
  );
}

export const HomeSmallTalkCard = React.memo(HomeSmallTalkCardComponent);

export interface HomeNicknameModalProps {
  visible: boolean;
  initialNickname: string;
  presets: string[];
  onClose: () => void;
  onSaveNickname: (newNickname: string) => void;
}

function HomeNicknameModalComponent({
  visible,
  initialNickname,
  presets,
  onClose,
  onSaveNickname,
}: HomeNicknameModalProps): React.ReactElement {
  const [tempNickname, setTempNickname] = useState(initialNickname);

  useEffect(() => {
    if (visible) {
      setTempNickname(initialNickname);
    }
  }, [visible, initialNickname]);

  return (
    <Modal
      animationType="fade"
      transparent={true}
      visible={visible}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={commonStyles.modalOverlay}
      >
        <View style={commonStyles.modalBottomSheet}>
          <View style={commonStyles.modalHeaderRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Sparkles size={18} color="#FF6B47" />
              <Text style={commonStyles.modalHeaderTitle}>
                우리 가족 별칭 설정 🏡
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <X size={20} color="#8E8E93" />
            </TouchableOpacity>
          </View>

          <Text
            style={{
              fontSize: 13,
              color: colors.text.secondary,
              marginBottom: 12,
              lineHeight: 19,
            }}
          >
            홈 화면 상단에 표시될 우리 집만의 다정한 별칭을 지어보세요. 온 가족의 홈
            화면에 함께 적용됩니다!
          </Text>

          <Text
            style={{
              fontSize: 12.5,
              fontWeight: '700',
              color: colors.text.secondary,
              marginBottom: 8,
            }}
          >
            추천 별칭 빠르게 선택하기
          </Text>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 8,
              marginBottom: 14,
            }}
          >
            {presets.map((preset) => {
              const isSelected = tempNickname.trim() === preset;
              return (
                <TouchableOpacity
                  key={preset}
                  onPress={() => setTempNickname(preset)}
                  activeOpacity={0.8}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 14,
                    borderWidth: 1.5,
                    borderColor: isSelected ? colors.primaryCta : '#F5F0E8',
                    backgroundColor: isSelected ? '#FFF5F2' : '#FFFFFF',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: isSelected ? '800' : '600',
                      color: isSelected ? colors.primaryText : colors.text.secondary,
                    }}
                  >
                    {preset}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text
            style={{
              fontSize: 12.5,
              fontWeight: '700',
              color: colors.text.secondary,
              marginBottom: 6,
            }}
          >
            직접 입력 (최대 16자)
          </Text>
          <TextInput
            style={{
              backgroundColor: '#FAF8F3',
              borderRadius: 12,
              padding: 12,
              fontSize: 14,
              color: '#1C1917',
              borderWidth: 1,
              borderColor: '#F5F0E8',
              marginBottom: 14,
            }}
            placeholder="예: 행복한 김씨네 가족, 우당탕탕 우리집"
            placeholderTextColor={colors.text.secondary}
            value={tempNickname}
            onChangeText={setTempNickname}
            maxLength={16}
          />

          <TouchableOpacity
            style={{
              flexDirection: 'row',
              backgroundColor: colors.primaryCta,
              padding: 14,
              borderRadius: 16,
              justifyContent: 'center',
              alignItems: 'center',
            }}
            onPress={() => onSaveNickname(tempNickname)}
            activeOpacity={0.85}
          >
            <Sparkles size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={{ fontSize: 15, fontWeight: '700', color: '#FFFFFF' }}>
              우리 가족 별칭 저장하기
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export const HomeNicknameModal = React.memo(HomeNicknameModalComponent);

export interface HomeModeSelectModalProps {
  visible: boolean;
  onSelectMode: (mode: HomeMode) => void;
  onDismissDefault: () => void;
}

function HomeModeSelectModalComponent({
  visible,
  onSelectMode,
  onDismissDefault,
}: HomeModeSelectModalProps): React.ReactElement {
  return (
    <Modal
      animationType="fade"
      transparent={true}
      visible={visible}
      onRequestClose={onDismissDefault}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: colors.overlay,
          justifyContent: 'center',
          alignItems: 'center',
          paddingHorizontal: 20,
        }}
      >
        <View
          style={{
            width: '100%',
            maxWidth: MODAL_CARD_MAX_WIDTH,
            backgroundColor: colors.card,
            borderRadius: 24,
            padding: 22,
            borderWidth: 1,
            borderColor: colors.border,
            shadowColor: colors.text.primary,
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.12,
            shadowRadius: 16,
            elevation: 6,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              marginBottom: 8,
              gap: 8,
            }}
          >
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 12,
                backgroundColor: colors.primaryLight,
                borderWidth: 1,
                borderColor: colors.primaryBorder,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <Sparkles size={18} color={colors.primary} />
            </View>
            <Text
              style={{
                flex: 1,
                fontSize: 18,
                fontWeight: '800',
                color: colors.text.primary,
                letterSpacing: -0.3,
              }}
            >
              주로 누구와 함께 사용하시나요?
            </Text>
          </View>

          <Text
            style={{
              fontSize: 13.5,
              color: colors.text.secondary,
              lineHeight: 20,
              marginBottom: 16,
            }}
          >
            내 계정에 맞춰 홈 화면 카드 순서와 글씨 크기를 맞춤 구성해 드려요.
            우상단 내 가족 메뉴에서 언제든 바꿀 수 있어요.
          </Text>

          {/* 선택지 1: 아이와 함께 */}
          <TouchableOpacity
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: colors.background,
              borderRadius: 18,
              padding: 15,
              borderWidth: 1.5,
              borderColor: colors.primaryBorder,
              marginBottom: 10,
            }}
            onPress={() => onSelectMode('kids')}
            activeOpacity={0.85}
          >
            <View
              style={{
                width: 42,
                height: 42,
                borderRadius: 14,
                backgroundColor: colors.primaryLight,
                justifyContent: 'center',
                alignItems: 'center',
                marginRight: 12,
              }}
            >
              <Smile size={22} color={colors.primaryText} />
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: 15.5,
                  fontWeight: '800',
                  color: colors.text.primary,
                  marginBottom: 3,
                }}
              >
                아이와 함께 (놀이 · 칭찬판)
              </Text>
              <Text
                style={{
                  fontSize: 13,
                  color: colors.text.secondary,
                  lineHeight: 19,
                }}
              >
                반려몽 · 오늘의 집안일 · 스몰톡 · 일정 · 포토북 순
              </Text>
            </View>
            <ChevronRight size={18} color={colors.primaryText} />
          </TouchableOpacity>

          {/* 선택지 2: 부모님과 함께 */}
          <TouchableOpacity
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: colors.background,
              borderRadius: 18,
              padding: 15,
              borderWidth: 1.5,
              borderColor: colors.borderDark,
              marginBottom: 16,
            }}
            onPress={() => onSelectMode('parents')}
            activeOpacity={0.85}
          >
            <View
              style={{
                width: 42,
                height: 42,
                borderRadius: 14,
                backgroundColor: colors.pointLight,
                justifyContent: 'center',
                alignItems: 'center',
                marginRight: 12,
              }}
            >
              <Heart size={22} color="#92400E" />
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: 14.5,
                  fontWeight: '800',
                  color: colors.text.primary,
                  marginBottom: 3,
                  letterSpacing: -0.3,
                }}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                부모님과 함께 (안부 · 추억 · 큰 글씨)
              </Text>
              <Text
                style={{
                  fontSize: 13,
                  color: colors.text.secondary,
                  lineHeight: 19,
                }}
              >
                오늘의 스몰톡 · 포토북 · 일정 우선 + 큰 글씨 가독성
              </Text>
            </View>
            <ChevronRight size={18} color="#92400E" />
          </TouchableOpacity>

          <TouchableOpacity
            style={{
              paddingVertical: 12,
              borderRadius: 14,
              alignItems: 'center',
              backgroundColor: colors.divider,
            }}
            onPress={onDismissDefault}
            activeOpacity={0.8}
          >
            <Text
              style={{
                fontSize: 13.5,
                fontWeight: '700',
                color: colors.text.secondary,
              }}
            >
              나중에 설정하기(기본값 유지)
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

export const HomeModeSelectModal = React.memo(HomeModeSelectModalComponent);
