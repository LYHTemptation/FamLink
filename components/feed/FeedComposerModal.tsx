import React, { useState, useEffect, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  Image,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {
  X,
  Image as ImageIcon,
  Camera,
  Sparkles,
  Send,
} from 'lucide-react-native';
import { colors } from '../../theme';
import { WeeklyColorChallengeInfo, FeedPostItem } from './colorChallengeConstants';
import styles from './FeedStyles';

export interface FeedComposerSubmitPayload {
  text: string;
  image: string | null;
  isColorChallenge: boolean;
}

export interface FeedComposerModalProps {
  visible: boolean;
  challenge: WeeklyColorChallengeInfo;
  initialColorChallenge?: boolean;
  editingPost?: FeedPostItem | null;
  onClose: () => void;
  onSubmit: (payload: FeedComposerSubmitPayload) => Promise<void> | void;
  onSubmitEdit?: (post: FeedPostItem, nextBodyText: string) => Promise<void> | void;
}

export default function FeedComposerModal({
  visible,
  challenge,
  initialColorChallenge = false,
  editingPost = null,
  onClose,
  onSubmit,
  onSubmitEdit,
}: FeedComposerModalProps): React.ReactElement {
  const isEditMode = Boolean(editingPost);
  const [caption, setCaption] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [isColorChallenge, setIsColorChallenge] = useState(initialColorChallenge);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (visible) {
      if (editingPost) {
        setCaption(editingPost.bodyText || '');
        setPhotoUri(editingPost.image || null);
        setIsColorChallenge(Boolean(editingPost.colorMission));
      } else {
        setCaption('');
        setPhotoUri(null);
        setIsColorChallenge(initialColorChallenge);
      }
    } else {
      setCaption('');
      setPhotoUri(null);
      setIsSubmitting(false);
    }
  }, [visible, initialColorChallenge, editingPost]);

  const handlePickFromGallery = useCallback(async () => {
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (perm.status !== 'granted') {
          Alert.alert(
            '사진 접근 권한 필요',
            '갤러리에서 사진을 선택하려면 사진 접근 권한을 허용해 주세요.'
          );
          return;
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.78,
        base64: Platform.OS === 'web',
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        if (Platform.OS === 'web' && asset.base64) {
          const mime = asset.mimeType || 'image/jpeg';
          setPhotoUri(`data:${mime};base64,${asset.base64}`);
        } else if (asset.uri) {
          setPhotoUri(asset.uri);
        }
      }
    } catch (err) {
      Alert.alert('사진 선택 실패', '사진을 불러오는 중 문제가 발생했어요.');
    }
  }, []);

  const handleTakePhoto = useCallback(async () => {
    if (Platform.OS === 'web') {
      Alert.alert(
        '웹 브라우저 안내',
        '웹 환경에서는 갤러리(파일 선택)에서 사진을 바로 올릴 수 있어요.'
      );
      return;
    }

    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(
          '카메라 권한 필요',
          '사진을 촬영하려면 카메라 권한을 허용해 주세요.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        quality: 0.78,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        if (asset.uri) {
          setPhotoUri(asset.uri);
        }
      }
    } catch (err) {
      Alert.alert('카메라 실행 실패', '카메라를 여는 중 문제가 발생했어요.');
    }
  }, []);

  const requiresPhotoForChallenge = !isEditMode && isColorChallenge && !photoUri;
  const canSubmit = isEditMode
    ? Boolean(
        !isSubmitting &&
          (editingPost?.image ? true : caption.trim().length > 0)
      )
    : (isColorChallenge ? Boolean(photoUri) : Boolean(caption.trim() || photoUri)) &&
      !isSubmitting;

  const handlePressSubmit = useCallback(async () => {
    if (isEditMode && editingPost) {
      if (!canSubmit) return;
      setIsSubmitting(true);
      try {
        await onSubmitEdit?.(editingPost, caption.trim());
        onClose();
      } finally {
        setIsSubmitting(false);
      }
      return;
    }
    if (isColorChallenge && !photoUri) {
      Alert.alert(
        '사진을 첨부해 주세요',
        '이번 주 컬러 챌린지는 사진이 포함된 기록만 참여와 도감 수집으로 인정돼요.'
      );
      return;
    }
    if (!canSubmit) return;
    setIsSubmitting(true);
    try {
      await onSubmit({
        text: caption.trim(),
        image: photoUri,
        isColorChallenge,
      });
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  }, [
    isEditMode,
    editingPost,
    canSubmit,
    caption,
    photoUri,
    isColorChallenge,
    onSubmit,
    onSubmitEdit,
    onClose,
  ]);

  const { color } = challenge;
  const editColorSpec = editingPost?.colorMission?.colorSpec || null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.modalBackdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.composerSheet}>
          <View style={styles.composerHeader}>
            <Text style={styles.composerTitle}>
              {isEditMode ? '피드 기록 수정하기' : '가족 피드 기록 올리기'}
            </Text>
            <TouchableOpacity
              style={styles.composerCloseBtn}
              onPress={onClose}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="작성 창 닫기"
            >
              <X size={18} color={colors.text.primary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* 사진 선택 (신규 작성 모드에서만 노출) */}
            {!isEditMode && (
              <View style={styles.photoPickerRow}>
                <TouchableOpacity
                  style={styles.photoPickerBtn}
                  onPress={handlePickFromGallery}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="갤러리에서 사진 선택"
                >
                  <ImageIcon size={17} color={colors.primaryText} />
                  <Text style={styles.photoPickerBtnText}>갤러리 사진</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.photoPickerBtn}
                  onPress={handleTakePhoto}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="카메라로 사진 촬영"
                >
                  <Camera size={17} color={colors.primaryText} />
                  <Text style={styles.photoPickerBtnText}>카메라 촬영</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* 수정 모드 컬러 챌린지 보존 안내 */}
            {isEditMode && editColorSpec && (
              <View
                style={[
                  styles.composerEditBadgeRow,
                  {
                    backgroundColor: editColorSpec.softBg,
                    borderColor: editColorSpec.borderHex,
                  },
                ]}
              >
                <View
                  style={[
                    styles.postColorDot,
                    { backgroundColor: editColorSpec.hex },
                  ]}
                />
                <Text
                  style={[
                    styles.composerEditHintText,
                    { color: editColorSpec.accentTextHex },
                  ]}
                >
                  {editColorSpec.name} 컬러 챌린지 태그와 기존 공감은 그대로 유지돼요
                </Text>
              </View>
            )}

            {/* 선택된 사진 미리보기 */}
            {photoUri ? (
              <View
                style={[
                  styles.composerPreviewWrap,
                  (isEditMode ? Boolean(editColorSpec) : isColorChallenge) && {
                    borderColor: editColorSpec ? editColorSpec.hex : color.hex,
                  },
                ]}
              >
                <Image
                  source={{ uri: photoUri }}
                  style={styles.composerPreviewImg}
                  resizeMode="cover"
                />
                {!isEditMode && (
                  <TouchableOpacity
                    style={styles.composerRemovePhotoBtn}
                    onPress={() => setPhotoUri(null)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="선택한 사진 제거"
                  >
                    <X size={16} color={colors.text.inverse} />
                  </TouchableOpacity>
                )}
              </View>
            ) : null}

            {/* 한 줄 글 입력 */}
            <TextInput
              style={styles.composerTextInput}
              value={caption}
              onChangeText={setCaption}
              placeholder={
                isEditMode
                  ? '수정할 내용을 입력해 주세요'
                  : isColorChallenge
                    ? `${color.name} 순간을 가족에게 한 줄로 소개해 보세요`
                    : '가족과 나누고 싶은 오늘의 한 줄 기록을 적어보세요'
              }
              placeholderTextColor={colors.text.subtle}
              multiline={true}
              maxLength={400}
            />

            {/* 이번 주 컬러 챌린지 토글 (신규 작성 모드에서만 노출) */}
            {!isEditMode && (
              <TouchableOpacity
                style={[
                  styles.challengeToggleCard,
                  {
                    backgroundColor: isColorChallenge ? color.softBg : colors.background,
                    borderColor: isColorChallenge ? color.hex : colors.borderDark,
                  },
                ]}
                onPress={() => setIsColorChallenge((prev) => !prev)}
                activeOpacity={0.85}
                accessibilityRole="switch"
                accessibilityState={{ checked: isColorChallenge }}
                accessibilityLabel="이번 주 컬러 챌린지로 올리기"
              >
                <View style={styles.challengeToggleLeft}>
                  <View
                    style={[
                      styles.colorSwatchLarge,
                      { backgroundColor: color.hex },
                    ]}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.challengeToggleTitle,
                        isColorChallenge && { color: color.accentTextHex },
                      ]}
                    >
                      이번 주 컬러 챌린지로 올리기
                    </Text>
                    <Text style={styles.challengeToggleSub}>
                      {color.name} ({color.shortTag}) · 사진 필수 (2×2 콜라주·도감 반영)
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.togglePill,
                    {
                      backgroundColor: isColorChallenge
                        ? color.hex
                        : colors.text.light,
                      alignItems: isColorChallenge ? 'flex-end' : 'flex-start',
                    },
                  ]}
                >
                  <View style={styles.toggleKnob} />
                </View>
              </TouchableOpacity>
            )}

            {/* 컬러 챌린지 사진 필수 안내 */}
            {requiresPhotoForChallenge && (
              <View style={styles.challengePhotoNotice} accessibilityLiveRegion="polite">
                <Camera size={15} color={colors.primaryText} />
                <Text style={styles.challengePhotoNoticeText}>
                  이번 주 {color.name} 컬러 챌린지 참여에는 사진 첨부가 꼭 필요해요. 위에서 갤러리 사진이나 카메라 촬영으로 순간을 담아주세요!
                </Text>
              </View>
            )}

            {/* 등록 / 수정 완료 버튼 */}
            <TouchableOpacity
              style={[
                styles.composerSubmitBtn,
                !canSubmit && styles.composerSubmitBtnDisabled,
              ]}
              onPress={handlePressSubmit}
              disabled={!canSubmit}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={isEditMode ? '피드 기록 수정 완료' : '피드에 기록 올리기'}
            >
              {!isEditMode && isColorChallenge ? (
                <Sparkles
                  size={16}
                  color={canSubmit ? colors.text.inverse : colors.text.secondary}
                />
              ) : (
                <Send
                  size={16}
                  color={canSubmit ? colors.text.inverse : colors.text.secondary}
                />
              )}
              <Text
                style={[
                  styles.composerSubmitText,
                  !canSubmit && styles.composerSubmitTextDisabled,
                ]}
              >
                {isSubmitting
                  ? isEditMode
                    ? '저장 중...'
                    : '올리는 중...'
                  : isEditMode
                    ? '수정 완료'
                    : isColorChallenge
                      ? `${color.name} 챌린지 올리기`
                      : '피드에 올리기'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
