import React from 'react';
import {
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  Modal,
  TextInput,
  Platform,
  Image,
  ActivityIndicator,
  KeyboardAvoidingView,
} from 'react-native';
import {
  X,
  Sparkles,
  Heart,
  ChevronRight,
  Camera,
  Check,
  Palette,
  Mail,
  Send,
} from 'lucide-react-native';
import styles from '../InteriorStyles';
import UserAvatar from '../UserAvatar';
import { getEvolvedEmoji, getStageNameWithPet } from '../../lib/petmongEvolution';
import { withKoreanParticle } from '../../utils/koreanParticles';
import {
  ROOM_THEMES,
  PERSONALITY_OPTIONS,
  STYLE_PRESET_OPTIONS,
  DEFAULT_EMOJI_OPTIONS,
  MAX_DAILY_WHISPER_SEND_EXP,
  MAX_DAILY_WHISPER_READ_EXP,
  WhisperItem,
  EvolutionData,
} from './interiorConstants';
import {
  FamilyMember,
  UserProfile,
  PetmongCharacter,
  PetmongStylePreset,
} from '../../types/domain';

export interface InteriorModalsProps {
  points: number;
  displayedCharacter: PetmongCharacter | null;
  activeRoomTheme: string;
  familyMembers: FamilyMember[];
  currentUserProfile?: UserProfile | null;

  // 1. Decorate & Appearance Modal
  decorModalVisible: boolean;
  setDecorModalVisible: (v: boolean) => void;
  decorModalTab: 'theme' | 'appearance';
  setDecorModalTab: (t: 'theme' | 'appearance') => void;
  handleSelectTheme: (themeId: string) => void;
  newName: string;
  setNewName: (v: string) => void;
  newPersonality: string;
  setNewPersonality: (v: string) => void;
  selectedStylePreset: PetmongStylePreset;
  setSelectedStylePreset: (v: PetmongStylePreset) => void;
  newEmoji: string;
  setNewEmoji: (v: string) => void;
  isGenerating: boolean;
  generatingMode?: 'idle' | 'emoji' | 'ai';
  handleCreateWithEmoji: () => void;
  handlePickImageAndCreate: () => void;

  // 2. Evolution Milestone Modal
  evolutionModalVisible: boolean;
  evolutionData: EvolutionData | null;
  handleCloseEvolutionModal: () => void;

  // 3. Level Up Modal
  levelUpModalVisible: boolean;
  setLevelUpModalVisible: (v: boolean) => void;
  levelUpInfo: { name: string; level: number };

  // 4. Write Whisper Modal
  whisperWriteModalVisible: boolean;
  setWhisperWriteModalVisible: (v: boolean) => void;
  whisperTargetUser: FamilyMember | UserProfile | null;
  setWhisperTargetUser: (m: FamilyMember | UserProfile | null) => void;
  whisperMessage: string;
  setWhisperMessage: (v: string) => void;
  isSendingWhisper: boolean;
  dailyWhisperSendExpCount: number;
  handleSendWhisper: () => void;

  // 5. Read Whisper Modal
  whisperReadModalVisible: boolean;
  setWhisperReadModalVisible: (v: boolean) => void;
  activeWhisperToRead: WhisperItem | null;
  dailyWhisperReadExpCount: number;
  handleConfirmReadWhisper: (w: WhisperItem | null) => void;
  handleReplyWhisper: (w: WhisperItem | null) => void;
}

export default function InteriorModals({
  points,
  displayedCharacter,
  activeRoomTheme,
  familyMembers,
  currentUserProfile,
  decorModalVisible,
  setDecorModalVisible,
  decorModalTab,
  setDecorModalTab,
  handleSelectTheme,
  newName,
  setNewName,
  newPersonality,
  setNewPersonality,
  selectedStylePreset,
  setSelectedStylePreset,
  newEmoji,
  setNewEmoji,
  isGenerating,
  generatingMode = 'idle',
  handleCreateWithEmoji,
  handlePickImageAndCreate,
  evolutionModalVisible,
  evolutionData,
  handleCloseEvolutionModal,
  levelUpModalVisible,
  setLevelUpModalVisible,
  levelUpInfo,
  whisperWriteModalVisible,
  setWhisperWriteModalVisible,
  whisperTargetUser,
  setWhisperTargetUser,
  whisperMessage,
  setWhisperMessage,
  isSendingWhisper,
  dailyWhisperSendExpCount,
  handleSendWhisper,
  whisperReadModalVisible,
  setWhisperReadModalVisible,
  activeWhisperToRead,
  dailyWhisperReadExpCount,
  handleConfirmReadWhisper,
  handleReplyWhisper,
}: InteriorModalsProps) {
  return (
    <>
      {/* 1. Unified Decorate & Customize Modal (거실 테마 & 반려몽 외형 변경) */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={decorModalVisible}
        onRequestClose={() => setDecorModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalView}>
            {/* Modal Header */}
            <View style={styles.modalHeaderRow}>
              <View style={styles.modalHeaderTitleRow}>
                <Sparkles size={20} color="#7C3AED" style={{ marginRight: 6 }} />
                <Text style={styles.modalHeader}>거실 테마 & 반려친구 ✨</Text>
              </View>
              <TouchableOpacity onPress={() => setDecorModalVisible(false)}>
                <X size={20} color="#8E8E93" />
              </TouchableOpacity>
            </View>

            {/* Segmented Tab Controls (Only if pet exists) */}
            {displayedCharacter && (
              <View style={styles.decorSegmentRow}>
                <TouchableOpacity
                  style={[
                    styles.decorSegmentBtn,
                    decorModalTab === 'theme' && styles.decorSegmentBtnActive,
                  ]}
                  onPress={() => setDecorModalTab('theme')}
                  activeOpacity={0.8}
                >
                  <Palette size={15} color={decorModalTab === 'theme' ? '#7C3AED' : '#6B7280'} />
                  <Text
                    style={[
                      styles.decorSegmentText,
                      decorModalTab === 'theme' && styles.decorSegmentTextActive,
                    ]}
                  >
                    거실 테마 (5종)
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.decorSegmentBtn,
                    decorModalTab === 'appearance' && styles.decorSegmentBtnActive,
                  ]}
                  onPress={() => setDecorModalTab('appearance')}
                  activeOpacity={0.8}
                >
                  <Sparkles size={15} color={decorModalTab === 'appearance' ? '#7C3AED' : '#6B7280'} />
                  <Text
                    style={[
                      styles.decorSegmentText,
                      decorModalTab === 'appearance' && styles.decorSegmentTextActive,
                    ]}
                  >
                    반려몽 외형 변경
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Scrollable Content */}
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 20 }}
            >
              {decorModalTab === 'theme' ? (
                /* TAB 1: 거실 배경 테마 선택 (5종) */
                <View>
                  <Text style={styles.modalSubDesc}>
                    원하는 분위기의 거실을 선택하면 온 가족의 화면에 실시간으로 반영됩니다! 🏡
                  </Text>

                  <View style={{ gap: 10, marginTop: 4 }}>
                    {ROOM_THEMES.map((theme) => {
                      const isSelected = activeRoomTheme === theme.id;
                      return (
                        <TouchableOpacity
                          key={theme.id}
                          style={[
                            styles.themeCardItem,
                            isSelected && styles.themeCardItemActive,
                          ]}
                          onPress={() => handleSelectTheme(theme.id)}
                          activeOpacity={0.8}
                        >
                          <View style={styles.themeCardIconWrap}>
                            <Text style={{ fontSize: 28 }}>{theme.emoji}</Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <Text style={styles.themeCardTitle}>{theme.name}</Text>
                              {isSelected && (
                                <View style={styles.themeSelectedBadge}>
                                  <Check size={11} color="#FFFFFF" style={{ marginRight: 2 }} />
                                  <Text style={styles.themeSelectedBadgeText}>사용 중</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.themeCardDesc}>{theme.desc}</Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ) : (
                /* TAB 2: 반려몽 외형 변경 / 생성 */
                <View>
                  <Text style={styles.modalSubDesc}>
                    {displayedCharacter
                      ? '가족 사진을 올려 반려몽의 외형을 새롭게 환생시킬 수 있어요! 1단계 아기몽(Lv.1, EXP 0)부터 새로운 성장 여정이 시작됩니다.'
                      : '가족 사진이나 이미지를 올리면 AI가 우리 가족을 지켜줄 든든하고 귀여운 맞춤 수호 반려몽을 만들어 드려요!'}
                  </Text>

                  {/* Point info badge for modification */}
                  {displayedCharacter && (
                    <View
                      style={{
                        backgroundColor: '#FFFBEB',
                        borderColor: '#FDE68A',
                        borderWidth: 1,
                        borderRadius: 14,
                        padding: 12,
                        marginBottom: 14,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: 6,
                        }}
                      >
                        <Text style={{ fontSize: 13, fontWeight: '800', color: (points || 0) >= 500 ? '#7C3AED' : '#BE123C' }}>
                          🪄 외형 환생 비용: 500 P
                        </Text>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: (points || 0) >= 500 ? '#059669' : '#E11D48' }}>
                          가족 보유: {points || 0} P {(points || 0) >= 500 ? '✅' : '❌ (부족)'}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 11.5, color: '#92400E', fontWeight: '600', lineHeight: 16 }}>
                        💡 <Text style={{ fontWeight: '800' }}>환생 안내:</Text> 새로운 외형으로 변경 시 레벨과 경험치가 1단계 아기몽(Lv.1, EXP 0)으로 초기화되며, 성장 단계(2~4단계)도 새로운 외형에 맞춰 처음부터 다시 진화합니다.
                      </Text>
                    </View>
                  )}

                  <Text style={styles.modalLabel}>반려몽 이름</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="예: 몽몽이"
                    value={newName}
                    onChangeText={setNewName}
                    placeholderTextColor="#AEAEB2"
                  />

                  <Text style={styles.modalLabel}>성격 선택</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row', marginBottom: 12 }}>
                    {PERSONALITY_OPTIONS.map((p) => (
                      <TouchableOpacity
                        key={p}
                        style={[
                          styles.traitSelectBtn,
                          newPersonality === p && styles.traitSelectBtnActive,
                        ]}
                        onPress={() => setNewPersonality(p)}
                      >
                        <Text
                          style={[
                            styles.traitSelectText,
                            newPersonality === p && styles.traitSelectTextActive,
                          ]}
                        >
                          {p}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  <Text style={styles.modalLabel}>AI 그림 스타일 선택 (사진 생성 시 적용)</Text>
                  <View style={styles.stylePickerGrid}>
                    {STYLE_PRESET_OPTIONS.map((st) => {
                      const isSelected = selectedStylePreset === st.id;
                      return (
                        <TouchableOpacity
                          key={st.id}
                          style={[
                            styles.styleCard,
                            isSelected && styles.styleCardActive,
                          ]}
                          onPress={() => setSelectedStylePreset(st.id)}
                          activeOpacity={0.8}
                        >
                          <View style={styles.styleCardTop}>
                            <Text style={styles.styleCardEmoji}>{st.emoji}</Text>
                            <Text
                              style={[
                                styles.styleCardTitle,
                                isSelected && styles.styleCardTitleActive,
                              ]}
                              numberOfLines={1}
                            >
                              {st.title}
                            </Text>
                          </View>
                          <Text style={styles.styleCardDesc} numberOfLines={2}>
                            {st.desc}
                          </Text>
                          <View
                            style={[
                              styles.styleCardBadge,
                              isSelected && styles.styleCardBadgeActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.styleCardBadgeText,
                                isSelected && styles.styleCardBadgeTextActive,
                              ]}
                            >
                              {st.tag}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.modalLabel}>기본 캐릭터 선택 (즉시 입주)</Text>
                  <View style={styles.emojiPickerRow}>
                    {DEFAULT_EMOJI_OPTIONS.map((em) => (
                      <TouchableOpacity
                        key={em}
                        style={[
                          styles.emojiPickBtn,
                          newEmoji === em && styles.emojiPickBtnActive,
                        ]}
                        onPress={() => setNewEmoji(em)}
                      >
                        <Text style={{ fontSize: 24 }}>{em}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <View style={styles.creationBtnGroup}>
                    <TouchableOpacity
                      style={styles.modalEmojiConfirmBtn}
                      onPress={handleCreateWithEmoji}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.modalEmojiConfirmBtnText}>
                        {displayedCharacter ? `${newEmoji} 모습으로 변경하기 (500P)` : `${newEmoji} 캐릭터로 바로 입주하기`}
                      </Text>
                    </TouchableOpacity>

                    <View style={styles.orDividerRow}>
                      <View style={styles.dividerLine} />
                      <Text style={styles.dividerText}>또는 AI 사진으로 그리기</Text>
                      <View style={styles.dividerLine} />
                    </View>

                    <TouchableOpacity
                      style={styles.modalConfirmBtn}
                      onPress={handlePickImageAndCreate}
                      activeOpacity={0.8}
                    >
                      <Camera size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                      <Text style={styles.modalConfirmBtnText}>
                        {displayedCharacter
                          ? `[${STYLE_PRESET_OPTIONS.find((s) => s.id === selectedStylePreset)?.title || 'AI'}] 사진으로 외형 변경 (500P)`
                          : `[${STYLE_PRESET_OPTIONS.find((s) => s.id === selectedStylePreset)?.title || 'AI'}] 사진으로 반려몽 그리기`}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </ScrollView>

            {/* Loading Overlay (이모지 입주 vs AI 사진 생성 문구 분리) */}
            {isGenerating && (
              <View style={styles.generatingOverlay}>
                <ActivityIndicator size="large" color="#FF6B47" />
                <Text style={styles.generatingText}>
                  {generatingMode === 'emoji'
                    ? displayedCharacter
                      ? '새로운 캐릭터 모습으로\n반려몽을 단장하고 있습니다... ✨'
                      : '우리 가족 거실에\n반려몽이 입주하고 있습니다... 🏡'
                    : displayedCharacter
                    ? `AI가 사진을 분석하여 [${STYLE_PRESET_OPTIONS.find((s) => s.id === selectedStylePreset)?.title || '새로운 스타일'}]으로\n멋지게 새 단장하고 있습니다... 🪄`
                    : `AI가 사진을 분석하여 [${STYLE_PRESET_OPTIONS.find((s) => s.id === selectedStylePreset)?.title || '특별한 스타일'}]의\n사랑스러운 반려몽을 그리는 중입니다... 🎨`}
                </Text>
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* 2. 4-Stage Evolution Milestone Celebration Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={evolutionModalVisible}
        onRequestClose={handleCloseEvolutionModal}
      >
        <View style={styles.evolutionOverlay}>
          <View style={styles.evolutionCard}>
            <Text style={styles.evolutionHeaderEmoji}>🎊✨🎉</Text>
            <Text style={styles.evolutionTitle}>반려몽 단계 진화!</Text>

            {evolutionData && evolutionData.character && (
              <>
                <View style={[styles.evolutionStagePill, { backgroundColor: evolutionData.stage?.badgeColor || '#FF6B47' }]}>
                  <Text style={styles.evolutionStagePillText}>
                    Stage {evolutionData.stage?.stage} • {evolutionData.stage?.stageTitle}
                  </Text>
                </View>

                {evolutionData.isAiEvolving ? (
                  <View style={styles.evolutionGeneratingBox}>
                    <ActivityIndicator size="small" color="#EB2F96" />
                    <Text style={styles.evolutionGeneratingText}>
                      기존 모습을 바탕으로 AI가 성장한 버전을 생성하는 중입니다... 🎨
                    </Text>
                  </View>
                ) : (
                  <View style={styles.evolutionComparisonRow}>
                    <View style={styles.evolutionPreviewBox}>
                      <Text style={styles.evolutionPreviewLabel}>Lv.{evolutionData.previousLevel} 이전</Text>
                      {evolutionData.previousImageUrl || evolutionData.character.image_url ? (
                        <Image
                          source={{ uri: (evolutionData.previousImageUrl || evolutionData.character.image_url) as string }}
                          style={{ width: 55, height: 55, borderRadius: 28 }}
                          resizeMode="contain"
                        />
                      ) : (
                        <Text style={styles.evolutionPreviewEmoji}>
                          {getEvolvedEmoji(evolutionData.character.emoji, evolutionData.previousLevel)}
                        </Text>
                      )}
                    </View>

                    <ChevronRight size={22} color="#FF6B47" />

                    <View style={[styles.evolutionPreviewBox, styles.evolutionPreviewBoxActive]}>
                      <Text style={[styles.evolutionPreviewLabel, { color: '#D48806', fontWeight: '800' }]}>
                        Lv.{evolutionData.newLevel} 진화 ✨
                      </Text>
                      {evolutionData.character.image_url ? (
                        <Image
                          source={{ uri: (evolutionData.newImageUrl || evolutionData.character.image_url) as string }}
                          style={{ width: 70, height: 70, borderRadius: 35 }}
                          resizeMode="contain"
                        />
                      ) : (
                        <Text style={[styles.evolutionPreviewEmoji, { fontSize: 44 }]}>
                          {getEvolvedEmoji(evolutionData.character.emoji, evolutionData.newLevel)}
                        </Text>
                      )}
                    </View>
                  </View>
                )}

                <Text style={styles.evolutionDesc}>
                  {withKoreanParticle(evolutionData.character.name, '이/가')} 가족의 깊은 애정과 사랑으로 {withKoreanParticle(getStageNameWithPet(evolutionData.stage?.stage, evolutionData.character.name), '으로/로')} 멋지게 성장했습니다!
                  {'\n'}{evolutionData.stage?.desc}
                </Text>

                <View style={styles.evolutionBonusBadge}>
                  <Sparkles size={14} color="#52C41A" />
                  <Text style={styles.evolutionBonusText}>
                    성장 효과: 방 안 캐릭터 크기 확대 & 단계별 전용 오라 해금!
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.evolutionConfirmBtn}
                  onPress={handleCloseEvolutionModal}
                  activeOpacity={0.85}
                >
                  <Text style={styles.evolutionConfirmBtnText}>멋지게 자란 모습 확인하기 💖</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* 3. Level Up Celebration Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={levelUpModalVisible}
        onRequestClose={() => setLevelUpModalVisible(false)}
      >
        <View style={styles.levelUpOverlay}>
          <View style={styles.levelUpCard}>
            <Text style={styles.levelUpEmoji}>🎊🌱✨</Text>
            <Text style={styles.levelUpTitle}>반려몽 레벨업!</Text>
            <Text style={styles.levelUpNameText}>
              {levelUpInfo.name}의 레벨이 Lv.{levelUpInfo.level}로 올랐습니다!
            </Text>
            <Text style={styles.levelUpDesc}>
              가족들의 따뜻한 관심과 소통으로 반려몽이 무럭무럭 자라고 있어요! 앞으로도 대화와 집안일을 함께하며 키워나가 봐요.
            </Text>
            <TouchableOpacity
              style={styles.levelUpBtn}
              onPress={() => setLevelUpModalVisible(false)}
            >
              <Text style={styles.levelUpBtnText}>신난다! 계속 키우기 💖</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 4. Write Secret Whisper Modal */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={whisperWriteModalVisible}
        onRequestClose={() => setWhisperWriteModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.whisperOverlay}
        >
          <View style={styles.whisperCard}>
            <View style={styles.whisperHeaderRow}>
              <View style={styles.whisperTitleRow}>
                <Mail size={20} color="#FF4D6D" />
                <Text style={styles.whisperTitle}>반려몽 비밀 귓속말 맡기기 💌</Text>
              </View>
              <TouchableOpacity onPress={() => setWhisperWriteModalVisible(false)}>
                <X size={20} color="#8E8E93" />
              </TouchableOpacity>
            </View>

            <Text style={styles.whisperDesc}>
              직접 말하기 쑥스러웠던 응원이나 고마움을 적어보세요. 그 가족이 방에 들어오면 몽이가 살짝 비밀 귓속말로 전해드려요! 🤫
            </Text>

            <Text style={styles.whisperTargetLabel}>받을 가족 선택</Text>
            <View style={styles.whisperMemberList}>
              {familyMembers
                .filter((m) => m.id !== currentUserProfile?.id)
                .map((member) => {
                  const isSelected = whisperTargetUser?.id === member.id;
                  return (
                    <TouchableOpacity
                      key={member.id}
                      style={[
                        styles.whisperMemberChip,
                        isSelected && styles.whisperMemberChipActive,
                      ]}
                      onPress={() => setWhisperTargetUser(member)}
                      activeOpacity={0.8}
                    >
                      <UserAvatar avatar={member.avatar} size={18} />
                      <Text
                        style={[
                          styles.whisperMemberChipText,
                          isSelected && styles.whisperMemberChipTextActive,
                        ]}
                      >
                        {member.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
            </View>

            <TextInput
              style={styles.whisperInputBox}
              placeholder="예: 엄마 오늘 일하느라 피곤했지? 냉장고에 과일 깎아뒀어 사랑해 ❤️"
              placeholderTextColor="#94A3B8"
              value={whisperMessage}
              onChangeText={setWhisperMessage}
              multiline
              maxLength={100}
            />
            <Text style={styles.whisperCharCount}>{whisperMessage.length}/100자</Text>

            <TouchableOpacity
              style={[
                styles.whisperSendBtn,
                (!whisperTargetUser || !whisperMessage.trim() || isSendingWhisper) && styles.whisperSendBtnDisabled,
              ]}
              onPress={handleSendWhisper}
              disabled={!whisperTargetUser || !whisperMessage.trim() || isSendingWhisper}
              activeOpacity={0.85}
            >
              {isSendingWhisper ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Send size={16} color="#FFFFFF" />
                  <Text style={styles.whisperSendBtnText}>
                    {dailyWhisperSendExpCount < MAX_DAILY_WHISPER_SEND_EXP
                      ? `몽이 입에 편지 물려주기 (+5 EXP, ${MAX_DAILY_WHISPER_SEND_EXP - dailyWhisperSendExpCount}회 남음) 💌`
                      : '몽이 입에 편지 물려주기 💌'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* 5. Read Secret Whisper Postcard Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={whisperReadModalVisible}
        onRequestClose={() => setWhisperReadModalVisible(false)}
      >
        <View style={styles.whisperOverlay}>
          <View style={styles.whisperCard}>
            <View style={styles.whisperHeaderRow}>
              <View style={styles.whisperTitleRow}>
                <Sparkles size={20} color="#FF4D6D" />
                <Text style={styles.whisperTitle}>비밀 귓속말 도착! 💌</Text>
              </View>
              <TouchableOpacity onPress={() => setWhisperReadModalVisible(false)}>
                <X size={20} color="#8E8E93" />
              </TouchableOpacity>
            </View>

            <Text style={styles.whisperDesc}>
              쉿! 몽이가 방 안에서 소중히 품고 있던 비밀 편지예요!
            </Text>

            {activeWhisperToRead && (
              <View style={styles.whisperPostcard}>
                <View style={styles.whisperPostcardSenderRow}>
                  {(() => {
                    const sender = familyMembers.find((m) => m.id === activeWhisperToRead.from_user_id);
                    return (
                      <>
                        <UserAvatar avatar={sender?.avatar} size={28} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.whisperPostcardSenderName}>
                            {sender?.name || '가족'}님이 보낸 편지
                          </Text>
                          <Text style={styles.whisperPostcardDate}>
                            {new Date(activeWhisperToRead.created_at).toLocaleDateString('ko-KR', {
                              month: 'long',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </Text>
                        </View>
                      </>
                    );
                  })()}
                </View>

                <Text style={styles.whisperPostcardBody}>
                  "{activeWhisperToRead.message}"
                </Text>
              </View>
            )}

            <TouchableOpacity
              style={styles.whisperThankYouBtn}
              onPress={() => handleConfirmReadWhisper(activeWhisperToRead)}
              activeOpacity={0.85}
            >
              <Heart size={16} color="#FFFFFF" fill="#FFFFFF" />
              <Text style={styles.whisperThankYouBtnText}>
                {dailyWhisperReadExpCount < MAX_DAILY_WHISPER_READ_EXP
                  ? `고마워 하트 보내기 (+10 EXP, ${MAX_DAILY_WHISPER_READ_EXP - dailyWhisperReadExpCount}회 남음) 💖`
                  : '고마워 하트 보내기 💖'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.whisperReplyBtn}
              onPress={() => handleReplyWhisper(activeWhisperToRead)}
              activeOpacity={0.8}
            >
              <Mail size={15} color="#475569" />
              <Text style={styles.whisperReplyBtnText}>
                나도 답장 귓속말 남기기 💌
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}
