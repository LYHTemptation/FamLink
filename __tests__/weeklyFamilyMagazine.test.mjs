import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// Enable extensionless .ts relative imports and mock RN / AsyncStorage / Supabase under Node ESM test runner
register(
  `data:text/javascript,${encodeURIComponent(`
    import fs from 'node:fs';
    import path from 'node:path';
    import { fileURLToPath, pathToFileURL } from 'node:url';

    const ASYNC_STORAGE_MOCK = 'data:text/javascript,' + encodeURIComponent(\`
      const mem = new Map();
      export default {
        getItem: async (k) => (mem.has(k) ? mem.get(k) : null),
        setItem: async (k, v) => { mem.set(k, String(v)); },
        removeItem: async (k) => { mem.delete(k); },
      };
    \`);

    const RN_MOCK = 'data:text/javascript,' + encodeURIComponent(\`
      export const Platform = { OS: 'web' };
      export const Alert = { alert: () => {} };
      export const Share = { dismissedAction: 'dismissedAction', share: async () => ({ action: 'sharedAction' }) };
    \`);

    const SUPABASE_MOCK = 'data:text/javascript,' + encodeURIComponent(\`
      export const isSupabaseReady = false;
      export const supabase = {
        from: () => ({ insert: async () => ({ error: null }) }),
        functions: { invoke: async () => ({ data: null, error: null }) },
      };
    \`);

    const GEMINI_MOCK = 'data:text/javascript,' + encodeURIComponent(\`
      export async function generateGeminiText() { return null; }
      export async function generateImageWithGeminiModels() { return null; }
    \`);

    export async function resolve(specifier, context, nextResolve) {
      if (specifier === '@react-native-async-storage/async-storage') {
        return { url: ASYNC_STORAGE_MOCK, shortCircuit: true };
      }
      if (specifier === 'react-native') {
        return { url: RN_MOCK, shortCircuit: true };
      }
      if (specifier.endsWith('/lib/supabase') || specifier === '../lib/supabase') {
        return { url: SUPABASE_MOCK, shortCircuit: true };
      }
      if (specifier === './geminiService' || specifier.endsWith('/services/geminiService')) {
        return { url: GEMINI_MOCK, shortCircuit: true };
      }
      if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL) {
        const baseDir = path.dirname(fileURLToPath(context.parentURL));
        const candidate = path.resolve(baseDir, specifier);
        if (!path.extname(candidate)) {
          for (const ext of ['.ts', '.tsx', '.js', '.mjs']) {
            if (fs.existsSync(candidate + ext)) {
              return { url: pathToFileURL(candidate + ext).href, shortCircuit: true };
            }
          }
          if (fs.existsSync(path.join(candidate, 'index.ts'))) {
            return { url: pathToFileURL(path.join(candidate, 'index.ts')).href, shortCircuit: true };
          }
        }
      }
      return nextResolve(specifier, context);
    }
  `)}`
);

function createMemoryStorage() {
  const store = new Map();
  return {
    store,
    async getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async setItem(key, value) {
      store.set(key, String(value));
    },
  };
}

const {
  buildWeeklyMagazineDigest,
  buildFallbackNewspaperCopy,
  buildFourCutPanelCaptions,
  generateWeeklyNewspaperCopy,
  generateWeeklyFourCutComic,
  getCachedWeeklyFourCutComic,
  getCachedWeeklyAssetsMap,
} = await import('../services/weeklyDigestService.ts');

const {
  DAILY_REWARDED_AD_LIMIT,
  TEST_AD_COUNTDOWN_SECONDS,
  FOUR_CUT_COMIC_POINT_COST,
  getRewardedAdDailyStatus,
  requestRewardedAd,
  completeTestRewardedAd,
  registerRewardedAdAdapter,
} = await import('../services/rewardedAdService.ts');

test('buildWeeklyMagazineDigest aggregates ISO weeks chronologically (제1호..제N호) and returns newest-first with MVP & best Q&A', () => {
  const familyMembers = [
    { id: 'mom-1', name: '엄마', role: 'mom', avatar: '👩' },
    { id: 'dad-2', name: '아빠', role: 'dad', avatar: '👨' },
    { id: 'son-3', name: '민수', role: 'son', avatar: '👦' },
  ];

  const messages = [
    // Week 2026-W10 (oldest -> 제1호)
    {
      id: 'm1',
      room_id: 'family-group',
      profile_id: 'mom-1',
      text: '[COLOR_MISSION:2026-W10:sunshine_yellow] 노란 프리지아 꽃다발',
      image_url: 'https://example.com/w10-1.jpg',
      created_at: '2026-03-04T09:00:00Z',
    },
    // Week 2026-W11 (제2호)
    {
      id: 'm2',
      room_id: 'family-group',
      profile_id: 'dad-2',
      text: '[COLOR_MISSION:2026-W11:forest_green] 공원 산책길 초록 잎사귀',
      image_url: 'https://example.com/w11-1.jpg',
      created_at: '2026-03-11T10:00:00Z',
    },
    {
      id: 'm3',
      room_id: 'family-group',
      profile_id: 'mom-1',
      text: '[COLOR_MISSION:2026-W11:forest_green] 샐러드 점심',
      image_url: 'https://example.com/w11-2.jpg',
      created_at: '2026-03-12T12:00:00Z',
    },
    {
      id: 'm4',
      room_id: 'family-group',
      profile_id: 'dad-2',
      text: '[COLOR_MISSION:2026-W11:forest_green] 화분 물주기',
      image_url: 'https://example.com/w11-3.jpg',
      created_at: '2026-03-13T15:00:00Z',
    },
    // Comments & deleted messages must be ignored as posts
    {
      id: 'c1',
      room_id: 'family-group',
      profile_id: 'son-3',
      text: '[FEED_COMMENT:m2] 멋지다!',
      created_at: '2026-03-11T11:00:00Z',
    },
  ];

  const smallTalkArchiveList = [
    {
      id: 'st-1',
      topic: '이번 주 가장 맛있었던 음식은?',
      index: 1,
      isToday: false,
      answers: [
        { id: 'a1', profileId: 'mom-1', name: '엄마', avatar: '👩', text: '아빠가 끓인 김치찌개', created_at: '2026-03-12T19:00:00Z' },
        { id: 'a2', profileId: 'dad-2', name: '아빠', avatar: '👨', text: '다 같이 먹은 삼겹살', created_at: '2026-03-12T19:05:00Z' },
      ],
      answeredCount: 2,
      totalFamily: 3,
      isAnswered: true,
      isComplete: false,
      isInBook: true,
      dateLabel: '3월 12일',
      yearMonth: '2026-03',
      yearMonthLabel: '2026년 3월',
      itemDate: new Date('2026-03-12T19:00:00Z'),
    },
    {
      id: 'st-2',
      topic: '주말에 가고 싶은 곳은?',
      index: 2,
      isToday: false,
      answers: [
        { id: 'a3', profileId: 'son-3', name: '민수', avatar: '👦', text: '한강 공원', created_at: '2026-03-13T19:00:00Z' },
      ],
      answeredCount: 1,
      totalFamily: 3,
      isAnswered: true,
      isComplete: false,
      isInBook: true,
      dateLabel: '3월 13일',
      yearMonth: '2026-03',
      yearMonthLabel: '2026년 3월',
      itemDate: new Date('2026-03-13T19:00:00Z'),
    },
  ];

  const chores = [
    {
      id: 'ch-1',
      title: '분리수거',
      is_completed: true,
      completed_by: 'dad-2',
      completed_at: '2026-03-12T08:00:00Z',
    },
    {
      id: 'ch-2',
      title: '미완료 집안일',
      is_completed: false,
      assignee: 'son-3',
      created_at: '2026-03-12T08:00:00Z',
    },
  ];

  const digest = buildWeeklyMagazineDigest({
    messages,
    smallTalkArchiveList,
    chores,
    familyMembers,
    now: new Date('2026-03-14T12:00:00Z'),
  });

  assert.equal(digest.totalIssues, 2);
  assert.equal(digest.issues[0].weekKey, '2026-W11');
  assert.equal(digest.issues[0].issueNumber, 2);
  assert.equal(digest.issues[0].issueLabel, '제2호');
  assert.equal(digest.issues[1].weekKey, '2026-W10');
  assert.equal(digest.issues[1].issueNumber, 1);
  assert.equal(digest.issues[1].issueLabel, '제1호');

  // Week 11 MVP should be 아빠 (2 color photos * 3 + 1 smalltalk * 2 + 1 chore * 2 = 10)
  assert.equal(digest.issues[0].mvp?.name, '아빠');
  assert.equal(digest.issues[0].mvp?.score, 10);
  assert.equal(digest.issues[0].completedChoresCount, 1);

  // Best SmallTalk in W11 should be the 2-answer topic
  assert.equal(digest.issues[0].bestSmallTalk?.topic, '이번 주 가장 맛있었던 음식은?');
  assert.equal(digest.issues[0].bestSmallTalk?.answeredCount, 2);

  // Collected colors across both issues
  const colorIds = digest.collectedColors.map((c) => c.id);
  assert.ok(colorIds.includes('sunshine_yellow'));
  assert.ok(colorIds.includes('forest_green'));
});

test('buildWeeklyMagazineDigest handles empty inputs and includeCurrentWeekIfEmpty safely', () => {
  const emptyDigest = buildWeeklyMagazineDigest({
    messages: [],
    smallTalkArchiveList: [],
    chores: [],
    familyMembers: [],
    now: new Date('2026-04-08T12:00:00Z'),
  });
  assert.equal(emptyDigest.totalIssues, 0);
  assert.equal(emptyDigest.latestIssue, null);
  assert.equal(emptyDigest.collectedColors.length, 0);

  const starterDigest = buildWeeklyMagazineDigest({
    messages: [],
    now: new Date('2026-04-08T12:00:00Z'),
    includeCurrentWeekIfEmpty: true,
  });
  assert.equal(starterDigest.totalIssues, 1);
  assert.equal(starterDigest.issues[0].issueLabel, '제1호');
});

test('generateWeeklyNewspaperCopy caches per week, supports regeneration, and falls back gracefully on failure', async () => {
  const storage = createMemoryStorage();
  const digest = buildWeeklyMagazineDigest({
    messages: [
      {
        id: 'm1',
        room_id: 'family-group',
        profile_id: 'mom-1',
        text: '[COLOR_MISSION:2026-W15:sky_blue] 맑은 하늘 산책',
        image_url: 'https://example.com/sky.jpg',
        created_at: '2026-04-08T10:00:00Z',
      },
    ],
    familyMembers: [{ id: 'mom-1', name: '엄마', avatar: '👩' }],
    now: new Date('2026-04-08T12:00:00Z'),
  });
  const issue = digest.issues[0];

  let aiCalls = 0;
  const mockGenerateText = async () => {
    aiCalls += 1;
    return '```json\n{"headline":"파란 하늘 아래 웃음꽃 핀 우리 집 제1호","editorialLines":["첫째 줄 총평입니다.","둘째 줄 총평입니다.","셋째 줄 총평입니다."],"quoteOfTheWeek":"“오늘 하늘처럼 맑은 하루였어요.”"}\n```';
  };

  // First call hits AI and caches
  const first = await generateWeeklyNewspaperCopy(
    issue,
    { familyKey: 'fam-test' },
    { storage, generateText: mockGenerateText }
  );
  assert.equal(aiCalls, 1);
  assert.equal(first.isFallback, false);
  assert.equal(first.headline, '파란 하늘 아래 웃음꽃 핀 우리 집 제1호');
  assert.equal(first.editorialLines.length, 3);

  // Second call hits cache (0 additional AI calls)
  const second = await generateWeeklyNewspaperCopy(
    issue,
    { familyKey: 'fam-test' },
    { storage, generateText: mockGenerateText }
  );
  assert.equal(aiCalls, 1);
  assert.equal(second.headline, first.headline);

  // forceRegenerate bypasses cache
  const third = await generateWeeklyNewspaperCopy(
    issue,
    { familyKey: 'fam-test', forceRegenerate: true },
    { storage, generateText: mockGenerateText }
  );
  assert.equal(aiCalls, 2);
  assert.equal(third.isFallback, false);

  // API failure produces warm Korean fallback without throwing
  const fallback = await generateWeeklyNewspaperCopy(
    issue,
    { familyKey: 'fam-fallback', forceRegenerate: true },
    { storage, generateText: async () => null }
  );
  assert.equal(fallback.isFallback, true);
  assert.ok(fallback.headline.includes('파랑'));
  assert.equal(fallback.editorialLines.length, 3);
  assert.ok(!/이\(가\)|을\(를\)|은\(는\)/.test(fallback.editorialLines.join(' ')));
});

test('generateWeeklyFourCutComic caches per week for free re-viewing and supports SVG fallback', async () => {
  const storage = createMemoryStorage();
  const digest = buildWeeklyMagazineDigest({
    messages: [
      {
        id: 'm1',
        room_id: 'family-group',
        profile_id: 'dad-1',
        text: '[COLOR_MISSION:2026-W16:sunset_coral] 노을 빛 산책',
        image_url: 'https://example.com/coral.jpg',
        created_at: '2026-04-15T17:00:00Z',
      },
    ],
    familyMembers: [{ id: 'dad-1', name: '아빠', avatar: '👨' }],
    now: new Date('2026-04-15T18:00:00Z'),
  });
  const issue = digest.issues[0];

  let imgCalls = 0;
  const mockGenerateImage = async () => {
    imgCalls += 1;
    return 'data:image/png;base64,AAAA';
  };

  // First generation invokes image model
  const created = await generateWeeklyFourCutComic(
    issue,
    { familyKey: 'fam-comic', unlockMethod: 'points' },
    { storage, generateImage: mockGenerateImage }
  );
  assert.equal(imgCalls, 1);
  assert.equal(created.isFallback, false);
  assert.equal(created.imageDataUrl, 'data:image/png;base64,AAAA');
  assert.equal(created.panelCaptions.length, 4);

  // Re-viewing hits cache without calling image model again (free re-view!)
  const reViewed = await generateWeeklyFourCutComic(
    issue,
    { familyKey: 'fam-comic', unlockMethod: 'points' },
    { storage, generateImage: mockGenerateImage }
  );
  assert.equal(imgCalls, 1);
  assert.equal(reViewed.unlockMethod, 'cached');
  assert.equal(reViewed.imageDataUrl, created.imageDataUrl);

  // Direct cache lookup & batch assets map
  const cachedDirect = await getCachedWeeklyFourCutComic('fam-comic', issue.weekKey, { storage });
  assert.ok(cachedDirect);
  const assetsMap = await getCachedWeeklyAssetsMap('fam-comic', [issue.weekKey], { storage });
  assert.ok(assetsMap.comicsByWeek[issue.weekKey]);

  // Offline/null image model produces warm SVG storybook fallback
  const svgFallback = await generateWeeklyFourCutComic(
    issue,
    { familyKey: 'fam-offline', unlockMethod: 'ad' },
    { storage, generateImage: async () => null }
  );
  assert.equal(svgFallback.isFallback, true);
  assert.ok(svgFallback.imageDataUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
});

test('rewardedAdService enforces daily 2-view limit, 3s test modal, date reset, and AdMob adapter swap', async () => {
  const storage = createMemoryStorage();
  const day1 = new Date('2026-04-15T10:00:00Z');
  const day2 = new Date('2026-04-16T10:00:00Z');

  assert.equal(DAILY_REWARDED_AD_LIMIT, 2);
  assert.equal(TEST_AD_COUNTDOWN_SECONDS, 3);
  assert.equal(FOUR_CUT_COMIC_POINT_COST, 300);

  const initial = await getRewardedAdDailyStatus({ familyKey: 'fam-ad', now: day1 }, { storage });
  assert.equal(initial.remainingCount, 2);
  assert.equal(initial.canWatch, true);

  // 1st ad request in Expo Go/Web -> test_modal with 3s countdown
  const req1 = await requestRewardedAd({ familyKey: 'fam-ad', now: day1 }, { storage, adapter: null });
  assert.equal(req1.ok, true);
  assert.equal(req1.mode, 'test_modal');
  assert.equal(req1.countdownSeconds, 3);

  const done1 = await completeTestRewardedAd({ familyKey: 'fam-ad', now: day1 }, { storage });
  assert.equal(done1.ok, true);
  assert.equal(done1.rewarded, true);
  assert.equal(done1.status.remainingCount, 1);

  // 2nd ad completion -> 0 remaining
  const done2 = await completeTestRewardedAd({ familyKey: 'fam-ad', now: day1 }, { storage });
  assert.equal(done2.ok, true);
  assert.equal(done2.status.remainingCount, 0);
  assert.equal(done2.status.canWatch, false);

  // 3rd ad request on same day -> blocked
  const req3 = await requestRewardedAd({ familyKey: 'fam-ad', now: day1 }, { storage, adapter: null });
  assert.equal(req3.ok, false);
  assert.equal(req3.mode, 'limit_reached');

  // Next day resets quota back to 2
  const nextDayStatus = await getRewardedAdDailyStatus({ familyKey: 'fam-ad', now: day2 }, { storage });
  assert.equal(nextDayStatus.remainingCount, 2);
  assert.equal(nextDayStatus.canWatch, true);

  // Native AdMob adapter plug-in test
  const fakeAdMobAdapter = {
    providerName: 'admob-mock',
    isAvailable: () => true,
    showRewardedAd: async () => ({ rewarded: true }),
  };
  registerRewardedAdAdapter(fakeAdMobAdapter);
  try {
    const nativeRes = await requestRewardedAd({ familyKey: 'fam-ad', now: day2 }, { storage });
    assert.equal(nativeRes.ok, true);
    assert.equal(nativeRes.mode, 'native_ad');
    assert.equal(nativeRes.rewarded, true);
    assert.equal(nativeRes.status.remainingCount, 1);
  } finally {
    registerRewardedAdAdapter(null);
  }
});

test('Static architecture, UI wiring, and Warm Cozy Living theme invariants', () => {
  const albumSrc = fs.readFileSync(path.join(ROOT, 'components/PhotoAlbumScreen.tsx'), 'utf8');
  const magazineSrc = fs.readFileSync(path.join(ROOT, 'components/album/WeeklyMagazineView.tsx'), 'utf8');
  const magazineStylesSrc = fs.readFileSync(path.join(ROOT, 'components/album/WeeklyMagazineStyles.ts'), 'utf8');
  const archiveSrc = fs.readFileSync(path.join(ROOT, 'components/album/SmallTalkArchiveView.tsx'), 'utf8');
  const postCardSrc = fs.readFileSync(path.join(ROOT, 'components/feed/FeedPostCard.tsx'), 'utf8');
  const homeSrc = fs.readFileSync(path.join(ROOT, 'components/HomeScreen.tsx'), 'utf8');
  const digestServiceSrc = fs.readFileSync(path.join(ROOT, 'services/weeklyDigestService.ts'), 'utf8');

  // PhotoAlbumScreen switches to WeeklyMagazineView
  assert.ok(albumSrc.includes('WeeklyMagazineView'));
  assert.ok(albumSrc.includes('우리 가족 잡지'));
  assert.ok(albumSrc.includes('지난 문답'));
  assert.ok(albumSrc.includes('WEB_APP_MAX_WIDTH'));
  assert.ok(!albumSrc.includes('<PhotobookStudioScreen'));

  // WeeklyMagazineView reuses adaptive bento collage and has both view modes + unlock paths
  assert.ok(magazineSrc.includes('getAdaptiveCollageRowCounts'));
  assert.ok(magazineSrc.includes('한 호씩 보기'));
  assert.ok(magazineSrc.includes('호수 목차'));
  assert.ok(magazineSrc.includes('최신호 펼쳐보기'));
  assert.ok(magazineSrc.includes('신문 이미지 저장 / 공유하기'));
  assert.ok(magazineSrc.includes('광고 보고 무료로 만들기'));
  assert.ok(magazineSrc.includes('4컷 동화 만들기'));

  // SmallTalkArchiveView copy updated
  assert.ok(archiveSrc.includes('우리 가족 주간 잡지와 4컷 동화에 자동으로 반영됩니다'));
  assert.ok(!archiveSrc.includes('포토북에 자동으로 수록됩니다'));

  // FeedPostCard removes photobook button
  assert.ok(!postCardSrc.includes('포토북에 담기'));

  // HomeScreen copy updated
  assert.ok(homeSrc.includes('우리 가족 주간 잡지'));
  assert.ok(homeSrc.includes('매주 쌓이는 가족 신문 & 4컷 동화'));

  // Zero direct Gemini fetch in weeklyDigestService
  assert.ok(!digestServiceSrc.includes('generativelanguage.googleapis.com'));

  // Zero forbidden legacy colors in new magazine UI files
  const forbiddenColors = ['#FF7E82', '#FFF2F3', '#FFE5E7', '#F8F9FA', '#F2F2F7'];
  for (const hex of forbiddenColors) {
    assert.ok(!magazineSrc.includes(hex), `Forbidden legacy color ${hex} found in WeeklyMagazineView.tsx`);
    assert.ok(!magazineStylesSrc.includes(hex), `Forbidden legacy color ${hex} found in WeeklyMagazineStyles.ts`);
  }

  // Review hardening invariants: native 2x2 comic fallback, free retry, double-spend lock, family reset, exporter bestSmallTalk
  const exporterSrc = fs.readFileSync(path.join(ROOT, 'components/album/weeklyNewspaperExporter.ts'), 'utf8');
  assert.ok(magazineSrc.includes('FallbackFourCutComicGrid'));
  assert.ok(magazineSrc.includes('AI 일러스트 다시 그리기 (무료)'));
  assert.ok(magazineSrc.includes('unlockingWeekRef'));
  assert.ok(magazineSrc.includes('prevFamilyKeyRef'));
  assert.ok(magazineSrc.includes('getCachedWeeklyFourCutComic(familyKey, issue.weekKey)'));
  assert.ok(magazineSrc.includes('tocMiniTileDual'));
  assert.ok(exporterSrc.includes('issue.bestSmallTalk'));
  assert.ok(!homeSrc.includes('>📰<'));
});

test('Review hardening: Korean particle for petName in 4-cut captions & YYYY-MM-DD Monday chore date parsing', () => {
  const digest = buildWeeklyMagazineDigest({
    chores: [
      {
        id: 'ch-mon',
        title: '월요일 아침 환기',
        is_completed: true,
        completed_by: 'mom-1',
        completed_date: '2026-03-09', // Monday of 2026-W11
      },
    ],
    familyMembers: [{ id: 'mom-1', name: '엄마', avatar: '👩' }],
    now: new Date('2026-03-14T12:00:00Z'),
  });

  assert.equal(digest.totalIssues, 1);
  assert.equal(digest.issues[0].weekKey, '2026-W11');
  assert.equal(digest.issues[0].completedChoresCount, 1);

  const batchimCaptions = buildFourCutPanelCaptions(digest.issues[0], '달콩');
  assert.ok(batchimCaptions[0].includes('달콩과 함께'), `Expected 달콩과 함께, got: ${batchimCaptions[0]}`);

  const vowelCaptions = buildFourCutPanelCaptions(digest.issues[0], '모찌');
  assert.ok(vowelCaptions[0].includes('모찌와 함께'), `Expected 모찌와 함께, got: ${vowelCaptions[0]}`);
});
