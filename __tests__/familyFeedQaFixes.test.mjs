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

import {
  toggleMessageReactionWithFallback,
  markMessagesReadWithFallback,
  awardWeeklyColorChallengePointsWithFallback,
  buildWeeklyColorChallengeRewardReason,
} from '../services/atomicRpcService.ts';
const {
  parseFeedMessage,
  buildFeedTimeline,
  buildWeeklyColorArchive,
  filterFeedPosts,
  serializeEditedFeedPostText,
  shouldCollapseChallengeBannerByDefault,
} = await import('../components/feed/feedTimelineHelpers.ts');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const readSrc = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

test('Medium 1: supabase_schema.sql Section 34 hardens messages RLS (owner/admin UPDATE & DELETE) and defines secure RPCs', () => {
  const sql = readSrc('supabase_schema.sql');

  // Section 34 header & messages RLS policies
  assert.ok(sql.includes('-- 34. 가족 피드(messages) RLS 소유자 검증 강화'));
  assert.ok(sql.includes('DROP POLICY IF EXISTS "messages_family_isolation" ON public.messages;'));
  assert.ok(sql.includes('CREATE POLICY "messages_select_family" ON public.messages'));
  assert.ok(sql.includes('CREATE POLICY "messages_insert_self" ON public.messages'));
  assert.ok(sql.includes('CREATE POLICY "messages_update_owner" ON public.messages'));
  assert.ok(sql.includes('CREATE POLICY "messages_delete_owner" ON public.messages'));

  const updatePolicyIdx = sql.indexOf('CREATE POLICY "messages_update_owner"');
  const deletePolicyIdx = sql.indexOf('CREATE POLICY "messages_delete_owner"');
  const reactionFnIdx = sql.indexOf('CREATE OR REPLACE FUNCTION public.toggle_message_reaction(');
  const updateBlock = sql.slice(updatePolicyIdx, deletePolicyIdx);
  const deleteBlock = sql.slice(deletePolicyIdx, reactionFnIdx);

  assert.ok(updateBlock.includes('profile_id = auth.uid()'));
  assert.ok(updateBlock.includes('public.is_admin()'));
  assert.ok(deleteBlock.includes('profile_id = auth.uid()'));
  assert.ok(deleteBlock.includes('public.is_admin()'));

  // 3 new RPCs with SECURITY DEFINER, search_path, family isolation, and GRANT
  for (const fn of [
    'toggle_message_reaction',
    'mark_messages_read',
    'award_weekly_color_challenge_points',
  ]) {
    const start = sql.indexOf(`FUNCTION public.${fn}(`);
    const grant = sql.indexOf(`GRANT EXECUTE ON FUNCTION public.${fn}(`);
    assert.ok(start !== -1, `Missing RPC ${fn}`);
    assert.ok(grant !== -1 && grant > start, `Missing GRANT for ${fn}`);
    const body = sql.slice(start, grant);
    assert.ok(/SECURITY\s+DEFINER/i.test(body), `${fn} must be SECURITY DEFINER`);
    assert.ok(/SET\s+search_path\s*=\s*public/i.test(body), `${fn} must set search_path = public`);
    assert.ok(/public\.get_my_family_id\(\)/i.test(body), `${fn} must check family isolation`);
  }
});

test('Medium 1: toggleMessageReactionWithFallback & markMessagesReadWithFallback enforce RPC-first with safe PGRST202 fallback', async () => {
  // 1. Reaction RPC success -> never calls .from('messages')
  const rpcSuccessClient = {
    rpc: async (fn, params) => {
      assert.equal(fn, 'toggle_message_reaction');
      assert.equal(params.p_message_id, 'msg-1');
      assert.equal(params.p_emoji, '❤️');
      return { data: '오늘 저녁!\n[[REACT:{"❤️":["엄마"]}]]', error: null };
    },
    from: () => {
      throw new Error('Must not touch direct table update when RPC succeeds');
    },
  };
  const okRes = await toggleMessageReactionWithFallback(rpcSuccessClient, {
    messageId: 'msg-1',
    emoji: '❤️',
    actorName: '엄마',
    fallbackNextText: '오늘 저녁!\n[[REACT:{"❤️":["엄마"]}]]',
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.usedRpc, true);
  assert.equal(okRes.updatedText, '오늘 저녁!\n[[REACT:{"❤️":["엄마"]}]]');

  // 2. Reaction business error (FORBIDDEN_FAMILY) -> must NOT fall back
  const forbiddenClient = {
    rpc: async () => ({
      data: null,
      error: { code: 'P0001', message: 'FORBIDDEN_FAMILY: 소속 가족 게시글에만 공감할 수 있습니다.' },
    }),
    from: () => {
      throw new Error('Must not fall back on FORBIDDEN_FAMILY');
    },
  };
  const errRes = await toggleMessageReactionWithFallback(forbiddenClient, {
    messageId: 'msg-other',
    emoji: '❤️',
    actorName: '엄마',
    fallbackNextText: 'tampered',
  });
  assert.equal(errRes.ok, false);
  assert.equal(errRes.errorCode, 'FORBIDDEN_FAMILY');

  // 3. Reaction RPC missing (PGRST202) -> falls back to messages.update
  let fallbackUpdated = null;
  const missingRpcClient = {
    rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'not found' } }),
    from: (table) => ({
      update: (payload) => ({
        eq: async (col, val) => {
          fallbackUpdated = { table, payload, col, val };
          return { error: null };
        },
      }),
    }),
  };
  const fbRes = await toggleMessageReactionWithFallback(missingRpcClient, {
    messageId: 'msg-2',
    emoji: '❤️',
    actorName: '아빠',
    fallbackNextText: '안녕\n[[REACT:{"❤️":["아빠"]}]]',
  });
  assert.equal(fbRes.ok, true);
  assert.equal(fbRes.usedRpc, false);
  assert.deepEqual(fallbackUpdated, {
    table: 'messages',
    payload: { text: '안녕\n[[REACT:{"❤️":["아빠"]}]]' },
    col: 'id',
    val: 'msg-2',
  });

  // 4. markMessagesReadWithFallback uses RPC on success and handles empty array
  const emptyRead = await markMessagesReadWithFallback(rpcSuccessClient, {
    messageIds: [],
    userId: 'u-1',
  });
  assert.equal(emptyRead.ok, true);
  assert.equal(emptyRead.updatedCount, 0);

  const readRpcClient = {
    rpc: async (fn, params) => {
      assert.equal(fn, 'mark_messages_read');
      assert.deepEqual(params.p_message_ids, ['m1', 'm2']);
      return { data: 2, error: null };
    },
    from: () => {
      throw new Error('Should not call .from() when mark_messages_read succeeds');
    },
  };
  const readOk = await markMessagesReadWithFallback(readRpcClient, {
    messageIds: ['m1', 'm2'],
    userId: 'u-1',
  });
  assert.equal(readOk.ok, true);
  assert.equal(readOk.usedRpc, true);
  assert.equal(readOk.updatedCount, 2);
});

test('Medium 2: Minigame record sharing sends plain feed messages (not [포토북카드]) and updates copy to 가족 피드', () => {
  const appSrc = readSrc('App.tsx');
  const smallTalkSrc = readSrc('components/SmallTalkScreen.tsx');
  const bubbleSrc = readSrc('components/minigames/BubblePopGame.tsx');
  const snackSrc = readSrc('components/minigames/SnackCatchGame.tsx');

  // App passes handleSendMessage to SmallTalkScreen
  assert.ok(appSrc.includes('onSendMessage={actions.handleSendMessage}'));
  // SmallTalkScreen routes minigame shares via onSendMessage({ text: msg, roomId: 'family-group' })
  assert.ok(smallTalkSrc.includes("onSendMessage({ text: msg, roomId: 'family-group' })"));

  // Minigame alerts & button copy updated from 단톡방 to 가족 피드
  for (const [name, src] of [
    ['BubblePopGame', bubbleSrc],
    ['SnackCatchGame', snackSrc],
  ]) {
    assert.equal(src.includes('단톡방'), false, `${name} must not contain legacy 단톡방 copy`);
    assert.ok(src.includes('가족 피드에 공유 완료'), `${name} missing updated alert title`);
    assert.ok(src.includes('가족 피드에 기록 자랑하기'), `${name} missing updated button label`);
  }

  // Legacy mis-wrapped minigame [포토북카드] messages unwrap cleanly while real photobook orders stay intact
  const legacyMinigameCard =
    '[포토북카드] {"bookTitle":"🍉 [과일 슬라이스 기록 공유] 아빠님이 1,200점을 달성했어요!"}';
  assert.equal(
    parseFeedMessage(legacyMinigameCard).bodyText,
    '🍉 [과일 슬라이스 기록 공유] 아빠님이 1,200점을 달성했어요!'
  );
  const realPhotobookCard =
    '[포토북카드] {"bookTitle":"우리 가족 봄 이야기","volume":"Vol. 1","totalPrice":18000}';
  assert.equal(
    parseFeedMessage(realPhotobookCard).bodyText,
    '포토북 주문: 우리 가족 봄 이야기'
  );
});

test('Medium 3: awardWeeklyColorChallengePointsWithFallback blocks multi-device duplicate +30P via RPC and point_transactions fallback', async () => {
  assert.equal(
    buildWeeklyColorChallengeRewardReason('2026-w16', '노랑'),
    '주간 컬러 챌린지 전원 달성 (2026-W16 · 노랑)'
  );

  // 1. Atomic RPC first award
  const rpcAwardClient = {
    rpc: async (fn, params) => {
      assert.equal(fn, 'award_weekly_color_challenge_points');
      assert.equal(params.p_week_key, '2026-W16');
      assert.equal(params.p_points, 30);
      return {
        data: [{ new_balance: 150, applied_delta: 30, already_awarded: false, tx_id: 'tx-1' }],
        error: null,
      };
    },
    from: () => {
      throw new Error('Must not query tables when RPC succeeds');
    },
  };
  const firstRes = await awardWeeklyColorChallengePointsWithFallback(rpcAwardClient, {
    familyId: 'fam-1',
    weekKey: '2026-W16',
    colorName: '노랑',
    points: 30,
    userName: '엄마',
  });
  assert.equal(firstRes.ok, true);
  assert.equal(firstRes.alreadyAwarded, false);
  assert.equal(firstRes.appliedDelta, 30);
  assert.equal(firstRes.newBalance, 150);

  // 2. Atomic RPC 2nd device simultaneous request -> already_awarded=true, applied_delta=0
  const rpcDupClient = {
    rpc: async () => ({
      data: [{ new_balance: 150, applied_delta: 0, already_awarded: true, tx_id: null }],
      error: null,
    }),
    from: () => {
      throw new Error('Must not fall back on already_awarded');
    },
  };
  let fallbackCalled = 0;
  const dupRes = await awardWeeklyColorChallengePointsWithFallback(rpcDupClient, {
    familyId: 'fam-1',
    weekKey: '2026-W16',
    colorName: '노랑',
    points: 30,
    onFallbackAward: () => {
      fallbackCalled += 1;
    },
  });
  assert.equal(dupRes.ok, true);
  assert.equal(dupRes.alreadyAwarded, true);
  assert.equal(dupRes.appliedDelta, 0);
  assert.equal(fallbackCalled, 0);

  // 3. PGRST202 fallback: existing point_transactions row blocks duplicate award
  const createQueryBuilder = (rows) => {
    const qb = {
      select: () => qb,
      eq: () => qb,
      ilike: () => qb,
      limit: async () => ({ data: rows, error: null }),
    };
    return qb;
  };
  const fallbackDupClient = {
    rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'not found' } }),
    from: () => createQueryBuilder([{ id: 'tx-existing', title: '주간 컬러 챌린지 전원 달성 (2026-W16 · 노랑)' }]),
  };
  const fbDupRes = await awardWeeklyColorChallengePointsWithFallback(fallbackDupClient, {
    familyId: 'fam-1',
    weekKey: '2026-W16',
    colorName: '노랑',
    points: 30,
    onFallbackAward: () => {
      fallbackCalled += 1;
    },
  });
  assert.equal(fbDupRes.ok, true);
  assert.equal(fbDupRes.usedRpc, false);
  assert.equal(fbDupRes.alreadyAwarded, true);
  assert.equal(fbDupRes.appliedDelta, 0);
  assert.equal(fallbackCalled, 0);

  // 4. PGRST202 fallback: no existing row -> calls onFallbackAward exactly once with weekKey in reason
  let capturedReason = '';
  const fallbackFreshClient = {
    rpc: async () => ({ data: null, error: { code: 'PGRST202', message: 'not found' } }),
    from: () => createQueryBuilder([]),
  };
  const fbFreshRes = await awardWeeklyColorChallengePointsWithFallback(fallbackFreshClient, {
    familyId: 'fam-1',
    weekKey: '2026-W16',
    colorName: '노랑',
    points: 30,
    onFallbackAward: async (pts, reason) => {
      fallbackCalled += 1;
      capturedReason = reason;
      assert.equal(pts, 30);
      return true;
    },
  });
  assert.equal(fbFreshRes.ok, true);
  assert.equal(fbFreshRes.alreadyAwarded, false);
  assert.equal(fbFreshRes.appliedDelta, 30);
  assert.equal(fallbackCalled, 1);
  assert.ok(capturedReason.includes('2026-W16'));
});

test('Medium 4: Color challenge requires photo in FeedComposerModal, buildFeedTimeline, buildWeeklyColorArchive, and filterFeedPosts', () => {
  const rawMessages = [
    // Mom posted WITH photo -> counts!
    {
      id: 'photo-post',
      room_id: 'family-group',
      profile_id: 'p-mom',
      senderName: '엄마',
      text: '[COLOR_MISSION:2026-W16:sunshine_yellow] 노란 개나리',
      image_url: 'https://example.com/yellow.jpg',
      created_at: '2026-04-14T10:00:00.000Z',
    },
    // Dad posted text-only WITHOUT photo -> must NOT count toward participation, +30P, collage, or 12-color archive!
    {
      id: 'text-only-mission',
      room_id: 'family-group',
      profile_id: 'p-dad',
      senderName: '아빠',
      text: '[COLOR_MISSION:2026-W16:sunshine_yellow] 사진 없이 글만 올림',
      image_url: null,
      created_at: '2026-04-14T11:00:00.000Z',
    },
    // Past week text-only color mission -> must NOT collect forest_green in 12-color archive!
    {
      id: 'past-text-only',
      room_id: 'family-group',
      profile_id: 'p-dad',
      senderName: '아빠',
      text: '[COLOR_MISSION:2026-W15:forest_green] 초록색 글만',
      image_url: '',
      created_at: '2026-04-07T11:00:00.000Z',
    },
  ];

  const { posts, weeklyChallengeStats } = buildFeedTimeline(rawMessages, {
    currentWeekKey: '2026-W16',
    totalMembers: 2,
  });

  // Only Mom's photo post counts for 2026-W16 -> 1/2 (NOT all participated!)
  assert.equal(weeklyChallengeStats.participantCount, 1);
  assert.deepEqual(weeklyChallengeStats.participantKeys, ['p-mom']);
  assert.equal(weeklyChallengeStats.missionPostsCount, 1);
  assert.equal(weeklyChallengeStats.isAllParticipated, false);
  assert.equal(weeklyChallengeStats.collagePhotos.length, 1);

  // Weekly filter chip shows only photo-attached color challenge posts
  const weeklyFiltered = filterFeedPosts(posts, 'weekly_color', '2026-W16');
  assert.deepEqual(
    weeklyFiltered.map((p) => p.id),
    ['photo-post']
  );

  // 12-color archive only collects sunshine_yellow (ignores text-only forest_green!)
  const archive = buildWeeklyColorArchive(posts, {
    currentWeekKey: '2026-W16',
    totalMembers: 2,
  });
  assert.equal(archive.collectedCount, 1);
  assert.deepEqual(archive.collectedColorIds, ['sunshine_yellow']);
  assert.deepEqual(
    archive.entries.map((e) => e.weekKey),
    ['2026-W16']
  );
  assert.equal(archive.entries[0].isAllParticipated, false);

  // FeedComposerModal UI enforcement
  const composerSrc = readSrc('components/feed/FeedComposerModal.tsx');
  assert.ok(composerSrc.includes('requiresPhotoForChallenge'));
  assert.ok(composerSrc.includes('isColorChallenge ? Boolean(photoUri)'));
  assert.ok(composerSrc.includes('사진을 첨부해 주세요'));
  assert.ok(composerSrc.includes('challengePhotoNotice'));
});

test('Minor QA fixes: legacy copy cleanup, feed loading guard, and parents large-font mode in Family Feed', () => {
  const photobookStudioSrc = readSrc('components/PhotobookStudioScreen.tsx');
  const photobookEditorSrc = readSrc('components/photobook/PhotobookEditorModals.tsx');
  const familySrc = readSrc('components/FamilyScreen.tsx');
  const syncSrc = readSrc('hooks/useFamilyRealtimeSync.ts');
  const appSrc = readSrc('App.tsx');
  const feedSrc = readSrc('components/FeedScreen.tsx');
  const postCardSrc = readSrc('components/feed/FeedPostCard.tsx');
  const bannerSrc = readSrc('components/feed/ColorChallengeBanner.tsx');

  // 1. Legacy copy cleaned up
  assert.equal(photobookStudioSrc.includes('가족 채팅방'), false);
  assert.ok(photobookStudioSrc.includes('가족 피드나 갤러리'));
  assert.equal(photobookEditorSrc.includes('채팅방'), false);
  assert.ok(photobookEditorSrc.includes('가족 피드 공유 사진'));
  assert.equal(familySrc.includes('장보기 미션'), false);
  assert.ok(familySrc.includes('집안일 미션'));

  // 2. Loading guard prevents empty feed flash right after login
  assert.ok(syncSrc.includes('isMessagesReady'));
  assert.ok(appSrc.includes('isLoading={!sync.isMessagesReady}'));
  assert.ok(feedSrc.includes('if (isLoading && posts.length === 0)'));
  assert.ok(feedSrc.includes('ActivityIndicator'));

  // 3. Parents mode (scaleHomeFont) applied across FeedScreen, FeedPostCard, ColorChallengeBanner
  assert.ok(feedSrc.includes('scaleHomeFont'));
  assert.ok(feedSrc.includes('subscribeHomeModeChanges'));
  assert.ok(postCardSrc.includes('scaleHomeFont'));
  assert.ok(bannerSrc.includes('scaleHomeFont'));
});

test('Review hardening: SQL point cap & ISO week guard, single-line REACT regex, whitespace image rejection, and deterministic rollback', () => {
  const sql = readSrc('supabase_schema.sql');
  const actionsSrc = readSrc('hooks/useFamilyActions.ts');
  const feedSrc = readSrc('components/FeedScreen.tsx');

  // 1. award_weekly_color_challenge_points caps p_points at 30 and validates ISO week format (blocks LIKE wildcard & point minting)
  const awardStart = sql.indexOf('FUNCTION public.award_weekly_color_challenge_points(');
  const awardEnd = sql.indexOf('GRANT EXECUTE ON FUNCTION public.award_weekly_color_challenge_points(');
  const awardBody = sql.slice(awardStart, awardEnd);
  assert.ok(awardBody.includes('LEAST(30, GREATEST(0, COALESCE(p_points, 30)))'));
  assert.ok(awardBody.includes("v_week_key !~ '^[0-9]{4}-W(0[1-9]|[1-4][0-9]|5[0-3])$'"));

  // 2. toggle_message_reaction uses non-multiline regex with trailing whitespace tolerance
  const reactStart = sql.indexOf('FUNCTION public.toggle_message_reaction(');
  const reactEnd = sql.indexOf('GRANT EXECUTE ON FUNCTION public.toggle_message_reaction(');
  const reactBody = sql.slice(reactStart, reactEnd);
  assert.ok(reactBody.includes("[^\\\\r\\\\n]*"));
  assert.equal(reactBody.includes("(\\{.*\\})"), false);

  // 3. React 19 deterministic rollback: FeedScreen passes post.rawText -> handleToggleMessageReaction(explicitPreviousText)
  assert.ok(actionsSrc.includes('explicitPreviousText?: string'));
  assert.ok(feedSrc.includes('post.rawText'));

  // 4. Whitespace-only image URIs are rejected in buildWeeklyColorArchive and filterFeedPosts
  const whitespaceMissionPost = {
    id: 'ws-img-post',
    rawText: '[COLOR_MISSION:2026-W16:sunshine_yellow] 공백 이미지',
    bodyText: '공백 이미지',
    image: '   ',
    colorMission: {
      weekKey: '2026-W16',
      colorId: 'sunshine_yellow',
      colorSpec: null,
      bodyText: '공백 이미지',
    },
    reactions: {},
    hearts: [],
    comments: [],
    senderKey: 'p-dad',
  };
  assert.deepEqual(filterFeedPosts([whitespaceMissionPost], 'weekly_color', '2026-W16'), []);
  const wsArchive = buildWeeklyColorArchive([whitespaceMissionPost], {
    currentWeekKey: '2026-W16',
    totalMembers: 1,
  });
  assert.equal(wsArchive.collectedCount, 0);
  assert.equal(wsArchive.entries.length, 0);
});

test('Feed UX improvements: serializeEditedFeedPostText preserves color prefix & reactions with [[EDITED]], and shouldCollapseChallengeBannerByDefault works accurately', () => {
  // 1. Color mission + existing reactions preserved, body replaced, [[EDITED]] attached
  const rawMissionWithReact =
    '[COLOR_MISSION:2026-W16:sunshine_yellow] 원래 본문 오타\n[[REACT:{"❤️":["엄마","아빠"]}]]';
  const editedMission = serializeEditedFeedPostText(rawMissionWithReact, '수정된 예쁜 본문');
  const parsedEdited = parseFeedMessage(editedMission);
  assert.equal(parsedEdited.colorMission?.weekKey, '2026-W16');
  assert.equal(parsedEdited.colorMission?.colorId, 'sunshine_yellow');
  assert.equal(parsedEdited.bodyText, '수정된 예쁜 본문');
  assert.deepEqual(parsedEdited.hearts, ['엄마', '아빠']);
  assert.equal(parsedEdited.isEdited, true);

  // 2. Re-editing an already-edited post does NOT duplicate [[EDITED]]
  const editedTwice = serializeEditedFeedPostText(editedMission, '두 번째 수정 본문');
  assert.equal((editedTwice.match(/\[\[EDITED\]\]/g) || []).length, 1);
  const parsedTwice = parseFeedMessage(editedTwice);
  assert.equal(parsedTwice.bodyText, '두 번째 수정 본문');
  assert.deepEqual(parsedTwice.hearts, ['엄마', '아빠']);
  assert.equal(parsedTwice.isEdited, true);

  // 3. Plain post without reactions
  const plainEdited = serializeEditedFeedPostText('원본 텍스트', '고친 텍스트');
  const parsedPlain = parseFeedMessage(plainEdited);
  assert.equal(parsedPlain.colorMission, null);
  assert.equal(parsedPlain.bodyText, '고친 텍스트');
  assert.deepEqual(parsedPlain.hearts, []);
  assert.equal(parsedPlain.isEdited, true);

  // 4. Banner default collapse logic
  const partialStats = {
    weekKey: '2026-W16',
    participantKeys: ['uuid-mom-1'],
    participantCount: 1,
    totalMembers: 3,
    isAllParticipated: false,
    missionPostsCount: 1,
    collagePhotos: [],
  };
  assert.equal(shouldCollapseChallengeBannerByDefault(partialStats, ['uuid-mom-1']), true);
  assert.equal(shouldCollapseChallengeBannerByDefault(partialStats, ['UUID-MOM-1']), true);
  assert.equal(shouldCollapseChallengeBannerByDefault(partialStats, ['uuid-dad-2']), false);
  assert.equal(
    shouldCollapseChallengeBannerByDefault({ ...partialStats, isAllParticipated: true }, ['uuid-dad-2']),
    true
  );
  assert.equal(shouldCollapseChallengeBannerByDefault(null, ['uuid-mom-1']), false);

  // 5. Static wiring checks for all 4 improvements
  const postCardSrc = readSrc('components/feed/FeedPostCard.tsx');
  const bannerSrc = readSrc('components/feed/ColorChallengeBanner.tsx');
  const feedSrc = readSrc('components/FeedScreen.tsx');
  const studioSrc = readSrc('components/PhotobookStudioScreen.tsx');
  const actionsSrc = readSrc('hooks/useFamilyActions.ts');

  assert.ok(!postCardSrc.includes('포토북에 담기'));
  assert.ok(postCardSrc.includes('수정됨'));
  assert.ok(bannerSrc.includes('defaultCollapsed'));
  assert.ok(bannerSrc.includes('펼치기'));
  assert.ok(feedSrc.includes('emptyCtaBtn'));
  assert.ok(feedSrc.includes('serializeEditedFeedPostText'));
  assert.ok(studioSrc.includes('pendingPhotobookPhoto'));
  assert.ok(actionsSrc.includes('handleEditMessage'));
});
