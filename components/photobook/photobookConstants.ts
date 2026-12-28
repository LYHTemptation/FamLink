/**
 * FamLink Photobook Studio Constants, Presets & Helpers (TypeScript)
 */

export interface StudioTheme {
  id: string;
  name: string;
  desc?: string;
  bg: string;
  text: string;
  accent: string;
  border: string;
  photoTint?: string;
}

export interface VolumeOption {
  id: string;
  title: string;
  label: string;
  period: string;
  desc: string;
}

export interface SpreadDefinition {
  spreadIndex: number;
  leftPage: number;
  rightPage: number;
  category: 'prologue' | 'interview' | 'epilogue' | 'photos' | string;
  title: string;
  monthIndex?: number;
}

export interface InterviewTopicPreset {
  id: string;
  date: string;
  topic: string;
  answers: Record<string, string>;
}

// 4대 출판 지류 에디션 테마 (2×2 그리드 · 실제 A5 인쇄 최적화)
export const STUDIO_THEMES: StudioTheme[] = [
  {
    id: 'storybook',
    name: '미색 그림책',
    desc: '오리지널 미색 종이',
    bg: '#F6F1E4',
    text: '#24221F',
    accent: '#1C1917',
    border: '#E2D9C5',
    photoTint: '#E6DEC9',
  },
  {
    id: 'coral',
    name: '따뜻한 코랄',
    desc: '포근한 봄날 가족집',
    bg: '#FFF5F2',
    text: '#24221F',
    accent: '#D95338',
    border: '#F7DFD6',
    photoTint: '#F4DDD4',
  },
  {
    id: 'olive',
    name: '숲속 올리브',
    desc: '차분한 자연 수필집',
    bg: '#F2F5EE',
    text: '#1F261E',
    accent: '#465E42',
    border: '#D8E0D1',
    photoTint: '#DCE4D5',
  },
  {
    id: 'navy',
    name: '갤러리 블루',
    desc: '선명한 미술관 도록',
    bg: '#F1F5F9',
    text: '#1B2538',
    accent: '#1E3A5F',
    border: '#D6E0EC',
    photoTint: '#DAE3EF',
  },
];

/**
 * 권차 ID('vol-1', 'vol-2', ...)를 표지 배지용 순차 숫자('1', '2', '3', ...)로 변환
 */
export const getVolumeSequenceNumber = (volumeId?: string): string => {
  if (!volumeId) return '1';
  const match = String(volumeId).match(/(\d+)/);
  return match ? match[1] : '1';
};

const WORD_INDEX_STOPWORDS = new Set([
  '오늘', '내일', '어제', '우리', '가족', '정말', '너무', '진짜', '그냥', '조금',
  '많이', '같이', '함께', '항상', '지금', '여기', '저기', '이거', '저거', '그거',
  '무엇', '어디', '언제', '어떻게', '왜요', '있어요', '없어요', '해요', '합니다',
  '좋아요', '고마워요', '사랑해요', '사진', '삭제된', '메시지입니다', '위치공유',
]);

/**
 * 레트로 그림책 15P '우리 가족 낱말 사전'용 주요 단어 자동 추출 (Top 16)
 */
export const extractFamilyWordIndex = (
  messages: Array<{ text?: string }> = [],
  smallTalkTexts: string[] = []
): string[] => {
  const freq = new Map<string, number>();
  const sources: string[] = [
    ...messages.slice(-200).map((m) => (typeof m?.text === 'string' ? m.text : '')),
    ...smallTalkTexts,
  ];

  for (const raw of sources) {
    if (!raw || raw.startsWith('[') || raw.startsWith('http')) continue;
    const tokens = raw.match(/[가-힣]{2,6}/g);
    if (!tokens) continue;
    for (const token of tokens) {
      if (WORD_INDEX_STOPWORDS.has(token)) continue;
      freq.set(token, (freq.get(token) || 0) + 1);
    }
  }

  const ranked = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([word]) => word)
    .slice(0, 16);

  const fallbackDefaults = [
    '엄마', '아빠', '식탁', '집밥', '주말', '산책', '웃음', '여행',
    '응원', '약속', '사진', '기념일', '간식', '이야기', '온기', '집',
  ];

  for (const word of fallbackDefaults) {
    if (ranked.length >= 16) break;
    if (!ranked.includes(word)) ranked.push(word);
  }
  return ranked.slice(0, 16);
};

// 볼륨 선택 옵션 (가족 연대기)
export const VOLUME_OPTIONS: VolumeOption[] = [
  { id: 'vol-1', title: 'Vol. 1', label: '제1권', period: '180일의 기록', desc: '우리 가족 첫 번째 이야기' },
  { id: 'vol-2', title: 'Vol. 2', label: '제2권', period: '360일의 기록', desc: '우리 가족 두 번째 이야기' },
  { id: 'vol-3', title: 'Vol. 3', label: '제3권', period: '540일의 기록', desc: '우리 가족 세 번째 이야기' },
];

export const TOTAL_PHOTOBOOK_PAGES = 24;
export const TOTAL_PHOTOBOOK_SPREADS = 12;
export const PHOTO_SPREAD_MAX_INDEX = 10; // Spread 0~10 (P.2~P.22 우측 사진 페이지 11곳)
export const TOTAL_PHOTOBOOK_PHOTO_SLOTS = 12; // 표지 1장 + 내지 사진 11장 = 총 12장

/**
 * 100% 가족 활동 포인트 실물 도서 교환 토크노믹스 상수
 */
export const PHOTOBOOK_POINT_PRICE = 12000; // 실물 양장본 1권 기본 교환 포인트 (12,000 P)
export const PHOTOBOOK_EXTRA_COPY_POINT = 12000; // 부모님/선물용 추가 1권 교환 포인트 (+12,000 P)

/**
 * 24페이지 (12 양면 스프레드) 구성 명세
 * 150×210mm A5 세로형 (6×8인치) 클래식 양장 단행본
 * - P.1~2: 프롤로그 & 가족 대표 화보
 * - P.3~14: 6개월 월별 스몰톡 인터뷰 & 사진 (12P)
 * - P.15~22: 주간 컬러 챌린지 하이라이트 (8P)
 * - P.23~24: 우리 가족 낱말 사전 & 에필로그 판권지
 */
export const SPREAD_DEFINITIONS: SpreadDefinition[] = [
  { spreadIndex: 0, leftPage: 1, rightPage: 2, category: 'prologue', title: '프롤로그 & 가족 대표 화보' },
  { spreadIndex: 1, leftPage: 3, rightPage: 4, category: 'interview', title: '설레는 첫 속마음 인터뷰', monthIndex: 0 },
  { spreadIndex: 2, leftPage: 5, rightPage: 6, category: 'interview', title: '우리 가족 식탁 인터뷰', monthIndex: 1 },
  { spreadIndex: 3, leftPage: 7, rightPage: 8, category: 'interview', title: '따스한 일상 인터뷰', monthIndex: 2 },
  { spreadIndex: 4, leftPage: 9, rightPage: 10, category: 'interview', title: '소소한 위로와 응원 인터뷰', monthIndex: 3 },
  { spreadIndex: 5, leftPage: 11, rightPage: 12, category: 'interview', title: '감사와 사랑의 고백 인터뷰', monthIndex: 4 },
  { spreadIndex: 6, leftPage: 13, rightPage: 14, category: 'interview', title: '180일 추억 정리 인터뷰', monthIndex: 5 },
  { spreadIndex: 7, leftPage: 15, rightPage: 16, category: 'color_challenge', title: '우리 가족 컬러 챌린지 ①', monthIndex: 6 },
  { spreadIndex: 8, leftPage: 17, rightPage: 18, category: 'color_challenge', title: '우리 가족 컬러 챌린지 ②', monthIndex: 7 },
  { spreadIndex: 9, leftPage: 19, rightPage: 20, category: 'color_challenge', title: '우리 가족 컬러 챌린지 ③', monthIndex: 8 },
  { spreadIndex: 10, leftPage: 21, rightPage: 22, category: 'color_challenge', title: '우리 가족 컬러 챌린지 ④', monthIndex: 9 },
  { spreadIndex: 11, leftPage: 23, rightPage: 24, category: 'epilogue', title: '우리 가족 낱말 사전 & 에필로그 판권지' },
];

// 24P 테마별 대표 인터뷰 · 컬러 추억 질문 세트
export const MONTHLY_INTERVIEW_TOPICS_PRESET: InterviewTopicPreset[][] = [
  [
    { id: '1-1', date: '첫 번째 이야기', topic: '새로운 시작에 우리 가족이 꼭 함께 이루고 싶은 소망은?', answers: {} },
    { id: '1-2', date: '두 번째 이야기', topic: '지친 날 문득 생각나는 우리 집 최애 힐링 음식은?', answers: {} },
    { id: '1-3', date: '세 번째 이야기', topic: '우리 가족에게 가장 힘이 되는 따뜻한 한마디는?', answers: {} },
  ],
  [
    { id: '2-1', date: '첫 번째 이야기', topic: '어린 시절 부모님의 꿈은 무엇이었나요?', answers: {} },
    { id: '2-2', date: '두 번째 이야기', topic: '가장 좋아하는 엄마/아빠의 집밥 요리는?', answers: {} },
    { id: '2-3', date: '세 번째 이야기', topic: '최근 나를 가장 크게 웃게 했던 가족의 모습은?', answers: {} },
  ],
  [
    { id: '3-1', date: '첫 번째 이야기', topic: '날씨 좋은 날 가장 먼저 떠오르는 가족 추억은?', answers: {} },
    { id: '3-2', date: '두 번째 이야기', topic: '우리 가족 각자의 가장 닮고 싶은 장점은?', answers: {} },
    { id: '3-3', date: '세 번째 이야기', topic: '주말에 온 가족이 함께 보고 싶은 인생 영화는?', answers: {} },
  ],
  [
    { id: '4-1', date: '첫 번째 이야기', topic: '힘들고 지칠 때 나를 위로해주는 우리 집만의 안식처는?', answers: {} },
    { id: '4-2', date: '두 번째 이야기', topic: '가족들에게 꼭 추천해주고 싶은 나만의 힐링 곡은?', answers: {} },
    { id: '4-3', date: '세 번째 이야기', topic: '비 오는 날 함께 먹고 싶은 가족 간식은?', answers: {} },
  ],
  [
    { id: '5-1', date: '첫 번째 이야기', topic: '우리 가족과 함께 떠났던 여행 중 가장 기억에 남는 곳은?', answers: {} },
    { id: '5-2', date: '두 번째 이야기', topic: '가족들에게 꼭 전하고 싶은 사랑의 고백은?', answers: {} },
    { id: '5-3', date: '세 번째 이야기', topic: '우리 가족만의 특별한 약속이나 가훈을 정한다면?', answers: {} },
  ],
  [
    { id: '6-1', date: '첫 번째 이야기', topic: '지난 활동 기간 동안 스스로 가장 칭찬해주고 싶은 순간은?', answers: {} },
    { id: '6-2', date: '두 번째 이야기', topic: '다음 책(Vol. 2)을 만드는 동안 가족과 꼭 도전해보고 싶은 버킷리스트는?', answers: {} },
    { id: '6-3', date: '세 번째 이야기', topic: '지난 180일을 한 단어로 표현한다면?', answers: {} },
  ],
  [
    { id: '7-1', date: '컬러 이야기 ①', topic: '이번 계절 우리 가족이 함께 찾은 가장 예쁜 색의 순간은?', answers: {} },
    { id: '7-2', date: '컬러 이야기 ②', topic: '사진 속 그날의 공기와 기분을 한 줄로 남긴다면?', answers: {} },
    { id: '7-3', date: '컬러 이야기 ③', topic: '우리 집을 가장 잘 닮은 색깔은 무엇일까요?', answers: {} },
  ],
  [
    { id: '8-1', date: '컬러 이야기 ①', topic: '길에서 우연히 발견해 가족과 나누고 싶었던 색의 장면은?', answers: {} },
    { id: '8-2', date: '컬러 이야기 ②', topic: '가족과 함께 찍은 사진 중 가장 마음이 따뜻해지는 한 장은?', answers: {} },
    { id: '8-3', date: '컬러 이야기 ③', topic: '다음 주 컬러 챌린지에서 꼭 담아보고 싶은 풍경은?', answers: {} },
  ],
  [
    { id: '9-1', date: '컬러 이야기 ①', topic: '우리 가족 식탁이나 거실에서 자주 보이는 기분 좋은 색은?', answers: {} },
    { id: '9-2', date: '컬러 이야기 ②', topic: '함께 걸었던 산책길에서 기억에 남는 계절의 색은?', answers: {} },
    { id: '9-3', date: '컬러 이야기 ③', topic: '서로에게 선물하고 싶은 색깔이 있다면 무엇인가요?', answers: {} },
  ],
  [
    { id: '10-1', date: '컬러 이야기 ①', topic: '12색 컬러 도감을 채우며 가장 즐거웠던 순간은?', answers: {} },
    { id: '10-2', date: '컬러 이야기 ②', topic: '6개월의 컬러 사진들을 모아보니 떠오르는 우리 가족의 모습은?', answers: {} },
    { id: '10-3', date: '컬러 이야기 ③', topic: '다음 권에서 다시 함께 담고 싶은 우리만의 색은?', answers: {} },
  ],
];

// AI 감성 글귀 프리셋 풀 (4대 감성 톤)
export const CAPTION_PRESETS_POOL: Record<string, string[]> = {
  warm: [
    '함께 걷던 길목마다 서로의 온기가 머물러 잔잔한 꽃으로 피어났습니다.',
    '식탁에 둘러앉아 나눈 사소한 웃음소리가 우리 집을 가장 환하게 비춥니다.',
    '평범했던 하루도 가족과 눈을 맞추면 가슴 벅찬 한 편의 영화가 됩니다.',
    '서로의 이름을 다정히 부르는 것만으로도 세상의 어떤 위로보다 깊습니다.',
    '시간이 흘러도 바래지 않을 우리들의 눈부신 계절을 여기에 고이 접어둡니다.',
  ],
  gratitude: [
    '언제나 그 자리에서 묵묵히 기댈 언덕이 되어준 가족에게 감사와 사랑을 전합니다.',
    '내 곁에 네가 있고, 우리 곁에 서로가 있어 비바람 부는 날도 따스했습니다.',
    '고맙다는 말 한마디에 담긴 무게, 가족이기에 더 깊고 애틋하게 와닿습니다.',
    '늘 아낌없이 퍼주는 부모님의 사랑이 오늘 우리를 이렇게 자라게 했습니다.',
  ],
  playful: [
    '조금 삐걱대고 티격태격해도, 우리는 결국 서로를 마주 보고 웃고 마는 가족!',
    '소소한 장난과 엉뚱한 농담이 끊이지 않는 우리 집만의 행복 레시피.',
    '맛있는 밥 한 끼에 숟가락 부딪히며 피어나는 유쾌한 우리들의 시간.',
    '세상에서 제일 시끌벅적하지만 문 열면 가장 반가운 우리 집 영웅들!',
  ],
  essay: [
    '사소한 일상이 겹겹이 쌓여 마침내 우리 가족만의 가장 눈부신 기적이 되었습니다.',
    '지나간 날들의 흔적이 아름다운 것은, 그 모든 순간을 우리가 함께 건너왔기 때문입니다.',
    '언젠가 꺼내볼 이 책의 갈피마다 오늘 우리가 나눈 숨결과 온기가 깃들어 있기를.',
    '계절이 바뀌어도 변치 않을 단 하나의 풍경, 그것은 바로 우리 가족의 미소입니다.',
  ],
  storybook: [
    '엄마가 웃으며 말합니다.\n"오늘 하루도 참 고생 많았어요."\n우리 가족은 나란히 식탁에 앉습니다.',
    '아빠가 창밖을 보며 말합니다.\n"날씨가 참 좋구나. 다 같이 나가자."\n온 가족의 발걸음이 가볍습니다.',
    '사진 속 우리가 환하게 웃고 있습니다.\n별일 없는 하루도 함께 있으면\n가장 오래 기억되는 날이 됩니다.',
    '서로의 이름을 부르면 마음이 놓입니다.\n우리 가족은 오늘도 같은 집에서\n따뜻한 이야기를 한 줄 더 적습니다.',
  ],
};
