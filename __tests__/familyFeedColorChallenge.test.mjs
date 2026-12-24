import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  WEEKLY_COLOR_PALETTE,
  getColorSpecById,
  getIsoWeekInfo,
  getWeeklyColorChallenge,
  serializeColorMissionText,
  parseColorMissionText,
  serializeFeedCommentText,
  parseFeedCommentText,
  parseFeedMessage,
  formatFeedNotificationPreview,
  buildFeedTimeline,
  filterFeedPosts,
  COLOR_CHALLENGE_ALL_PARTICIPATED_POINTS,
} from '../components/feed/colorChallengeConstants.ts';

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

test('Tab bar, ChatScreen container, and FeedStyles preserve route compatibility and WCAG AA design tokens', () => {
  const shellSrc = fs.readFileSync(
    path.join(ROOT, 'components/app/AppNavigationShell.tsx'),
    'utf8'
  );
  const chatSrc = fs.readFileSync(
    path.join(ROOT, 'components/ChatScreen.tsx'),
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

  // ChatScreen keeps backwards-compatible named exports and integrates feed modules
  assert.equal(chatSrc.includes('parsePhotobookOrderData'), true);
  assert.equal(chatSrc.includes('ColorChallengeBanner'), true);
  assert.equal(chatSrc.includes('FeedPostCard'), true);
  assert.equal(chatSrc.includes('FeedComposerModal'), true);

  // FeedStyles enforces 1920px web maxWidth and zero legacy banned colors
  assert.equal(feedStylesSrc.includes('WEB_APP_MAX_WIDTH'), true);
  assert.equal(feedStylesSrc.includes('MODAL_SHEET_MAX_WIDTH'), true);
  assert.equal(feedStylesSrc.includes('colors.primaryCta'), true);
  assert.equal(feedStylesSrc.includes('#FF7E82'), false);
  assert.equal(feedStylesSrc.includes('#F8F9FA'), false);
  assert.equal(feedStylesSrc.includes('#F2F2F7'), false);

  // Optimistic temp-* posts must be guarded from heart/comment/delete until reconciled
  assert.equal(chatSrc.includes("post.id.startsWith('temp-')"), true);
  assert.equal(chatSrc.includes("postId.startsWith('temp-')"), true);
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
