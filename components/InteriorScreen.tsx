import styles from './InteriorStyles';
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import PetmongGameEngine from './PetmongGameEngine';
import {
  Text,
  View,
  TouchableOpacity,
  Alert,
  Animated,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image as ExpoImage } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { supabase, isSupabaseReady } from '../lib/supabase';
import { isValidUuid } from '../utils/dateValidation';
import { withKoreanParticle } from '../utils/koreanParticles';
import { Sparkles, Palette, BookOpen } from 'lucide-react-native';
import {
  getEvolutionStage,
  getEvolvedEmoji,
  isMilestoneLevel,
  getRequiredExpForLevel,
} from '../lib/petmongEvolution';
import PetmongGrowthBookModal from './PetmongGrowthBookModal';
import {
  getPetmongStageImages,
  savePetmongStageImage,
  resetPetmongStageImages,
  generateStageAiImage,
  startBackgroundStagePreGeneration,
  createPetmongSvg,
  savePetmongMeta,
  computeImageSignature,
} from '../lib/petmongEvolutionService';
import { makeBackgroundTransparentOnDevice } from '../lib/imageTransparencyService';
import { generatePetmongMascotFromPhoto } from '../services/geminiService';
import InteriorModals from './interior/InteriorModals';
import {
  MAX_DAILY_WHISPER_SEND_EXP,
  MAX_DAILY_WHISPER_READ_EXP,
  ROOM_BACKGROUNDS,
  ROOM_THEMES,
  SPECIES_EMOJI_MAP,
  STYLE_PRESET_OPTIONS,
  PetmongStyleItem,
  PetVitals,
  WhisperItem,
  EvolutionData,
} from './interior/interiorConstants';
import {
  FamilyMember,
  UserProfile,
  ChatMessage,
  SmallTalkState,
  PetmongCharacter,
  PetmongStylePreset,
} from '../types/domain';

export { STYLE_PRESET_OPTIONS };
export type { PetmongStyleItem, PetVitals, WhisperItem, EvolutionData };

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export interface InteriorScreenProps {
  points?: number;
  onDeductPoints?: (pts: number, reason?: string) => Promise<boolean> | boolean | void;
  onAwardPoints?: (pts: number, reason?: string) => Promise<boolean> | boolean | void;
  currentUser?: any;
  currentUserProfile?: UserProfile | null;
  familyId?: string | null;
  petmongCharacters?: PetmongCharacter[];
  setPetmongCharacters?: React.Dispatch<React.SetStateAction<PetmongCharacter[]>> | ((chars: any) => void);
  isPetmongLoading?: boolean;
  onAwardExp?: (userIdOrExp: any, amount?: number, reason?: string) => Promise<void> | void;
  familyMembers?: FamilyMember[];
  petVitals?: PetVitals;
  onUpdateVitals?: (vitals: any) => void;
  messages?: ChatMessage[];
  smallTalkState?: SmallTalkState | any;
  onNavigateScreen?: ((screenName: string, params?: any) => void) | null;
}

function InteriorScreen({
  points = 0,
  onDeductPoints,
  onAwardPoints,
  currentUser,
  currentUserProfile,
  familyId,
  petmongCharacters = [],
  setPetmongCharacters,
  isPetmongLoading = false,
  onAwardExp,
  familyMembers = [],
  petVitals: propPetVitals,
  onUpdateVitals: propOnUpdateVitals,
  messages = [],
  smallTalkState = {},
  onNavigateScreen = null,
}: InteriorScreenProps) {
  const insets = useSafeAreaInsets();

  // Petmong States (Linked with Supabase)
  const [myCharacter, setMyCharacter] = useState<PetmongCharacter | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingMode, setGeneratingMode] = useState<'idle' | 'emoji' | 'ai'>('idle');

  // Unified Decorate Modal State (거실 테마 & 반려몽 외형 변경)
  const [decorModalVisible, setDecorModalVisible] = useState(false);
  const [decorModalTab, setDecorModalTab] = useState<'theme' | 'appearance'>('theme');
  const [newName, setNewName] = useState('');
  const [newEmoji, setNewEmoji] = useState('🐶');
  const [newPersonality, setNewPersonality] = useState('다정한');
  const [selectedStylePreset, setSelectedStylePreset] = useState<PetmongStylePreset>('cozy_creature');

  const setCreateModalVisible = (val: boolean) => {
    if (val) setDecorModalTab('appearance');
    setDecorModalVisible(val);
  };
  const setThemeModalVisible = (val: boolean) => {
    if (val) setDecorModalTab('theme');
    setDecorModalVisible(val);
  };

  // Secret Whisper States (반려몽 비밀 귓속말 & 편지 배달부)
  const [whispers, setWhispers] = useState<WhisperItem[]>([]);
  const [whisperWriteModalVisible, setWhisperWriteModalVisible] = useState(false);
  const [whisperReadModalVisible, setWhisperReadModalVisible] = useState(false);
  const [activeWhisperToRead, setActiveWhisperToRead] = useState<WhisperItem | null>(null);
  const [whisperTargetUser, setWhisperTargetUser] = useState<FamilyMember | UserProfile | null>(null);
  const [whisperMessage, setWhisperMessage] = useState('');
  const [isSendingWhisper, setIsSendingWhisper] = useState(false);
  const [dailyWhisperSendExpCount, setDailyWhisperSendExpCount] = useState(0);
  const [dailyWhisperReadExpCount, setDailyWhisperReadExpCount] = useState(0);

  const todayDateStr = useMemo(() => new Date().toISOString().split('T')[0], []);
  const todayStartIso = useMemo(() => `${todayDateStr}T00:00:00.000Z`, [todayDateStr]);

  const refreshWhisperExpCounts = useCallback(async () => {
    if (!currentUserProfile?.id || !familyId) return;
    try {
      const sendPrefix = `WHISPER_SEND:${currentUserProfile.id}:${todayDateStr}`;
      const readPrefix = `WHISPER_READ:${currentUserProfile.id}:${todayDateStr}`;
      const { data, error } = await supabase
        .from('petmong_activities')
        .select('action_type')
        .eq('family_id', familyId)
        .gte('created_at', todayStartIso);

      if (!error && Array.isArray(data)) {
        const sendCount = data.filter((d) => (d.action_type || '').startsWith(sendPrefix)).length;
        const readCount = data.filter((d) => (d.action_type || '').startsWith(readPrefix)).length;
        setDailyWhisperSendExpCount(sendCount);
        setDailyWhisperReadExpCount(readCount);
      }
    } catch (e) {
      console.warn('Failed to query petmong_activities for whisper exp counts:', e);
    }
  }, [currentUserProfile?.id, familyId, todayDateStr, todayStartIso]);

  useEffect(() => {
    refreshWhisperExpCounts();
  }, [refreshWhisperExpCounts]);

  const unreadWhispers = (whispers || []).filter(
    (w) => w.to_user_id === currentUserProfile?.id && !w.is_read
  );

  // Level Up & 4-Stage Evolution Milestone Modal States
  const [levelUpModalVisible, setLevelUpModalVisible] = useState(false);
  const [levelUpInfo, setLevelUpInfo] = useState({ name: '', level: 1 });
  const [evolutionModalVisible, setEvolutionModalVisible] = useState(false);
  const [evolutionData, setEvolutionData] = useState<EvolutionData | null>(null);
  const prevLevelRef = useRef(myCharacter?.level || 1);
  const hasInitializedLevelRef = useRef(false);

  const handleCloseEvolutionModal = () => {
    if (evolutionData?.stage?.stage && myCharacter?.id) {
      AsyncStorage.setItem(
        `@famlink_celebrated_stage_${myCharacter.id}_${evolutionData.stage.stage}`,
        'true'
      ).catch(() => {});
    }
    setEvolutionModalVisible(false);
  };

  // Family Petmong Book / Roster Modal State
  const [familyBookModalVisible, setFamilyBookModalVisible] = useState(false);
  const [growthBookTargetChar, setGrowthBookTargetChar] = useState<PetmongCharacter | null>(null);
  const [growthBookInitialTab, setGrowthBookInitialTab] = useState('growth');

  // Family Room Theme States
  const [familyRoomTheme, setFamilyRoomTheme] = useState('cottage');
  const activeRoomTheme = familyRoomTheme || 'cottage';
  const floatAnim = useRef(new Animated.Value(0)).current;

  // 1가족 1공동 반려몽
  const familyPetmong =
    petmongCharacters && petmongCharacters.length > 0 ? petmongCharacters[0] : myCharacter;
  const displayedCharacter = familyPetmong;
  const displayedOwner = currentUserProfile;

  // Current evolution stage image resolution (with baseSignature auto-invalidation)
  const currentCharStageNum = getEvolutionStage(displayedCharacter?.level || 1).stage;
  const [activeStageImageUrl, setActiveStageImageUrl] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    if (displayedCharacter?.id && displayedCharacter?.image_url) {
      setActiveStageImageUrl(displayedCharacter.image_url);
      getPetmongStageImages(displayedCharacter.id, displayedCharacter.image_url)
        .then((stages) => {
          if (!isMounted) return;
          if (stages && stages[currentCharStageNum]) {
            setActiveStageImageUrl(stages[currentCharStageNum]);
          } else if (stages && stages[1]) {
            setActiveStageImageUrl(stages[1]);
          } else {
            setActiveStageImageUrl(displayedCharacter.image_url || null);
          }
        })
        .catch(() => {
          if (isMounted) setActiveStageImageUrl(displayedCharacter.image_url || null);
        });
    } else {
      setActiveStageImageUrl(null);
    }
    return () => {
      isMounted = false;
    };
  }, [
    displayedCharacter?.id,
    displayedCharacter?.level,
    displayedCharacter?.image_url,
    currentCharStageNum,
  ]);

  // Background Pre-Generation of Missing Stages for Family Shared Petmong
  useEffect(() => {
    const targetChar = displayedCharacter || myCharacter;
    if (targetChar?.id && targetChar?.image_url) {
      getPetmongStageImages(targetChar.id, targetChar.image_url)
        .then((stages) => {
          if (!stages[1]) {
            savePetmongStageImage(targetChar.id as string, 1, targetChar.image_url as string);
          }
          if (!stages[2] || !stages[3] || !stages[4]) {
            startBackgroundStagePreGeneration(targetChar, (stg, url) => {
              if (stg === currentCharStageNum) {
                setActiveStageImageUrl(url);
              }
            });
          }
        })
        .catch(() => {});
    }
  }, [
    displayedCharacter?.id,
    displayedCharacter?.image_url,
    myCharacter?.id,
    myCharacter?.image_url,
    currentCharStageNum,
  ]);

  // Real-time Petmong Game Vitals
  const [localPetVitals, setLocalPetVitals] = useState({
    hunger: 80,
    happiness: 85,
    cleanliness: 90,
    energy: 95,
  });

  const activeVitals = propPetVitals || localPetVitals;
  const activeCharId: string =
    displayedCharacter?.id ||
    currentUserProfile?.id ||
    (typeof currentUser === 'string' ? currentUser : '') ||
    'default-pet';

  useEffect(() => {
    if (!activeCharId || propPetVitals) return;
    AsyncStorage.getItem(`@famlink_game_vitals_${activeCharId}`)
      .then((res) => {
        if (res) {
          try {
            setLocalPetVitals(JSON.parse(res));
          } catch (e) {}
        }
      })
      .catch(() => {});
  }, [activeCharId, propPetVitals]);

  const handleUpdateVitals = (updater: any) => {
    if (propOnUpdateVitals) {
      propOnUpdateVitals(updater);
    } else {
      setLocalPetVitals((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
        if (activeCharId) {
          AsyncStorage.setItem(`@famlink_game_vitals_${activeCharId}`, JSON.stringify(next)).catch(
            () => {}
          );
        }
        return next;
      });
    }
  };

  const handleGameGainExp = (amount = 5) => {
    if (!displayedCharacter) return;
    if (onAwardExp && displayedCharacter.user_id) {
      onAwardExp(displayedCharacter.user_id, amount, '반려몽 게임 케어');
    } else {
      setMyCharacter((prev) => {
        if (!prev) return prev;
        let newExp = (prev.exp || 0) + amount;
        let newLevel = prev.level || 1;
        let reqExp = getRequiredExpForLevel(newLevel);
        while (newExp >= reqExp) {
          newExp -= reqExp;
          newLevel += 1;
          reqExp = getRequiredExpForLevel(newLevel);
          setLevelUpInfo({ name: prev.name, level: newLevel });
          setLevelUpModalVisible(true);
        }
        return { ...prev, exp: newExp, level: newLevel };
      });
    }
  };

  const handleGameCareAction = (actionType = 'CARE') => {
    if (familyId && familyPetmong?.id && currentUserProfile?.id) {
      try {
        supabase
          .from('petmong_activities')
          .insert({
            family_id: familyId,
            actor_id: familyPetmong.id,
            action_type: `CARE:${actionType}:${currentUserProfile.id}`,
          })
          .then(
            () => {},
            (e) => console.warn('Activity log error:', e)
          );
      } catch (e) {
        console.warn('Activity log error:', e);
      }
    }
  };

  useEffect(() => {
    if (familyId) {
      if (petmongCharacters && petmongCharacters.length > 0) {
        setMyCharacter(petmongCharacters[0]);
        setCreateModalVisible(false);
      } else {
        setMyCharacter(null);
      }
    }
  }, [familyId, petmongCharacters]);

  // -------------------------------------------------------------
  // 반려친구 비밀 귓속말 & 감성 편지 배달부 (petmong_whispers)
  // -------------------------------------------------------------
  const fetchWhispers = useCallback(async () => {
    if (!familyId) return;
    const cacheKey = `@famlink_petmong_whispers_${familyId}`;
    try {
      const cached = await AsyncStorage.getItem(cacheKey);
      if (cached) {
        try {
          setWhispers(JSON.parse(cached));
        } catch (_) {}
      }

      const { data, error } = await supabase
        .from('petmong_whispers')
        .select('*')
        .eq('family_id', familyId)
        .order('created_at', { ascending: false });

      if (!error && data) {
        setWhispers(data);
        AsyncStorage.setItem(cacheKey, JSON.stringify(data)).catch(() => {});
      }
    } catch (e: any) {
      console.warn('fetchWhispers note (using local cache):', e?.message || e);
    }
  }, [familyId]);

  useEffect(() => {
    fetchWhispers();
    if (!familyId) return;
    let channel: any = null;
    try {
      channel = supabase
        .channel(`whispers_${familyId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'petmong_whispers',
            filter: `family_id=eq.${familyId}`,
          },
          () => {
            fetchWhispers();
          }
        )
        .subscribe();
    } catch (subErr) {
      console.warn('Whisper realtime subscribe note:', subErr);
    }
    return () => {
      if (channel) supabase.removeChannel(channel);
    };
  }, [familyId, fetchWhispers]);

  const handleSendWhisper = async () => {
    if (!whisperTargetUser) {
      Alert.alert('알림', '귓속말을 전할 가족을 선택해주세요!');
      return;
    }
    if (!whisperMessage.trim()) {
      Alert.alert('알림', '전하고 싶은 따뜻한 한마디를 적어주세요!');
      return;
    }

    try {
      setIsSendingWhisper(true);
      const cacheKey = `@famlink_petmong_whispers_${familyId}`;
      const tempId = 'whisper_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
      const newWhisper: WhisperItem = {
        id: tempId,
        family_id: familyId || undefined,
        from_user_id: currentUserProfile?.id || '',
        to_user_id: whisperTargetUser.id,
        message: whisperMessage.trim(),
        is_read: false,
        created_at: new Date().toISOString(),
      };

      setWhispers((prev) => {
        const next = [newWhisper, ...(prev || [])];
        AsyncStorage.setItem(cacheKey, JSON.stringify(next)).catch(() => {});
        return next;
      });

      try {
        const { data, error } = await supabase
          .from('petmong_whispers')
          .insert({
            family_id: familyId,
            from_user_id: currentUserProfile?.id,
            to_user_id: whisperTargetUser.id,
            message: whisperMessage.trim(),
            is_read: false,
          })
          .select()
          .single();

        if (error) {
          console.error('Supabase petmong_whispers insert error:', error);
          if (error.code === '42501') {
            Alert.alert(
              'Supabase 권한 알림',
              'petmong_whispers 테이블의 RLS 보안 정책으로 인해 저장이 차단되었습니다.\nSupabase SQL Editor에서 최신 가족 단위 RLS 보안 정책(supabase_schema.sql)을 적용해 주세요.'
            );
          }
        } else if (data) {
          setWhispers((prev) => {
            const next = prev.map((w) => (w.id === tempId ? data : w));
            AsyncStorage.setItem(cacheKey, JSON.stringify(next)).catch(() => {});
            return next;
          });
        }
      } catch (dbErr: any) {
        console.warn('Supabase petmong_whispers sync note (using local cache):', dbErr?.message || dbErr);
      }

      const canEarnSendExp = dailyWhisperSendExpCount < MAX_DAILY_WHISPER_SEND_EXP;

      if (canEarnSendExp) {
        const nextSendCount = dailyWhisperSendExpCount + 1;
        setDailyWhisperSendExpCount(nextSendCount);
        const sendKey = `@famlink_whisper_send_exp_${currentUserProfile?.id}_${todayDateStr}`;
        AsyncStorage.setItem(sendKey, String(nextSendCount)).catch(() => {});
      }

      if (canEarnSendExp && familyId && familyPetmong?.id && currentUserProfile?.id) {
        try {
          await supabase.from('petmong_activities').insert({
            family_id: familyId,
            actor_id: familyPetmong.id,
            action_type: `WHISPER_SEND:${currentUserProfile.id}:${todayDateStr}`,
          });
        } catch (actErr) {
          console.warn('Activity log error:', actErr);
        }
      }

      if (canEarnSendExp && onAwardExp && currentUserProfile?.id) {
        onAwardExp(currentUserProfile.id, 5, '반려친구에게 귓속말 맡기기 (+5 EXP)');
      }
      refreshWhisperExpCounts();

      setIsSendingWhisper(false);
      setWhisperWriteModalVisible(false);
      const targetName = whisperTargetUser.name;
      const petName = familyPetmong?.name || '반려친구';
      setWhisperMessage('');
      setWhisperTargetUser(null);

      const sendExpMsg = canEarnSendExp
        ? `\n\n🌱 ${petName}가 편지를 품고 +5 EXP 성장했어요! (오늘 남은 보상: ${MAX_DAILY_WHISPER_SEND_EXP - (dailyWhisperSendExpCount + 1)}회)`
        : `\n\n(오늘의 귓속말 발송 성장 보상 ${MAX_DAILY_WHISPER_SEND_EXP}회를 모두 달성하여 편지만 안전하게 전해집니다 ✨)`;

      Alert.alert(
        `${petName}에게 전달 완료! 💌`,
        `쉿! ${targetName}님이 거실에 들어오시면 ${petName}가 비밀 편지를 살짝 전해드릴게요! 🤫${sendExpMsg}`
      );
    } catch (err) {
      setIsSendingWhisper(false);
      console.error('Send whisper error:', err);
      Alert.alert('전송 안내', '귓속말을 저장하는 중 문제가 발생했습니다. 잠시 후 다시 시도해주세요.');
    }
  };

  const handleConfirmReadWhisper = async (whisper: WhisperItem | null) => {
    if (!whisper?.id) return;
    try {
      const cacheKey = `@famlink_petmong_whispers_${familyId}`;
      setWhispers((prev) => {
        const next = prev.map((w) => (w.id === whisper.id ? { ...w, is_read: true } : w));
        AsyncStorage.setItem(cacheKey, JSON.stringify(next)).catch(() => {});
        return next;
      });

      try {
        await supabase.from('petmong_whispers').update({ is_read: true }).eq('id', whisper.id);
      } catch (dbErr) {
        console.warn('petmong_whispers update sync note:', dbErr);
      }

      const canEarnReadExp = dailyWhisperReadExpCount < MAX_DAILY_WHISPER_READ_EXP;

      if (canEarnReadExp) {
        const nextReadCount = dailyWhisperReadExpCount + 1;
        setDailyWhisperReadExpCount(nextReadCount);
        const readKey = `@famlink_whisper_read_exp_${currentUserProfile?.id}_${todayDateStr}`;
        AsyncStorage.setItem(readKey, String(nextReadCount)).catch(() => {});
      }

      if (canEarnReadExp && onAwardExp && currentUserProfile?.id) {
        onAwardExp(currentUserProfile.id, 10, '비밀 귓속말 확인 & 하트 보내기 (+10 EXP)');
      }

      const sender = familyMembers.find((m) => m.id === whisper.from_user_id);

      if (canEarnReadExp && familyId && familyPetmong?.id && currentUserProfile?.id) {
        try {
          await supabase.from('petmong_activities').insert({
            family_id: familyId,
            actor_id: familyPetmong.id,
            action_type: `WHISPER_READ:${currentUserProfile.id}:${todayDateStr}`,
          });
        } catch (actErr) {
          console.warn('Activity log error:', actErr);
        }
      }
      refreshWhisperExpCounts();

      setWhisperReadModalVisible(false);
      setActiveWhisperToRead(null);

      const petName = familyPetmong?.name || '반려친구';
      const readExpMsg = canEarnReadExp
        ? `\n우리 ${petName}도 사랑을 먹고 +10 EXP 성장했어요! 🌱 (오늘 남은 보상: ${MAX_DAILY_WHISPER_READ_EXP - (dailyWhisperReadExpCount + 1)}회)`
        : `\n(오늘의 귓속말 확인 성장 보상 ${MAX_DAILY_WHISPER_READ_EXP}회를 모두 달성하여 따뜻한 마음만 전해졌습니다 ✨)`;

      Alert.alert(
        '하트 전송 완료! 💖',
        `${sender?.name || '가족'}님에게 감사의 마음이 전해졌습니다!${readExpMsg}`
      );
    } catch (e) {
      console.warn('handleConfirmReadWhisper error:', e);
      setWhisperReadModalVisible(false);
      setActiveWhisperToRead(null);
    }
  };

  const handleReplyWhisper = (whisper: WhisperItem | null) => {
    if (!whisper) return;
    const sender = familyMembers.find((m) => m.id === whisper.from_user_id);
    setWhisperReadModalVisible(false);
    setActiveWhisperToRead(null);
    if (sender) {
      setWhisperTargetUser(sender);
    }
    setWhisperWriteModalVisible(true);
  };

  const effectiveImageUrl = activeStageImageUrl || displayedCharacter?.image_url;

  // -------------------------------------------------------------
  // 4-Stage AI Evolution Trigger & Milestone Observer
  // -------------------------------------------------------------
  const triggerAiEvolution = async (char: any, stage: any) => {
    try {
      let evolvedImageUrl = null;
      try {
        const cachedStages = await getPetmongStageImages(char.id, char.image_url);
        if (!cachedStages[1] && char.image_url) {
          await savePetmongStageImage(char.id, 1, char.image_url);
        }
        if (cachedStages && cachedStages[stage.stage]) {
          evolvedImageUrl = cachedStages[stage.stage];
        }
      } catch (cacheErr) {
        console.warn('Cache check error:', cacheErr);
      }

      if (!evolvedImageUrl) {
        try {
          evolvedImageUrl = await generateStageAiImage(char, stage.stage);
        } catch (genErr) {
          console.error('On-demand stage generation failed:', genErr);
        }
      }

      if (evolvedImageUrl) {
        await supabase
          .from('petmong_characters')
          .update({ image_url: evolvedImageUrl, family_id: familyId })
          .eq('id', char.id);

        setActiveStageImageUrl(evolvedImageUrl);
        setMyCharacter((prev) =>
          prev ? ({ ...prev, image_url: evolvedImageUrl } as PetmongCharacter) : null
        );
        if (setPetmongCharacters) {
          setPetmongCharacters((prev: any[]) =>
            prev.map((c) => (c.id === char.id ? { ...c, image_url: evolvedImageUrl } : c))
          );
        }
        setEvolutionData((prev) =>
          prev ? { ...prev, isAiEvolving: false, newImageUrl: evolvedImageUrl } : null
        );
      } else {
        setEvolutionData((prev) => (prev ? { ...prev, isAiEvolving: false } : null));
      }
    } catch (err) {
      console.log('AI Evolution note (graceful fallback):', err);
      setEvolutionData((prev) => (prev ? { ...prev, isAiEvolving: false } : null));
    }
  };

  useEffect(() => {
    if (!myCharacter?.level || !myCharacter?.id) return;

    if (!hasInitializedLevelRef.current) {
      hasInitializedLevelRef.current = true;
      prevLevelRef.current = myCharacter.level;
      return;
    }

    const oldLevel = prevLevelRef.current;
    const newLevel = myCharacter.level;
    prevLevelRef.current = newLevel;

    if (newLevel > oldLevel && isMilestoneLevel(newLevel)) {
      const stage = getEvolutionStage(newLevel);
      const celebrationKey = `@famlink_celebrated_stage_${myCharacter.id}_${stage.stage}`;

      AsyncStorage.getItem(celebrationKey)
        .then((celebrated) => {
          if (celebrated === 'true') return;
          AsyncStorage.setItem(celebrationKey, 'true').catch(() => {});

          setEvolutionData({
            character: myCharacter,
            stage,
            previousLevel: oldLevel,
            previousImageUrl: myCharacter.image_url,
            newLevel,
            isAiEvolving: !!myCharacter.image_url,
            newImageUrl: null,
          });
          setEvolutionModalVisible(true);

          if (myCharacter.image_url) {
            triggerAiEvolution(myCharacter, stage);
          } else if (myCharacter.emoji) {
            const newEmojiEvolved = getEvolvedEmoji(myCharacter.emoji, newLevel);
            if (newEmojiEvolved !== myCharacter.emoji) {
              (supabase
                .from('petmong_characters')
                .update({ emoji: newEmojiEvolved, family_id: familyId })
                .eq('id', myCharacter.id) as any)
                .then(() => {
                  setMyCharacter((prev) =>
                    prev ? ({ ...prev, emoji: newEmojiEvolved } as PetmongCharacter) : null
                  );
                  if (setPetmongCharacters) {
                    setPetmongCharacters((prev: any[]) =>
                      prev.map((c) =>
                        c.id === myCharacter.id ? { ...c, emoji: newEmojiEvolved } : c
                      )
                    );
                  }
                })
                .catch(() => {});
            }
          }
        })
        .catch(() => {});
    }
  }, [myCharacter?.id, myCharacter?.level]);

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, { toValue: -3, duration: 1800, useNativeDriver: USE_NATIVE_DRIVER }),
        Animated.timing(floatAnim, { toValue: 0, duration: 1800, useNativeDriver: USE_NATIVE_DRIVER }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [floatAnim]);

  // -------------------------------------------------------------
  // Family Room Theme Sync (DB + Realtime)
  // -------------------------------------------------------------
  useEffect(() => {
    if (!currentUserProfile?.id || !familyId) return;
    (supabase
      .from('petmong_activities')
      .select('action_type, created_at')
      .eq('family_id', familyId)
      .ilike('action_type', 'ROOM_THEME_UPDATE:%')
      .order('created_at', { ascending: true }) as any)
      .then(({ data, error }: any) => {
        if (data && !error && data.length > 0) {
          const lastRow = data[data.length - 1];
          const parts = lastRow.action_type.split(':');
          if (parts.length >= 3) {
            const tId = parts[2];
            if (ROOM_THEMES.some((t) => t.id === tId)) {
              setFamilyRoomTheme(tId);
            }
          }
        }
      })
      .catch((err: any) => console.log('Error fetching DB room themes:', err));
  }, [currentUserProfile?.id, myCharacter?.id, familyId, familyMembers.length]);

  useEffect(() => {
    if (!familyId) return;
    const themeChannel = supabase
      .channel(`realtime-room-themes-${familyId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'petmong_activities',
          filter: `family_id=eq.${familyId}`,
        },
        (payload: any) => {
          const actionType = payload.new?.action_type || '';
          if (actionType.startsWith('ROOM_THEME_UPDATE:')) {
            const parts = actionType.split(':');
            if (parts.length >= 3) {
              const tId = parts[2];
              if (ROOM_THEMES.some((t) => t.id === tId)) {
                setFamilyRoomTheme(tId);
                AsyncStorage.setItem(`PETMONG_FAMILY_ROOM_THEME_${familyId}`, tId).catch(() => {});
              }
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(themeChannel);
    };
  }, [familyId]);

  const handleSelectTheme = (themeId: string) => {
    setFamilyRoomTheme(themeId);
    setThemeModalVisible(false);

    if (familyId) {
      AsyncStorage.setItem(`PETMONG_FAMILY_ROOM_THEME_${familyId}`, themeId).catch(() => {});
      const petId = familyPetmong?.id || '00000000-0000-0000-0000-000000000000';
      (supabase
        .from('petmong_activities')
        .insert({
          family_id: familyId,
          actor_id: petId,
          target_id: petId,
          action_type: `ROOM_THEME_UPDATE:${familyId}:${themeId}`,
        }) as any)
        .then(() => {})
        .catch((err: any) => console.log('Error syncing room theme to DB:', err));
    }
  };

  // -------------------------------------------------------------
  // 단일 공통 반려몽 생성 / 환생(외형 변경) 영속화 헬퍼
  // (AI 사진 환생 · AI 실패 기본 외형 환생 · 이모지 환생 3개 경로 통합)
  // -------------------------------------------------------------
  const persistPetmongAppearance = async (params: {
    name: string;
    emoji: string;
    imageUrl: string | null;
    personality: string;
    stylePreset?: PetmongStylePreset;
    includeStylePreset?: boolean;
    successTitle: string;
    successMessage: string;
  }): Promise<boolean> => {
    const isModifying = Boolean(familyPetmong?.id);
    const canPersistRemotely =
      isSupabaseReady &&
      isValidUuid(familyId) &&
      isValidUuid(currentUserProfile?.id) &&
      (!isModifying || isValidUuid(familyPetmong?.id));

    if (isModifying && familyPetmong?.id) {
      const mergedVitals = params.includeStylePreset
        ? {
            ...((familyPetmong as any)?.vitals || {
              hunger: 80,
              happiness: 85,
              cleanliness: 90,
              energy: 95,
            }),
            style_preset: params.stylePreset,
          }
        : undefined;

      const updateData: any = {
        name: params.name,
        emoji: params.emoji,
        image_url: params.imageUrl,
        personality: params.personality,
        level: 1,
        exp: 0,
        family_id: familyId,
        ...(params.includeStylePreset
          ? { style_preset: params.stylePreset, vitals: mergedVitals }
          : {}),
      };

      // 1) 동시 환생/무료 외형 변경 Race Condition 차단: 원자적 500P 선차감 후 DB 반영
      let deducted500 = false;
      if (onDeductPoints) {
        const deductRes = await Promise.resolve(onDeductPoints(500, '반려몽 외형 변경/환생'));
        if (deductRes === false) {
          setIsGenerating(false);
          return false;
        }
        deducted500 = true;
      }

      let updatedChar: any = null;
      if (!canPersistRemotely) {
        updatedChar = {
          ...familyPetmong,
          ...updateData,
        };
      } else {
        let updateError: any = null;
        try {
          const res = await supabase
            .from('petmong_characters')
            .update(updateData)
            .eq('id', familyPetmong.id)
            .select()
            .single();
          updatedChar = res.data;
          updateError = res.error;

          if (
            updateError &&
            (updateError.message?.includes('style_preset') || (updateError as any).code === 'PGRST204')
          ) {
            delete updateData.style_preset;
            const retry = await supabase
              .from('petmong_characters')
              .update(updateData)
              .eq('id', familyPetmong.id)
              .select()
              .single();
            updatedChar = retry.data;
            updateError = retry.error;
          }

          if (updateError) throw updateError;
        } catch (persistErr) {
          // DB 외형 저장 실패 시 선차감한 500P 자동 환급 (보상 트랜잭션)
          if (deducted500 && onAwardPoints) {
            await Promise.resolve(
              onAwardPoints(500, '반려몽 외형 변경 실패 포인트 자동 환급')
            ).catch(() => {});
          }
          throw persistErr;
        }
      }
      if (updatedChar && params.stylePreset) updatedChar.style_preset = params.stylePreset;

      if (canPersistRemotely && currentUserProfile?.id && familyId) {
        try {
          await supabase.from('petmong_activities').insert({
            family_id: familyId,
            actor_id: familyPetmong.id,
            action_type: `REINCARNATION:${currentUserProfile.id}:${params.emoji}`,
          });
        } catch (actErr) {
          console.warn('Activity log error:', actErr);
        }
      }

      // 기존 스테이지 캐시 완전 초기화 + 새 이미지일 경우 Stage 1 및 시그니처 저장
      if (updatedChar?.id) {
        await resetPetmongStageImages(updatedChar.id);
        if (updatedChar.image_url) {
          await savePetmongMeta(updatedChar.id, {
            baseSignature: computeImageSignature(updatedChar.image_url),
            stylePreset: params.stylePreset,
          });
          await savePetmongStageImage(updatedChar.id, 1, updatedChar.image_url);
        }
      }

      setIsGenerating(false);
      setMyCharacter(updatedChar);
      setGrowthBookTargetChar(updatedChar);
      setActiveStageImageUrl(updatedChar?.image_url || null);
      setCreateModalVisible(false);
      if (setPetmongCharacters) {
        setPetmongCharacters((prev: any[]) =>
          prev.map((c) => (c.id === updatedChar.id ? updatedChar : c))
        );
      }

      Alert.alert(params.successTitle, params.successMessage);

      if (updatedChar?.id && updatedChar?.image_url) {
        startBackgroundStagePreGeneration(
          updatedChar,
          (stage) => {
            console.log(`[Stage Pre-Gen] Stage ${stage} completed for ${updatedChar.name}`);
          },
          true
        );
      }
      return true;
    }

    // 신규 최초 입주 (무료)
    if (!currentUserProfile?.id || !familyId) {
      Alert.alert(
        '프로필 확인 필요',
        '가족 프로필 정보를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.'
      );
      return false;
    }
    const initialVitals = params.includeStylePreset
      ? {
          hunger: 80,
          happiness: 85,
          cleanliness: 90,
          energy: 95,
          style_preset: params.stylePreset,
        }
      : undefined;

    const newCharData: any = {
      user_id: currentUserProfile.id,
      family_id: familyId,
      name: params.name,
      emoji: params.emoji,
      image_url: params.imageUrl,
      personality: params.personality,
      level: 1,
      exp: 0,
      ...(params.includeStylePreset
        ? { style_preset: params.stylePreset, vitals: initialVitals }
        : {}),
    };

    let insertedChar: any = null;
    if (!canPersistRemotely) {
      insertedChar = {
        ...newCharData,
        id: `local-petmong-${Date.now()}`,
        created_at: new Date().toISOString(),
      };
    } else {
      let { data: remoteChar, error: insertError } = await supabase
        .from('petmong_characters')
        .insert(newCharData)
        .select()
        .single();

      if (
        insertError &&
        (insertError.message?.includes('style_preset') || (insertError as any).code === 'PGRST204')
      ) {
        delete newCharData.style_preset;
        const retry = await supabase
          .from('petmong_characters')
          .insert(newCharData)
          .select()
          .single();
        remoteChar = retry.data;
        insertError = retry.error;
      }

      if (insertError) throw insertError;
      insertedChar = remoteChar;
    }
    if (insertedChar && params.stylePreset) insertedChar.style_preset = params.stylePreset;

    if (insertedChar?.id && insertedChar?.image_url) {
      await resetPetmongStageImages(insertedChar.id);
      await savePetmongMeta(insertedChar.id, {
        baseSignature: computeImageSignature(insertedChar.image_url),
        stylePreset: params.stylePreset,
      });
      await savePetmongStageImage(insertedChar.id, 1, insertedChar.image_url);
    }

    setIsGenerating(false);
    setMyCharacter(insertedChar);
    setActiveStageImageUrl(insertedChar?.image_url || null);
    setCreateModalVisible(false);
    if (setPetmongCharacters) {
      setPetmongCharacters((prev: any[]) => [...prev, insertedChar]);
    }
    Alert.alert(params.successTitle, params.successMessage);

    if (insertedChar?.id && insertedChar?.image_url) {
      startBackgroundStagePreGeneration(
        insertedChar,
        (stage) => {
          console.log(`[Stage Pre-Gen] Stage ${stage} completed for ${insertedChar.name}`);
        },
        true
      );
    }
    return true;
  };

  // Handle AI Character Creation & Reincarnation
  const handlePickImageAndCreate = async () => {
    if (!newName.trim()) {
      Alert.alert('알림', '반려몽의 이름을 지어주세요!');
      return;
    }

    const isModifying = !!familyPetmong?.id;
    if (isModifying && (points || 0) < 500) {
      Alert.alert(
        '포인트 부족',
        `반려몽 외형 변경에는 500 P가 필요합니다.\n현재 가족 보유 포인트: ${points || 0} P`
      );
      return;
    }

    const executePickImage = async () => {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permissionResult.granted === false) {
        Alert.alert('권한 필요', '사진첩 접근 권한이 필요합니다.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.5,
        base64: true,
      });

      if (!result.canceled && result.assets[0].base64) {
        let shouldPromptFallback = false;
        let detailedError: string | null = null;
        setGeneratingMode('ai');
        setIsGenerating(true);
        try {
          const targetStageNum = familyPetmong?.level
            ? familyPetmong.level >= 20
              ? 4
              : familyPetmong.level >= 10
              ? 3
              : familyPetmong.level >= 5
              ? 2
              : 1
            : 1;

          const aiResult = await generatePetmongMascotFromPhoto({
            base64Photo: result.assets[0].base64,
            personality: newPersonality,
            targetStageNum,
            stylePreset: selectedStylePreset,
          });

          let generatedImageUrl = aiResult.generatedImageUrl;
          detailedError = aiResult.detailedError;
          const detectedColor = aiResult.detectedColor;
          const detectedSpecies = aiResult.detectedSpecies;

          if (!generatedImageUrl) {
            generatedImageUrl = createPetmongSvg(
              targetStageNum,
              detectedColor,
              newPersonality,
              detectedSpecies
            );
          }

          if (generatedImageUrl) {
            try {
              generatedImageUrl = await makeBackgroundTransparentOnDevice(generatedImageUrl);
            } catch (transErr) {
              console.warn('[InteriorScreen] Transparency processing failed:', transErr);
            }
            const matchedEmoji =
              (detectedSpecies && SPECIES_EMOJI_MAP[detectedSpecies]) || newEmoji || '🐶';
            await persistPetmongAppearance({
              name: newName.trim(),
              emoji: matchedEmoji,
              imageUrl: generatedImageUrl,
              personality: newPersonality,
              stylePreset: selectedStylePreset,
              includeStylePreset: true,
              successTitle: isModifying ? '외형 환생 완료! ✨' : '탄생 완료! 🎉',
              successMessage: isModifying
                ? `500 P를 사용하여 ${withKoreanParticle(newName.trim(), '이/가')} 새로운 외형으로 환생했습니다! 1단계 아기몽부터 새로운 성장이 시작됩니다 🌱`
                : '나를 똑닮은 귀여운 우리 가족 수호 반려몽이 부화했어요!',
            });
            return;
          }

          shouldPromptFallback = true;
        } catch (insertErr) {
          console.error('Database save error:', insertErr);
          Alert.alert('오류', '반려몽 저장에 실패했습니다.');
          return;
        } finally {
          setIsGenerating(false);
          setGeneratingMode('idle');
        }

        if (!shouldPromptFallback) return;

        // AI Generation failed fallback prompt
        const isLeakedOrAuth =
          detailedError &&
          (detailedError.includes('leaked') ||
            detailedError.includes('PERMISSION_DENIED') ||
            detailedError.includes('API key') ||
            detailedError.includes('403') ||
            detailedError.includes('401'));

        Alert.alert(
          isLeakedOrAuth ? 'AI API 키 확인 필요' : '반려몽 외형 생성 실패',
          isLeakedOrAuth
            ? 'Google Gemini API 키가 차단되었거나 등록되지 않았습니다.\n(.env 파일에 EXPO_PUBLIC_GEMINI_API_KEY 설정 필요)\n\n기본 귀여운 아기몽 외형으로 적용하시겠습니까?'
            : 'AI 이미지 생성 서버 응답이 원활하지 않습니다.\n기본 귀여운 아기몽 외형으로 적용하시겠습니까?',
          [
            { text: '취소', style: 'cancel' },
            {
              text: isModifying ? '기본 외형으로 변경' : '기본 몽이로 부화 🐣',
              onPress: async () => {
                setGeneratingMode('emoji');
                setIsGenerating(true);
                try {
                  await persistPetmongAppearance({
                    name: newName.trim(),
                    emoji: '🐣',
                    imageUrl: null,
                    personality: newPersonality,
                    successTitle: isModifying ? '외형 환생 완료! ✨' : '탄생 완료! 🎉',
                    successMessage: isModifying
                      ? '기본 아기몽 외형으로 환생했습니다! 1단계 아기몽부터 새롭게 성장합니다 🌱'
                      : '귀여운 아기몽이 부화했어요!',
                  });
                } catch (e) {
                  Alert.alert('오류', '반려몽 생성에 실패했습니다.');
                } finally {
                  setIsGenerating(false);
                  setGeneratingMode('idle');
                }
              },
            },
          ]
        );
      }
    };

    if (isModifying) {
      Alert.alert(
        '반려몽 외형 환생 (500 P)',
        `500 P를 사용하여 새로운 사진으로 외형을 환생시키겠습니까?\n\n※ 환생 시 레벨과 경험치는 1단계 아기몽(Lv.1, EXP 0)으로 초기화되어 처음부터 새롭게 성장합니다.`,
        [
          { text: '취소', style: 'cancel' },
          { text: '사진 선택하고 환생하기', onPress: () => executePickImage() },
        ]
      );
      return;
    }

    executePickImage();
  };

  // Handle Instant Emoji Character Creation & Reincarnation
  const handleCreateWithEmoji = async () => {
    if (!newName.trim()) {
      Alert.alert('알림', '반려몽의 이름을 지어주세요!');
      return;
    }

    const isModifying = !!familyPetmong?.id;
    if (isModifying && (points || 0) < 500) {
      Alert.alert(
        '포인트 부족',
        `반려몽 외형 변경에는 500 P가 필요합니다.\n현재 가족 보유 포인트: ${points || 0} P`
      );
      return;
    }

    const executeEmojiChange = async () => {
      setGeneratingMode('emoji');
      setIsGenerating(true);
      try {
        await persistPetmongAppearance({
          name: newName.trim(),
          emoji: newEmoji || '🐶',
          imageUrl: null,
          personality: newPersonality,
          successTitle: isModifying ? '외형 환생 완료! ✨' : '탄생 완료! 🎉',
          successMessage: isModifying
            ? `500 P를 사용하여 ${withKoreanParticle(newName.trim(), '이의/의')} 외형이 새롭게 환생했습니다! 1단계 아기몽부터 새롭게 성장합니다 🌱`
            : `${withKoreanParticle(newName.trim(), '이/가')} 우리 집에 입주했습니다!`,
        });
      } catch (err) {
        console.error('Emoji character creation error:', err);
        Alert.alert('오류 발생', '반려몽 생성에 실패했습니다. 다시 시도해주세요.');
      } finally {
        setIsGenerating(false);
        setGeneratingMode('idle');
      }
    };

    if (isModifying) {
      Alert.alert(
        '반려몽 외형 환생 (500 P)',
        `500 P를 사용하여 ${newEmoji || '새로운'} 모습으로 외형을 환생시키겠습니까?\n\n※ 환생 시 레벨과 경험치는 1단계 아기몽(Lv.1, EXP 0)으로 초기화되어 처음부터 새롭게 성장합니다.`,
        [
          { text: '취소', style: 'cancel' },
          { text: '환생하기', onPress: () => executeEmojiChange() },
        ]
      );
      return;
    }

    executeEmojiChange();
  };

  return (
    <View style={styles.fullscreenContainer}>
      {/* Fullscreen High-Resolution Room Background Image */}
      <ExpoImage
        source={ROOM_BACKGROUNDS[activeRoomTheme] || ROOM_BACKGROUNDS.cottage}
        style={styles.fullscreenBg}
        contentFit="cover"
        transition={0}
        priority="high"
        cachePolicy="memory-disk"
      />

      {/* Top Floating Glass Header (우리 가족 거실) */}
      <View style={styles.topFloatingHeader}>
        <View style={styles.familyRoomBadgeContainer}>
          {familyPetmong ? (
            <TouchableOpacity
              style={styles.familyPetmongPill}
              onPress={() => {
                setGrowthBookTargetChar(displayedCharacter || myCharacter);
                setGrowthBookInitialTab('growth');
                setFamilyBookModalVisible(true);
              }}
              activeOpacity={0.75}
            >
              <Text style={{ fontSize: 13, marginRight: 4 }}>
                {familyPetmong.emoji || '🐾'}
              </Text>
              <Text
                style={styles.familyPetmongPillText}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {familyPetmong.name}
              </Text>
              <View style={styles.petLevelTag}>
                <Text style={styles.petLevelTagText}>Lv.{familyPetmong.level || 1}</Text>
              </View>
              <BookOpen size={12} color="#E11D48" style={{ marginLeft: 5 }} />
            </TouchableOpacity>
          ) : (
            <View style={styles.familyPetmongPill}>
              <Text style={{ fontSize: 13, marginRight: 4 }}>🏡</Text>
              <Text style={styles.familyPetmongPillText}>우리 가족 거실</Text>
            </View>
          )}
        </View>

        {/* Top Right Action Icons (거실 테마, 외형 변경) */}
        <View style={styles.topActionsRow}>
          <TouchableOpacity
            style={[styles.topActionIconBtn, styles.topActionIconBtnPurple]}
            onPress={() => {
              setDecorModalTab('theme');
              setDecorModalVisible(true);
            }}
            activeOpacity={0.8}
          >
            <Palette size={14} color="#7C3AED" />
            <Text style={[styles.topActionBtnText, { color: '#7C3AED' }]}>거실 테마</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.topActionIconBtn, styles.topActionIconBtnCoral]}
            onPress={() => {
              if (displayedCharacter) {
                setNewName(displayedCharacter.name || '');
                setNewPersonality(displayedCharacter.personality || '다정한');
                setNewEmoji(displayedCharacter.emoji || '🐶');
              }
              setDecorModalTab('appearance');
              setDecorModalVisible(true);
            }}
            activeOpacity={0.8}
          >
            <Sparkles size={14} color="#FF6B47" />
            <Text style={[styles.topActionBtnText, { color: '#FF6B47' }]}>
              {displayedCharacter ? '외형 변경 (500P)' : '새로 만들기'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Fullscreen Interactive Room Game Engine */}
      {displayedCharacter ? (
        <PetmongGameEngine
          character={
            effectiveImageUrl
              ? { ...displayedCharacter, image_url: effectiveImageUrl }
              : displayedCharacter
          }
          owner={displayedOwner}
          isVisiting={false}
          visitorCharacter={myCharacter}
          theme={activeRoomTheme}
          insets={insets}
          vitals={activeVitals}
          onUpdateVitals={handleUpdateVitals}
          onGainExp={handleGameGainExp}
          onAwardPoints={onAwardPoints}
          onCareAction={handleGameCareAction}
          onOpenGrowthBook={() => {
            setGrowthBookTargetChar(displayedCharacter || myCharacter);
            setGrowthBookInitialTab('growth');
            setFamilyBookModalVisible(true);
          }}
          unreadWhispers={unreadWhispers}
          onOpenWhisper={(w) => {
            setActiveWhisperToRead(w);
            setWhisperReadModalVisible(true);
          }}
          onOpenWriteWhisper={() => {
            setWhisperWriteModalVisible(true);
          }}
          messages={messages}
          smallTalkState={smallTalkState}
          onNavigateScreen={onNavigateScreen}
        />
      ) : isPetmongLoading ? (
        <View style={styles.fullscreenOverlayCanvas} pointerEvents="box-none">
          <View style={styles.createPromptBanner}>
            <Text style={styles.createPromptTitle}>반려몽 거실을 불러오는 중... 🏡</Text>
            <Text style={styles.createPromptSub}>
              우리 가족의 수호 반려몽을 거실로 모시고 있어요. 잠시만 기다려 주세요!
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.fullscreenOverlayCanvas} pointerEvents="box-none">
          <View style={styles.createPromptBanner}>
            <Text style={styles.createPromptTitle}>아늑한 우리 가족의 거실 🏡</Text>
            <Text style={styles.createPromptSub}>
              온 가족이 함께 돌보고 키워나갈 우리 집 대표 AI 수호 반려몽을 입주시켜보세요!
            </Text>
            <TouchableOpacity
              style={styles.createPromptBtn}
              onPress={() => setCreateModalVisible(true)}
              activeOpacity={0.8}
            >
              <Sparkles size={16} color="#FFFFFF" />
              <Text style={styles.createPromptBtnText}>우리 가족 반려몽 태어나기 🐣</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Separated Modals Suite (Decorate/Appearance, Evolution, LevelUp, Whispers) */}
      <InteriorModals
        points={points}
        displayedCharacter={displayedCharacter}
        activeRoomTheme={activeRoomTheme}
        familyMembers={familyMembers}
        currentUserProfile={currentUserProfile}
        decorModalVisible={decorModalVisible}
        setDecorModalVisible={setDecorModalVisible}
        decorModalTab={decorModalTab}
        setDecorModalTab={setDecorModalTab}
        handleSelectTheme={handleSelectTheme}
        newName={newName}
        setNewName={setNewName}
        newPersonality={newPersonality}
        setNewPersonality={setNewPersonality}
        selectedStylePreset={selectedStylePreset}
        setSelectedStylePreset={setSelectedStylePreset}
        newEmoji={newEmoji}
        setNewEmoji={setNewEmoji}
        isGenerating={isGenerating}
        generatingMode={generatingMode}
        handleCreateWithEmoji={handleCreateWithEmoji}
        handlePickImageAndCreate={handlePickImageAndCreate}
        evolutionModalVisible={evolutionModalVisible}
        evolutionData={evolutionData}
        handleCloseEvolutionModal={handleCloseEvolutionModal}
        levelUpModalVisible={levelUpModalVisible}
        setLevelUpModalVisible={setLevelUpModalVisible}
        levelUpInfo={levelUpInfo}
        whisperWriteModalVisible={whisperWriteModalVisible}
        setWhisperWriteModalVisible={setWhisperWriteModalVisible}
        whisperTargetUser={whisperTargetUser}
        setWhisperTargetUser={setWhisperTargetUser}
        whisperMessage={whisperMessage}
        setWhisperMessage={setWhisperMessage}
        isSendingWhisper={isSendingWhisper}
        dailyWhisperSendExpCount={dailyWhisperSendExpCount}
        handleSendWhisper={handleSendWhisper}
        whisperReadModalVisible={whisperReadModalVisible}
        setWhisperReadModalVisible={setWhisperReadModalVisible}
        activeWhisperToRead={activeWhisperToRead}
        dailyWhisperReadExpCount={dailyWhisperReadExpCount}
        handleConfirmReadWhisper={handleConfirmReadWhisper}
        handleReplyWhisper={handleReplyWhisper}
      />

      {/* Petmong Growth & Family Illustrated Book Modal */}
      <PetmongGrowthBookModal
        visible={familyBookModalVisible}
        onClose={() => setFamilyBookModalVisible(false)}
        character={displayedCharacter || myCharacter || growthBookTargetChar}
        allCharacters={petmongCharacters}
        familyMembers={familyMembers}
        currentUserProfile={currentUserProfile}
        initialTab={growthBookInitialTab}
        onSelectCharacter={(char) => {
          setGrowthBookTargetChar(char);
        }}
      />
    </View>
  );
}

export default React.memo(InteriorScreen);
