import { Image as ExpoImage } from 'expo-image';
import { PetmongCharacter, PetmongStylePreset } from '../../types/domain';

export const MAX_DAILY_WHISPER_SEND_EXP = 2; // 하루 귓속말 발송 EXP 보상 최대 2회 (+5 EXP씩)
export const MAX_DAILY_WHISPER_READ_EXP = 2; // 하루 귓속말 확인/하트 EXP 보상 최대 2회 (+10 EXP씩)

// High-Res 3 Sumone-Style Empty Room Shell Backgrounds & Classic Day/Night
export const ROOM_BACKGROUNDS: Record<string, any> = {
  cottage: require('../../assets/petmong/empty_room_cottage.jpg'),
  pastel: require('../../assets/petmong/empty_room_pastel.jpg'),
  midnight: require('../../assets/petmong/empty_room_midnight.jpg'),
  day: require('../../assets/petmong/room_day.jpg'),
  night: require('../../assets/petmong/room_night.jpg'),
};

// Immediate hardware & memory preloader for room backgrounds (iOS SDWebImage / Android Glide / Web)
try {
  Object.values(ROOM_BACKGROUNDS).forEach((src) => {
    if (ExpoImage.prefetch) {
      ExpoImage.prefetch(src);
    }
  });
} catch (e) {}

export const ROOM_THEMES = [
  { id: 'cottage', name: '코티지 원목', emoji: '🏡', desc: '따스한 햇살과 원목 바닥' },
  { id: 'pastel', name: '파스텔 핑크', emoji: '🌸', desc: '사랑스럽고 화사한 핑크 룸' },
  { id: 'midnight', name: '미드나잇 다락방', emoji: '🌌', desc: '신비롭고 아늑한 인디고 밤' },
  { id: 'day', name: '햇살 가득 낮', emoji: '☀️', desc: '싱그럽고 밝은 오후 햇살 룸' },
  { id: 'night', name: '달빛 포근한 밤', emoji: '🌙', desc: '조용하고 감성적인 달밤 룸' },
];

export const PERSONALITY_OPTIONS = ['다정한', '장난꾸러기', '잠꾸러기', '애교쟁이', '호기심많은'];

export const DEFAULT_EMOJI_OPTIONS = ['🐶', '🐱', '🐰', '🐻', '🦊', '🐥', '🐼', '🐨'];

export const SPECIES_EMOJI_MAP: Record<string, string> = {
  canine: '🐶',
  feline: '🐱',
  rabbit: '🐰',
  bear: '🐻',
  bird: '🐥',
  fox: '🦊',
  deer: '🦌',
  rodent: '🐹',
  dragon: '🐲',
  aquatic: '🦭',
};

export interface PetmongStyleItem {
  id: PetmongStylePreset;
  title: string;
  emoji: string;
  tag: string;
  desc: string;
}

export const STYLE_PRESET_OPTIONS: PetmongStyleItem[] = [
  {
    id: 'cozy_creature',
    title: '포근한 동물 요정',
    emoji: '🐾',
    tag: 'Sumone풍 2D',
    desc: '동글동글 사랑스러운 2D 동물 마스코트',
  },
  {
    id: 'chibi_family',
    title: '귀여운 웹툰 인물',
    emoji: '👦',
    tag: '치비 캐리커처',
    desc: '헤어·안경·표정을 쏙 빼닮은 캐릭터',
  },
  {
    id: 'warm_watercolor',
    title: '동화책 수채화',
    emoji: '🎨',
    tag: '따뜻한 감성',
    desc: '색연필과 수채화로 그린 따뜻한 동화 삽화',
  },
  {
    id: 'comic_caricature',
    title: '유쾌한 코미디 카툰',
    emoji: '🤪',
    tag: '익살 명랑 만화',
    desc: '과장된 표정과 재치 있는 짤방 감성',
  },
];

export const PETMONG_DIALOGUES: Record<string, string[]> = {
  다정한: [
    '오늘 하루도 우리 가족 모두 행복했으면 좋겠어요! ❤️',
    '아빠, 엄마, 오늘 많이 고생하셨죠? 토닥토닥 힘내세요!',
    '가족들과 함께 있는 이 방이 세상에서 제일 따뜻해요 ✨',
    '따뜻한 물 한 잔 마시고 잠시 쉬어가는 건 어때요? ☕',
    '우리 가족이 웃을 때 저도 제일 행복해요! 🥰',
    '오늘 하루도 서로 다정하게 안아주는 건 어때요? 🫂',
  ],
  장난꾸러기: [
    '메롱~ 오늘 스몰톡 답변 아직 안 한 사람 손 들어! 😜',
    '심심한데 나랑 방에서 술래잡기 할 가족 누구야?! 🏃',
    '가구 위치 또 맘대로 바꿔놓을까 보다 크큭 😆',
    '오늘 간식은 맛있는 치킨 먹자고 가족들한테 졸라줘! 🍗',
    '방 구석에 내 보물 숨겨놨지롱~ 맞춰봐라 몽!',
    '우다다다! 방 안을 10바퀴 돌고 올게요! 💨',
  ],
  잠꾸러기: [
    '쿠울... 푹신한 가구 위에서 5분만 더 잘래요... zZ 💤',
    '하아암~ 졸린데 배는 고프다 몽... 🥐',
    '세상에서 제일 좋은 건 소파에 누워 뒹굴거리기야...',
    '눈이 솔솔 감겨요... 가족들 모두 좋은 꿈 꿔요 🌙',
    '낮잠 자고 일어나면 머리가 맑아진다몽~ 😴',
    '이불 밖은 너무 위험해 몽... 꼼짝 안 할래!',
  ],
  애교쟁이: [
    '나 쓰다듬어줘서 너무너무 행복해 몽! 꼬리 살랑살랑~ 💕',
    '헤헤, 나만 바라봐줘! 내가 세상에서 제일 귀엽지? 🐾',
    '사랑해요 우리 가족! 뽀뽀 쪽~ 😘',
    '오늘도 가족들 얼굴 보니까 힘이 불끈 솟아나요! ✨',
    '내 곁에 항상 있어줘서 고마워요 몽몽! 💖',
    '안아줘 안아줘! 꼬옥 안아주면 기분이 최고야!',
  ],
  호기심많은: [
    '킁킁, 오늘 저녁엔 무슨 맛있는 냄새가 날까?! 🍲',
    '방에 새로운 가구 또 들여놓으면 안 돼요? 궁금궁금 🌟',
    '오늘 가족들한테 무슨 재미있는 일이 있었을까?! 🧐',
    '저 창문 밖에는 어떤 신나는 모험이 기다리고 있을까? 🎈',
    '새로운 스몰톡 질문이 뭔지 얼른 확인하러 가자 몽!',
    '가족들의 기분 이모지는 오늘 뭘까? 궁금해 몽!',
  ],
  default: [
    '우리 가족 사랑해요! 오늘도 파이팅! 🍀',
    '함께라서 더 행복한 우리 집 FamLink! 🏡',
    '오늘도 나랑 눈 마주쳐줘서 고마워요 ✨',
  ],
};

export interface PetVitals {
  warmth?: number;
  hunger?: number;
  happiness?: number;
  cleanliness?: number;
  energy?: number;
  [key: string]: any;
}

export interface WhisperItem {
  id: string;
  family_id?: string;
  from_user_id: string;
  to_user_id: string;
  message: string;
  is_read: boolean;
  has_heart?: boolean;
  heart_count?: number;
  created_at: string;
  from_user_name?: string;
  to_user_name?: string;
  [key: string]: any;
}

export interface EvolutionData {
  character?: PetmongCharacter;
  stage?: any;
  previousLevel?: number;
  previousImageUrl?: string | null;
  newLevel?: number;
  isAiEvolving?: boolean;
  newImageUrl?: string | null;
}

export const getRandomDialogue = (personality?: string): string => {
  const currentHour = new Date().getHours();
  if (currentHour >= 6 && currentHour < 10) {
    const morningQuotes = [
      '좋은 아침이에요! 오늘도 활기찬 하루 시작해봐요 ☀️',
      '상쾌한 아침 공기~ 오늘 하루도 힘내세요! 🥐',
    ];
    if (Math.random() < 0.35) {
      return morningQuotes[Math.floor(Math.random() * morningQuotes.length)];
    }
  } else if (currentHour >= 22 || currentHour < 5) {
    const nightQuotes = [
      '모두 오늘 하루도 수고 많았어요. 푹 자고 내일 만나요 🌙',
      '별빛이 반짝이는 밤... 좋은 꿈 꾸세요 몽 zZ 💤',
    ];
    if (Math.random() < 0.45) {
      return nightQuotes[Math.floor(Math.random() * nightQuotes.length)];
    }
  }

  const list = (personality && PETMONG_DIALOGUES[personality]) || PETMONG_DIALOGUES.default;
  return list[Math.floor(Math.random() * list.length)];
};
