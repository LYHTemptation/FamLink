import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const candidate = path.resolve(parentDir, `${specifier}.ts`);
      if (fs.existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  WEEKLY_COLOR_PALETTE,
  getColorSpecById,
  getIsoWeekInfo,
  getWeeklyColorChallenge,
  formatWeekKeyLabel,
  getQuarterLabelForWeekKey,
  COLOR_CHALLENGE_ALL_PARTICIPATED_POINTS,
  MAX_COLOR_COLLAGE_PHOTOS,
  getAdaptiveCollageRowCounts,
  computeAdaptiveCollageRects,
  computeWeeklyCollageLimit,
} = await import('../components/feed/colorChallengeConstants.ts');
const {
  serializeColorMissionText,
  parseColorMissionText,
  serializeFeedCommentText,
  parseFeedCommentText,
  parseFeedMessage,
  formatFeedNotificationPreview,
  buildFeedTimeline,
  buildWeeklyColorArchive,
  filterFeedPosts,
} = await import('../components/feed/feedTimelineHelpers.ts');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hex1, hex2) {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test('WEEKLY_COLOR_PALETTE defines 12 unique colors meeting WCAG AA contrast (>= 4.5:1)', () => {
  assert.equal(WEEKLY_COLOR_PALETTE.length, 12);
  const ids = new Set(WEEKLY_COLOR_PALETTE.map((c) => c.id));
  assert.equal(ids.size, 12);

  for (const spec of WEEKLY_COLOR_PALETTE) {
    assert.ok(spec.name.length > 0);
    assert.ok(spec.hint.length > 0);
    assert.ok(spec.shortTag.startsWith('#'));
    assert.equal(getColorSpecById(spec.id)?.id, spec.id);

    const ratioOnWhite = contrastRatio(spec.accentTextHex, '#FFFFFF');
    const ratioOnSoft = contrastRatio(spec.accentTextHex, spec.softBg);
    assert.ok(
      ratioOnWhite >= 4.5,
      `${spec.id} accentTextHex (${spec.accentTextHex}) contrast on #FFFFFF is ${ratioOnWhite.toFixed(2)}`
    );
    assert.ok(
      ratioOnSoft >= 4.5,
      `${spec.id} accentTextHex (${spec.accentTextHex}) contrast on ${spec.softBg} is ${ratioOnSoft.toFixed(2)}`
    );
  }

  assert.equal(getColorSpecById('nonexistent'), null);
  assert.equal(getColorSpecById(null), null);
});

test('ISO week calculation switches strictly on Monday and cycles all 12 colors without year-boundary skips', () => {
  // 2026-04-13 is Monday, 2026-04-19 is Sunday (same ISO week 2026-W16)
  const mon = getWeeklyColorChallenge(new Date(2026, 3, 13, 0, 5));
  const sun = getWeeklyColorChallenge(new Date(2026, 3, 19, 23, 55));
  const nextMon = getWeeklyColorChallenge(new Date(2026, 3, 20, 0, 1));

  assert.equal(mon.weekKey, '2026-W16');
  assert.equal(sun.weekKey, '2026-W16');
  assert.equal(mon.color.id, sun.color.id);

  assert.equal(nextMon.weekKey, '2026-W17');
  assert.notEqual(nextMon.color.id, mon.color.id);
  assert.equal(nextMon.weekIndex - mon.weekIndex, 1);

  // 12 consecutive Mondays yield 12 distinct colors and wrap cleanly on week 13
  const seen = new Set();
  for (let w = 0; w < 12; w++) {
    const d = new Date(2026, 0, 5 + w * 7); // 2026-01-05 is Monday (2026-W02)
    seen.add(getWeeklyColorChallenge(d).color.id);
  }
  assert.equal(seen.size, 12);
  assert.equal(
    getWeeklyColorChallenge(new Date(2026, 0, 5)).color.id,
    getWeeklyColorChallenge(new Date(2026, 0, 5 + 12 * 7)).color.id
  );

  // Year boundary: 2024-12-30 (Mon) -> 2025-W01, 2026-12-31 (Thu) -> 2026-W53
  assert.equal(getIsoWeekInfo(new Date(2024, 11, 30)).weekKey, '2025-W01');
  assert.equal(getIsoWeekInfo(new Date(2026, 11, 31)).weekKey, '2026-W53');
  const dec27 = getWeeklyColorChallenge(new Date(2026, 11, 27)); // Sun 2026-W52
  const dec28 = getWeeklyColorChallenge(new Date(2026, 11, 28)); // Mon 2026-W53
  const jan04 = getWeeklyColorChallenge(new Date(2027, 0, 4)); // Mon 2027-W01
  assert.equal(dec27.weekKey, '2026-W52');
  assert.equal(dec28.weekKey, '2026-W53');
  assert.equal(jan04.weekKey, '2027-W01');
  assert.notEqual(dec27.color.id, dec28.color.id);
  assert.notEqual(dec28.color.id, jan04.color.id);

  // Invalid date falls back safely
  const fallback = getWeeklyColorChallenge('invalid-date-string');
  assert.match(fallback.weekKey, /^\d{4}-W\d{2}$/);
  assert.ok(fallback.color.id);
});

test('Color mission and feed comment serialization & parsing roundtrip cleanly with edge cases', () => {
  // Color mission with caption
  const serialized = serializeColorMissionText(
    '2026-W16',
    'sunshine_yellow',
    '산책길에 만난 노란 민들레!'
  );
  assert.equal(
    serialized,
    '[COLOR_MISSION:2026-W16:sunshine_yellow] 산책길에 만난 노란 민들레!'
  );
  const parsed = parseColorMissionText(serialized);
  assert.ok(parsed);
  assert.equal(parsed.weekKey, '2026-W16');
  assert.equal(parsed.colorId, 'sunshine_yellow');
  assert.equal(parsed.colorSpec?.name, '노랑');
  assert.equal(parsed.bodyText, '산책길에 만난 노란 민들레!');

  // Photo-only mission (empty caption)
  const photoOnly = serializeColorMissionText('2026-W16', 'sky_blue', '   ');
  assert.equal(photoOnly, '[COLOR_MISSION:2026-W16:sky_blue]');
  const parsedPhotoOnly = parseColorMissionText(photoOnly);
  assert.ok(parsedPhotoOnly);
  assert.equal(parsedPhotoOnly.bodyText, '');
  assert.equal(parsedPhotoOnly.colorSpec?.name, '파랑');

  // Multiline body + heart reaction suffix parsed via parseFeedMessage
  const withReaction = `${serialized}\n두 번째 줄\n[[REACT:{"❤️":["엄마","아빠"]}]]`;
  const feedMsg = parseFeedMessage(withReaction);
  assert.equal(feedMsg.kind, 'post');
  assert.equal(feedMsg.colorMission?.colorId, 'sunshine_yellow');
  assert.equal(feedMsg.bodyText, '산책길에 만난 노란 민들레!\n두 번째 줄');
  assert.deepEqual(feedMsg.hearts, ['엄마', '아빠']);

  // Comment roundtrip
  const cmtStr = serializeFeedCommentText('uuid-post-1', '너무 화사하고 예쁘다!');
  assert.equal(cmtStr, '[FEED_COMMENT:uuid-post-1] 너무 화사하고 예쁘다!');
  const parsedCmt = parseFeedCommentText(cmtStr);
  assert.deepEqual(parsedCmt, {
    parentId: 'uuid-post-1',
    commentText: '너무 화사하고 예쁘다!',
  });

  // Non-matching inputs
  assert.equal(parseColorMissionText('일반 가족 메시지'), null);
  assert.equal(parseFeedCommentText('일반 가족 메시지'), null);
  assert.equal(parseFeedMessage('[삭제된 메시지입니다]').kind, 'deleted');
  assert.equal(parseFeedMessage('[공지설정] {"text":"공지"}').kind, 'system');
  assert.equal(parseFeedMessage('[방생성] {"id":"r1"}').kind, 'system');
});

test('buildFeedTimeline groups comments, preserves legacy messages, filters rooms, and computes weekly collage & completion', () => {
  const rawMessages = [
    // Legacy regular chat message (must remain compatible!)
    {
      id: 'm1',
      room_id: 'family-group',
      profile_id: 'p-mom',
      sender: 'mom',
      text: '오늘 저녁은 된장찌개야!',
      created_at: '2026-04-13T09:00:00.000Z',
    },
    // Direct room message (must NOT leak into family feed)
    {
      id: 'm-direct',
      room_id: 'direct-p-dad-p-mom',
      profile_id: 'p-dad',
      sender: 'dad',
      text: '비밀 1:1 메시지',
      created_at: '2026-04-13T09:05:00.000Z',
    },
    // System notice (must NOT appear as post)
    {
      id: 'm-sys',
      room_id: 'family-group',
      profile_id: 'p-mom',
      text: '[공지설정] {"text":"주말 여행"}',
      created_at: '2026-04-13T09:10:00.000Z',
    },
    // Deleted message (must NOT appear)
    {
      id: 'm-del',
      room_id: 'family-group',
      profile_id: 'p-son',
      text: '[삭제된 메시지입니다]',
      created_at: '2026-04-13T09:15:00.000Z',
    },
    // Weekly color mission #1 (Mom with photo + reaction)
    {
      id: 'm2',
      room_id: 'family-group',
      profile_id: 'p-mom',
      sender: 'mom',
      text: '[COLOR_MISSION:2026-W16:sunshine_yellow] 아침 계란후라이\n[[REACT:{"❤️":["아빠"]}]]',
      image_url: 'https://example.com/egg.jpg',
      created_at: '2026-04-13T10:00:00.000Z',
    },
    // Comment on m2
    {
      id: 'c1',
      room_id: 'family-group',
      profile_id: 'p-dad',
      sender: 'dad',
      text: '[FEED_COMMENT:m2] 맛있겠다!',
      created_at: '2026-04-13T10:05:00.000Z',
    },
    // Weekly color mission #2 (Mom posting a second time -> still 1 unique participant!)
    {
      id: 'm3',
      room_id: 'family-group',
      profile_id: 'p-mom',
      sender: 'mom',
      text: '[COLOR_MISSION:2026-W16:sunshine_yellow] 노란 머그컵',
      image_url: 'https://example.com/mug.jpg',
      created_at: '2026-04-13T11:00:00.000Z',
    },
    // Weekly color mission #3 (Dad with photo)
    {
      id: 'm4',
      room_id: 'family-group',
      profile_id: 'p-dad',
      sender: 'dad',
      text: '[COLOR_MISSION:2026-W16:sunshine_yellow] 출근길 개나리',
      image_url: 'https://example.com/flower.jpg',
      created_at: '2026-04-13T12:00:00.000Z',
    },
  ];

  const { posts, weeklyChallengeStats } = buildFeedTimeline(rawMessages, {
    currentWeekKey: '2026-W16',
    totalMembers: 2,
  });

  // 4 visible posts (m4, m3, m2, m1) in newest-first order
  assert.deepEqual(
    posts.map((p) => p.id),
    ['m4', 'm3', 'm2', 'm1']
  );

  // Comment attached to m2, not standalone
  const postM2 = posts.find((p) => p.id === 'm2');
  assert.equal(postM2?.comments.length, 1);
  assert.equal(postM2?.comments[0].text, '맛있겠다!');
  assert.deepEqual(postM2?.hearts, ['아빠']);

  // Legacy message preserved
  const postM1 = posts.find((p) => p.id === 'm1');
  assert.equal(postM1?.bodyText, '오늘 저녁은 된장찌개야!');
  assert.equal(postM1?.colorMission, null);

  // Weekly stats: 2 unique participants (mom + dad) out of 2 -> all participated!
  assert.equal(weeklyChallengeStats.participantCount, 2);
  assert.equal(weeklyChallengeStats.totalMembers, 2);
  assert.equal(weeklyChallengeStats.isAllParticipated, true);
  assert.equal(weeklyChallengeStats.missionPostsCount, 3);
  assert.equal(weeklyChallengeStats.collagePhotos.length, 3);
  assert.equal(weeklyChallengeStats.collagePhotos[0].postId, 'm4');
  assert.equal(COLOR_CHALLENGE_ALL_PARTICIPATED_POINTS, 30);

  // Filter chips
  assert.equal(filterFeedPosts(posts, 'all', '2026-W16').length, 4);
  assert.equal(filterFeedPosts(posts, 'weekly_color', '2026-W16').length, 3);
  assert.equal(filterFeedPosts(posts, 'photos', '2026-W16').length, 3);
});

test('Tab bar, FeedScreen container, and FeedStyles preserve route compatibility and WCAG AA design tokens', () => {
  const shellSrc = fs.readFileSync(
    path.join(ROOT, 'components/app/AppNavigationShell.tsx'),
    'utf8'
  );
  const feedSrc = fs.readFileSync(
    path.join(ROOT, 'components/FeedScreen.tsx'),
    'utf8'
  );
  const messageHelpersSrc = fs.readFileSync(
    path.join(ROOT, 'utils/messageHelpers.ts'),
    'utf8'
  );
  const feedStylesSrc = fs.readFileSync(
    path.join(ROOT, 'components/feed/FeedStyles.ts'),
    'utf8'
  );

  // Tab bar renamed to '피드' while keeping internal route key 'chat'
  assert.equal(shellSrc.includes("onSelectScreen('chat')"), true);
  assert.equal(shellSrc.includes('TabFeedIcon'), true);
  assert.equal(shellSrc.includes('피드'), true);

  // Shared message helpers & FeedScreen integrate feed modules cleanly
  assert.equal(messageHelpersSrc.includes('parsePhotobookOrderData'), true);
  assert.equal(feedSrc.includes('ColorChallengeBanner'), true);
  assert.equal(feedSrc.includes('FeedPostCard'), true);
  assert.equal(feedSrc.includes('FeedComposerModal'), true);

  // FeedStyles enforces 1920px web maxWidth and zero legacy banned colors
  assert.equal(feedStylesSrc.includes('WEB_APP_MAX_WIDTH'), true);
  assert.equal(feedStylesSrc.includes('MODAL_SHEET_MAX_WIDTH'), true);
  assert.equal(feedStylesSrc.includes('colors.primaryCta'), true);
  assert.equal(feedStylesSrc.includes('#FF7E82'), false);
  assert.equal(feedStylesSrc.includes('#F8F9FA'), false);
  assert.equal(feedStylesSrc.includes('#F2F2F7'), false);

  // Optimistic temp-* posts must be guarded from heart/comment/delete until reconciled
  assert.equal(feedSrc.includes("post.id.startsWith('temp-')"), true);
  assert.equal(feedSrc.includes("postId.startsWith('temp-')"), true);
});

test('Review hardening: totalMembers=0 never triggers false completion, comments sort chronologically, legacy cards format cleanly, collage prioritizes distinct members, and push preview hides raw prefixes', () => {
  // 1. totalMembers=0 (loading state) must NOT trigger isAllParticipated
  const loadingTimeline = buildFeedTimeline(
    [
      {
        id: 'm-load',
        room_id: 'family-group',
        profile_id: 'p-mom',
        text: '[COLOR_MISSION:2026-W16:sunshine_yellow] 노란 튤립',
        image_url: 'https://example.com/tulip.jpg',
        created_at: '2026-04-13T10:00:00.000Z',
      },
    ],
    { currentWeekKey: '2026-W16', totalMembers: 0 }
  );
  assert.equal(loadingTimeline.weeklyChallengeStats.participantCount, 1);
  assert.equal(loadingTimeline.weeklyChallengeStats.isAllParticipated, false);

  // 2. Empty comment body is ignored, and out-of-order comments are sorted oldest-first
  assert.equal(parseFeedCommentText('[FEED_COMMENT:m1]    '), null);
  assert.equal(parseFeedMessage('[FEED_COMMENT:m1]   ').kind, 'system');

  const commentOrderTimeline = buildFeedTimeline(
    [
      {
        id: 'p1',
        room_id: 'family-group',
        profile_id: 'p-mom',
        text: '오늘 날씨 좋다',
        created_at: '2026-04-13T09:00:00.000Z',
      },
      {
        id: 'c-late',
        room_id: 'family-group',
        profile_id: 'p-son',
        text: '[FEED_COMMENT:p1] 두 번째 댓글',
        created_at: '2026-04-13T09:10:00.000Z',
      },
      {
        id: 'c-empty',
        room_id: 'family-group',
        profile_id: 'p-dad',
        text: '[FEED_COMMENT:p1]   ',
        created_at: '2026-04-13T09:02:00.000Z',
      },
      {
        id: 'c-early',
        room_id: 'family-group',
        profile_id: 'p-dad',
        text: '[FEED_COMMENT:p1] 첫 번째 댓글',
        created_at: '2026-04-13T09:05:00.000Z',
      },
    ],
    { currentWeekKey: '2026-W16', totalMembers: 3 }
  );
  assert.deepEqual(
    commentOrderTimeline.posts[0].comments.map((c) => c.text),
    ['첫 번째 댓글', '두 번째 댓글']
  );

  // 3. Legacy rich chat cards format cleanly instead of dumping raw JSON
  assert.equal(
    parseFeedMessage('[포토북카드] {"bookTitle":"우리 가족 봄 이야기"}').bodyText,
    '포토북 주문: 우리 가족 봄 이야기'
  );
  assert.equal(
    parseFeedMessage('[일정공유] {"title":"할머니 생신"}').bodyText,
    '일정 공유: 할머니 생신'
  );
  assert.equal(
    parseFeedMessage('[가족투표] {"title":"주말 메뉴"}').bodyText,
    '가족 투표: 주말 메뉴'
  );
  assert.equal(
    parseFeedMessage('[위치공유] {"title":"서울숲"}').bodyText,
    '위치 공유: 서울숲'
  );

  // 4. 2x2 collage prioritizes 1 newest photo per unique family member before duplicates
  const collageTimeline = buildFeedTimeline(
    [
      {
        id: 'dad-1',
        room_id: 'family-group',
        profile_id: 'p-dad',
        text: '[COLOR_MISSION:2026-W16:sunshine_yellow] 아빠 사진',
        image_url: 'https://example.com/dad1.jpg',
        created_at: '2026-04-13T08:00:00.000Z',
      },
      {
        id: 'mom-1',
        room_id: 'family-group',
        profile_id: 'p-mom',
        text: '[COLOR_MISSION:2026-W16:sunshine_yellow] 엄마1',
        image_url: 'https://example.com/mom1.jpg',
        created_at: '2026-04-13T09:00:00.000Z',
      },
      {
        id: 'mom-2',
        room_id: 'family-group',
        profile_id: 'p-mom',
        text: '[COLOR_MISSION:2026-W16:sunshine_yellow] 엄마2',
        image_url: 'https://example.com/mom2.jpg',
        created_at: '2026-04-13T10:00:00.000Z',
      },
      {
        id: 'mom-3',
        room_id: 'family-group',
        profile_id: 'p-mom',
        text: '[COLOR_MISSION:2026-W16:sunshine_yellow] 엄마3',
        image_url: 'https://example.com/mom3.jpg',
        created_at: '2026-04-13T11:00:00.000Z',
      },
      {
        id: 'mom-4',
        room_id: 'family-group',
        profile_id: 'p-mom',
        text: '[COLOR_MISSION:2026-W16:sunshine_yellow] 엄마4',
        image_url: 'https://example.com/mom4.jpg',
        created_at: '2026-04-13T12:00:00.000Z',
      },
    ],
    { currentWeekKey: '2026-W16', totalMembers: 2 }
  );
  const collageIds = collageTimeline.weeklyChallengeStats.collagePhotos.map(
    (p) => p.postId
  );
  assert.equal(collageIds.length, 4);
  assert.ok(collageIds.includes('dad-1'), 'Dad photo must appear in 2x2 family collage');
  assert.ok(collageIds.includes('mom-4'), 'Mom newest photo must appear in 2x2 family collage');

  // 5. Push notification preview strips raw [COLOR_MISSION:...] and [FEED_COMMENT:...] prefixes
  assert.equal(
    formatFeedNotificationPreview(
      '[COLOR_MISSION:2026-W16:sunshine_yellow] 노란 개나리!',
      true
    ),
    '[노랑 챌린지] 노란 개나리!'
  );
  assert.equal(
    formatFeedNotificationPreview('[COLOR_MISSION:2026-W16:sky_blue]', true),
    '[파랑 챌린지] 사진을 올렸어요.'
  );
  assert.equal(
    formatFeedNotificationPreview('[FEED_COMMENT:uuid-1] 너무 멋져요!', false),
    '피드 댓글: 너무 멋져요!'
  );
  assert.equal(formatFeedNotificationPreview('', true), '새 사진을 올렸어요.');
});

test('buildWeeklyColorArchive groups weeks newest-first, tracks 12-color collection, determines statuses, and builds 2x2 collage + participant memos', () => {
  // 0. Empty / non-mission input
  const emptyArchive = buildWeeklyColorArchive([], {
    currentWeekKey: '2026-W16',
    totalMembers: 3,
  });
  assert.deepEqual(emptyArchive.collectedColorIds, []);
  assert.equal(emptyArchive.collectedCount, 0);
  assert.equal(emptyArchive.totalPaletteCount, 12);
  assert.deepEqual(emptyArchive.entries, []);
  assert.equal(formatWeekKeyLabel('2026-W02'), '2026년 2주차');
  assert.equal(formatWeekKeyLabel('2026-W16'), '2026년 16주차');

  // Build posts via buildFeedTimeline from raw messages across multiple weeks
  const rawMessages = [
    // Regular non-mission post (must be ignored by archive)
    {
      id: 'reg-1',
      room_id: 'family-group',
      profile_id: 'p-mom',
      text: '일반 피드 기록',
      image_url: 'https://example.com/reg.jpg',
      created_at: '2026-04-14T08:00:00.000Z',
    },
    // 2026-W16 (Current week, 1 of 2 members -> in_progress)
    {
      id: 'w16-mom',
      room_id: 'family-group',
      profile_id: 'p-mom',
      senderName: '엄마',
      text: '[COLOR_MISSION:2026-W16:sunshine_yellow] 아침 노란 계란말이',
      image_url: 'https://example.com/w16-mom.jpg',
      created_at: '2026-04-14T09:00:00.000Z',
    },
    // 2026-W15 (Past week, 2 of 2 members -> completed; Mom posted 4 photos, Dad posted 1 earlier)
    {
      id: 'w15-dad',
      room_id: 'family-group',
      profile_id: 'p-dad',
      senderName: '아빠',
      text: '[COLOR_MISSION:2026-W15:forest_green] 공원 산책길 초록 나무',
      image_url: 'https://example.com/w15-dad.jpg',
      created_at: '2026-04-07T08:00:00.000Z',
    },
    {
      id: 'w15-mom-1',
      room_id: 'family-group',
      profile_id: 'p-mom',
      senderName: '엄마',
      text: '[COLOR_MISSION:2026-W15:forest_green] 거실 화분 첫 잎',
      image_url: 'https://example.com/w15-mom1.jpg',
      created_at: '2026-04-07T09:00:00.000Z',
    },
    {
      id: 'w15-mom-2',
      room_id: 'family-group',
      profile_id: 'p-mom',
      senderName: '엄마',
      text: '[COLOR_MISSION:2026-W15:forest_green] 샐러드 점심',
      image_url: 'https://example.com/w15-mom2.jpg',
      created_at: '2026-04-07T10:00:00.000Z',
    },
    {
      id: 'w15-mom-3',
      room_id: 'family-group',
      profile_id: 'p-mom',
      senderName: '엄마',
      text: '[COLOR_MISSION:2026-W15:forest_green] 초록 머그컵',
      image_url: 'https://example.com/w15-mom3.jpg',
      created_at: '2026-04-07T11:00:00.000Z',
    },
    {
      id: 'w15-mom-4',
      room_id: 'family-group',
      profile_id: 'p-mom',
      senderName: '엄마',
      // Photo-only newest post for Mom -> memo should fall back to Mom's newest non-empty memo!
      text: '[COLOR_MISSION:2026-W15:forest_green]',
      image_url: 'https://example.com/w15-mom4.jpg',
      created_at: '2026-04-07T12:00:00.000Z',
    },
    // 2026-W14 (Past week, 1 of 2 members -> archived; photo-only without any memo)
    {
      id: 'w14-dad',
      room_id: 'family-group',
      profile_id: 'p-dad',
      senderName: '아빠',
      text: '[COLOR_MISSION:2026-W14:sky_blue]',
      image_url: 'https://example.com/w14-dad.jpg',
      created_at: '2026-04-01T10:00:00.000Z',
    },
    // 2026-W04 (Repeated sunshine_yellow from 12 weeks ago -> must NOT double-count collectedCount!)
    {
      id: 'w04-mom',
      room_id: 'family-group',
      profile_id: 'p-mom',
      senderName: '엄마',
      text: '[COLOR_MISSION:2026-W04:sunshine_yellow] 겨울 귤 노랑',
      image_url: 'https://example.com/w04-mom.jpg',
      created_at: '2026-01-20T10:00:00.000Z',
    },
    // Unknown colorId in 2025-W52 -> entry preserved, NOT counted in 12-color palette
    {
      id: 'w52-unknown',
      room_id: 'family-group',
      profile_id: 'p-mom',
      senderName: '엄마',
      text: '[COLOR_MISSION:2025-W52:unknown_neon] 테스트 컬러',
      image_url: 'https://example.com/w52.jpg',
      created_at: '2025-12-25T10:00:00.000Z',
    },
  ];

  const { posts } = buildFeedTimeline(rawMessages, {
    currentWeekKey: '2026-W16',
    totalMembers: 2,
  });

  const archive = buildWeeklyColorArchive(posts, {
    currentWeekKey: '2026-W16',
    totalMembers: 2,
  });

  // 1. 12-color collection deduplicated (sunshine_yellow, forest_green, sky_blue = 3)
  assert.equal(archive.collectedCount, 3);
  assert.equal(archive.totalPaletteCount, 12);
  assert.deepEqual(archive.collectedColorIds, [
    'sunshine_yellow',
    'forest_green',
    'sky_blue',
  ]);
  // collectedWeekByColorId points to newest week for repeated color
  assert.equal(archive.collectedWeekByColorId.sunshine_yellow, '2026-W16');

  // 2. Entries sorted newest-first across year boundary
  assert.deepEqual(
    archive.entries.map((e) => e.weekKey),
    ['2026-W16', '2026-W15', '2026-W14', '2026-W04', '2025-W52']
  );

  // 3. Status determinations
  const w16 = archive.entries[0];
  const w15 = archive.entries[1];
  const w14 = archive.entries[2];
  assert.equal(w16.status, 'in_progress');
  assert.equal(w16.weekLabel, '2026년 16주차');
  assert.equal(w15.status, 'completed');
  assert.equal(w15.isAllParticipated, true);
  assert.equal(w14.status, 'archived');
  assert.equal(w14.isAllParticipated, false);

  // 4. Current week becomes 'completed' once all members participate
  const archiveCurrentCompleted = buildWeeklyColorArchive(posts, {
    currentWeekKey: '2026-W16',
    totalMembers: 1,
  });
  assert.equal(archiveCurrentCompleted.entries[0].status, 'completed');

  // 5. totalMembers=0 never triggers false 'completed'
  const archiveZeroMembers = buildWeeklyColorArchive(posts, {
    currentWeekKey: '2026-W16',
    totalMembers: 0,
  });
  assert.equal(archiveZeroMembers.entries[0].status, 'in_progress');
  assert.equal(archiveZeroMembers.entries[1].status, 'archived');

  // 6. 2x2 collage prioritizes 1 newest photo per unique family member before duplicates
  const w15CollageIds = w15.collagePhotos.map((p) => p.postId);
  assert.equal(w15CollageIds.length, 4);
  assert.ok(w15CollageIds.includes('w15-dad'), 'Dad photo must be prioritized in 2x2 collage');
  assert.ok(w15CollageIds.includes('w15-mom-4'), 'Mom newest photo must be prioritized');

  // 7. Participant-level one-line memos (1 per participant, backfills non-empty caption if newest post is photo-only)
  assert.equal(w15.memos.length, 2);
  const momMemo = w15.memos.find((m) => m.senderKey === 'p-mom');
  const dadMemo = w15.memos.find((m) => m.senderKey === 'p-dad');
  assert.equal(momMemo?.text, '초록 머그컵');
  assert.equal(dadMemo?.text, '공원 산책길 초록 나무');

  // Photo-only participant still appears in memos with empty text for fallback display
  assert.equal(w14.memos.length, 1);
  assert.equal(w14.memos[0].text, '');

  // 8. UI integration static checks (ColorArchiveModal & FeedScreen header button)
  const feedSrc = fs.readFileSync(
    path.join(ROOT, 'components/FeedScreen.tsx'),
    'utf8'
  );
  const modalSrc = fs.readFileSync(
    path.join(ROOT, 'components/feed/ColorArchiveModal.tsx'),
    'utf8'
  );
  assert.equal(feedSrc.includes('buildWeeklyColorArchive'), true);
  assert.equal(feedSrc.includes('ColorArchiveModal'), true);
  assert.equal(feedSrc.includes('컬러 도감'), true);
  assert.equal(modalSrc.includes('우리 가족 12색 컬러 도감'), true);
  assert.equal(modalSrc.includes('lucide-react-native'), true);
  assert.equal(modalSrc.includes('#FF7E82'), false);
  assert.equal(modalSrc.includes('#F8F9FA'), false);
  assert.equal(modalSrc.includes('#F2F2F7'), false);
});

test('Color archive review hardening: case-insensitive colorId, timestamp-less order preservation, senderObj name fallback, ScrollView reset keys, and 360px layout guards', () => {
  // 1. Case-insensitive colorId resolves spec and counts toward 12-color collection
  assert.equal(getColorSpecById('SUNSHINE_YELLOW')?.id, 'sunshine_yellow');
  const upperParsed = parseColorMissionText('[COLOR_MISSION:2026-W16:SUNSHINE_YELLOW] 대문자 컬러');
  assert.equal(upperParsed?.colorSpec?.id, 'sunshine_yellow');

  // 2. Posts without createdAt preserve newest-first input order instead of reversing
  const noTsPosts = [
    {
      id: 'newest-no-ts',
      rawText: '[COLOR_MISSION:2026-W16:SUNSHINE_YELLOW] 최신 메모',
      bodyText: '최신 메모',
      image: 'https://example.com/new.jpg',
      colorMission: upperParsed,
      reactions: {},
      hearts: [],
      comments: [],
      senderKey: '550e8400-e29b-41d4-a716-446655440000',
      senderObj: { id: '550e8400-e29b-41d4-a716-446655440000', name: '할머니' },
      rawMessage: {},
    },
    {
      id: 'older-no-ts',
      rawText: '[COLOR_MISSION:2026-W16:sunshine_yellow] 이전 메모',
      bodyText: '이전 메모',
      image: 'https://example.com/old.jpg',
      colorMission: parseColorMissionText('[COLOR_MISSION:2026-W16:sunshine_yellow] 이전 메모'),
      reactions: {},
      hearts: [],
      comments: [],
      senderKey: '550e8400-e29b-41d4-a716-446655440000',
      senderObj: { id: '550e8400-e29b-41d4-a716-446655440000', name: '할머니' },
      rawMessage: {},
    },
  ];
  const noTsArchive = buildWeeklyColorArchive(noTsPosts, {
    currentWeekKey: '2026-W16',
    totalMembers: 2,
  });
  assert.equal(noTsArchive.collectedCount, 1);
  assert.deepEqual(noTsArchive.collectedColorIds, ['sunshine_yellow']);
  assert.equal(noTsArchive.entries[0].collagePhotos[0].postId, 'newest-no-ts');
  // 3. collagePhotos falls back to senderObj.name when senderName is omitted
  assert.equal(noTsArchive.entries[0].collagePhotos[0].senderName, '할머니');
  assert.equal(noTsArchive.entries[0].memos[0].text, '최신 메모');

  // 4. UI hardening static checks
  const modalSrc = fs.readFileSync(
    path.join(ROOT, 'components/feed/ColorArchiveModal.tsx'),
    'utf8'
  );
  const feedStylesSrc = fs.readFileSync(
    path.join(ROOT, 'components/feed/FeedStyles.ts'),
    'utf8'
  );
  const feedSrc = fs.readFileSync(
    path.join(ROOT, 'components/FeedScreen.tsx'),
    'utf8'
  );
  assert.equal(modalSrc.includes('key={`detail-${entry.weekKey}`}'), true);
  assert.equal(modalSrc.includes('key="archive-list"'), true);
  assert.equal(modalSrc.includes('e.stopPropagation()'), true);
  assert.equal(feedStylesSrc.includes('maxHeight: 440'), true);
  assert.equal(feedSrc.includes('looksLikeUuid'), true);
  assert.equal(
    feedSrc.includes('(${colorArchive.collectedCount}/${colorArchive.totalPaletteCount})'),
    true
  );
});

test('buildWeeklyColorArchive tracks repeat color counts, completed rounds, and quarter labels', () => {
  assert.equal(getQuarterLabelForWeekKey('2026-W05'), '2026년 1분기');
  assert.equal(getQuarterLabelForWeekKey('2026-W16'), '2026년 2분기');
  assert.equal(getQuarterLabelForWeekKey('2026-W30'), '2026년 3분기');
  assert.equal(getQuarterLabelForWeekKey('2026-W52'), '2026년 4분기');

  const fullCyclePosts = [
    ...WEEKLY_COLOR_PALETTE.map((c, idx) => ({
      id: `r1-${idx}`,
      rawText: `[COLOR_MISSION:2026-W${String(idx + 1).padStart(2, '0')}:${c.id}] 1회차`,
      bodyText: '1회차',
      image: `https://example.com/r1-${idx}.jpg`,
      colorMission: {
        weekKey: `2026-W${String(idx + 1).padStart(2, '0')}`,
        colorId: c.id,
        colorSpec: c,
        bodyText: '1회차',
      },
      reactions: {},
      hearts: [],
      comments: [],
      senderKey: 'p-mom',
      rawMessage: {},
    })),
    {
      id: 'r2-0',
      rawText: `[COLOR_MISSION:2026-W13:${WEEKLY_COLOR_PALETTE[0].id}] 2회차 노랑`,
      bodyText: '2회차 노랑',
      image: 'https://example.com/r2-0.jpg',
      colorMission: {
        weekKey: '2026-W13',
        colorId: WEEKLY_COLOR_PALETTE[0].id,
        colorSpec: WEEKLY_COLOR_PALETTE[0],
        bodyText: '2회차 노랑',
      },
      reactions: {},
      hearts: [],
      comments: [],
      senderKey: 'p-dad',
      rawMessage: {},
    },
    {
      id: 'r2-1',
      rawText: `[COLOR_MISSION:2026-W14:${WEEKLY_COLOR_PALETTE[1].id}] 2회차 초록`,
      bodyText: '2회차 초록',
      image: 'https://example.com/r2-1.jpg',
      colorMission: {
        weekKey: '2026-W14',
        colorId: WEEKLY_COLOR_PALETTE[1].id,
        colorSpec: WEEKLY_COLOR_PALETTE[1],
        bodyText: '2회차 초록',
      },
      reactions: {},
      hearts: [],
      comments: [],
      senderKey: 'p-dad',
      rawMessage: {},
    },
  ];

  const multiRoundArchive = buildWeeklyColorArchive(fullCyclePosts, {
    currentWeekKey: '2026-W14',
    totalMembers: 2,
  });
  assert.equal(multiRoundArchive.completedRounds, 1);
  assert.equal(multiRoundArchive.currentRound, 2);
  assert.equal(multiRoundArchive.currentRoundCollectedCount, 2);
  assert.equal(multiRoundArchive.collectedCountByColorId[WEEKLY_COLOR_PALETTE[0].id], 2);
  assert.equal(multiRoundArchive.collectedCountByColorId[WEEKLY_COLOR_PALETTE[2].id], 1);
});

test('Adaptive Bento Grid collage supports 1 to 10 family members with zero empty holes', () => {
  assert.equal(MAX_COLOR_COLLAGE_PHOTOS, 10);
  assert.deepEqual(getAdaptiveCollageRowCounts(0), [2, 2]);
  assert.deepEqual(getAdaptiveCollageRowCounts(1), [1]);
  assert.deepEqual(getAdaptiveCollageRowCounts(2), [2]);
  assert.deepEqual(getAdaptiveCollageRowCounts(3), [1, 2]);
  assert.deepEqual(getAdaptiveCollageRowCounts(4), [2, 2]);
  assert.deepEqual(getAdaptiveCollageRowCounts(5), [2, 3]);
  assert.deepEqual(getAdaptiveCollageRowCounts(6), [3, 3]);
  assert.deepEqual(getAdaptiveCollageRowCounts(7), [2, 2, 3]);
  assert.deepEqual(getAdaptiveCollageRowCounts(8), [2, 3, 3]);
  assert.deepEqual(getAdaptiveCollageRowCounts(9), [3, 3, 3]);
  assert.deepEqual(getAdaptiveCollageRowCounts(10), [3, 4, 3]);
  assert.deepEqual(getAdaptiveCollageRowCounts(15), [3, 4, 3]);

  // Every count 1..10 produces exact cell count matching photoCount and stays within bounds
  for (let n = 1; n <= 10; n++) {
    const rects = computeAdaptiveCollageRects(n, 700, 12);
    assert.equal(rects.length, n, `count=${n} should produce exactly ${n} cells`);
    for (const r of rects) {
      assert.ok(r.width > 0 && r.height > 0);
      assert.ok(r.x >= 0 && r.y >= 0);
      assert.ok(r.x + r.width <= 700.01);
      assert.ok(r.y + r.height <= 700.01);
    }
  }

  // Family scale collage limit: 1~4 -> 4, 5~10 -> N, 12 -> capped at 10
  assert.equal(computeWeeklyCollageLimit(2, 2), 4);
  assert.equal(computeWeeklyCollageLimit(3, 3), 4);
  assert.equal(computeWeeklyCollageLimit(7, 5), 7);
  assert.equal(computeWeeklyCollageLimit(10, 10), 10);
  assert.equal(computeWeeklyCollageLimit(14, 12), 10);

  // 10-member family: all 10 unique members' photos are included in weekly collage & archive
  const tenMessages = Array.from({ length: 10 }, (_, i) => ({
    id: `m-${i + 1}`,
    text: serializeColorMissionText('2026-W20', 'forest_green', `가족 ${i + 1}의 초록`),
    image: `https://example.com/green-${i + 1}.jpg`,
    profile_id: `member-${i + 1}`,
    senderName: `구성원${i + 1}`,
    created_at: `2026-05-12T0${i}:00:00Z`,
  }));

  const timeline = buildFeedTimeline(tenMessages, {
    currentWeekKey: '2026-W20',
    totalMembers: 10,
  });
  assert.equal(timeline.weeklyChallengeStats.isAllParticipated, true);
  assert.equal(timeline.weeklyChallengeStats.participantCount, 10);
  assert.equal(timeline.weeklyChallengeStats.collagePhotos.length, 10);

  const archive = buildWeeklyColorArchive(timeline.posts, {
    currentWeekKey: '2026-W20',
    totalMembers: 10,
  });
  assert.equal(archive.entries[0].collagePhotos.length, 10);
  assert.equal(archive.entries[0].status, 'completed');
});
