import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  isValidCalendarDate,
  isValidUuid,
  isCalendarEventOngoing,
} from '../utils/dateValidation.ts';
import { getKoreanParticle, withKoreanParticle } from '../utils/koreanParticles.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('isValidCalendarDate rejects non-existent dates like 2026-13-45 and non-leap Feb 29', () => {
  assert.equal(isValidCalendarDate('2026-13-45'), false);
  assert.equal(isValidCalendarDate('2026-02-29'), false);
  assert.equal(isValidCalendarDate('2026-04-31'), false);
  assert.equal(isValidCalendarDate('2026-00-10'), false);
  assert.equal(isValidCalendarDate('2026-10-00'), false);
  assert.equal(isValidCalendarDate('2026-1-5'), false);
  assert.equal(isValidCalendarDate(''), false);
  assert.equal(isValidCalendarDate(null), false);
  assert.equal(isValidCalendarDate(undefined), false);

  assert.equal(isValidCalendarDate('2026-08-03'), true);
  assert.equal(isValidCalendarDate('2024-02-29'), true); // leap year
  assert.equal(isValidCalendarDate('2026-12-31'), true);
});

test('isValidUuid distinguishes real UUIDs from optimistic/local event IDs', () => {
  assert.equal(isValidUuid('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidUuid('evt-1734840000000-ab12c'), false);
  assert.equal(isValidUuid('1'), false);
  assert.equal(isValidUuid('undefined'), false);
  assert.equal(isValidUuid(''), false);
  assert.equal(isValidUuid(null), false);
});

test('AuthScreen removes MOCKED-CODE fallback entry and formats RLS errors in Korean', () => {
  const src = fs.readFileSync(path.join(ROOT, 'screens/AuthScreen.tsx'), 'utf8');
  assert.equal(src.includes("family_code: 'MOCKED-CODE'"), false);
  assert.equal(src.includes('formatAuthErrorMessage'), true);
  assert.equal(src.includes("code === '42501'"), true);
});

test('useAuthAndSystem blocks success alert when delete_user_account RPC fails and avoids session-only error logger userId', () => {
  const src = fs.readFileSync(path.join(ROOT, 'hooks/useAuthAndSystem.ts'), 'utf8');
  assert.equal(src.includes("userId: profile?.id || null"), true);
  assert.equal(src.includes("const { error: rpcError } = await supabase.rpc('delete_user_account')"), true);
  assert.equal(src.includes('delete_account_rpc'), true);

  const sql = fs.readFileSync(path.join(ROOT, 'supabase_schema.sql'), 'utf8');
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.delete_user_account\(\)/);
  assert.match(sql, /IF v_uid IS NULL THEN[\s\S]*RAISE EXCEPTION/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.delete_user_account\(\) TO authenticated;/);
});

test('InteriorScreen guarantees finally cleanup for isGenerating and separates emoji vs AI loading copy', () => {
  const screenSrc = fs.readFileSync(path.join(ROOT, 'components/InteriorScreen.tsx'), 'utf8');
  const modalSrc = fs.readFileSync(path.join(ROOT, 'components/interior/InteriorModals.tsx'), 'utf8');
  const engineSrc = fs.readFileSync(path.join(ROOT, 'components/PetmongGameEngine.tsx'), 'utf8');

  assert.equal(screenSrc.includes("setGeneratingMode('emoji')"), true);
  assert.equal(screenSrc.includes('finally {\n        setIsGenerating(false);\n        setGeneratingMode(\'idle\');'), true);
  assert.equal(modalSrc.includes("generatingMode === 'emoji'"), true);
  assert.equal(engineSrc.includes('setSpriteImageFailed(true)'), true);
});

test('HomeScreen removes hardcoded 4-member dummy fallback and FamilyModals enforces trim min length', () => {
  const homeSrc = fs.readFileSync(path.join(ROOT, 'components/HomeScreen.tsx'), 'utf8');
  const familySrc = fs.readFileSync(path.join(ROOT, 'components/FamilyScreen.tsx'), 'utf8');
  const familyModalsSrc = fs.readFileSync(path.join(ROOT, 'components/family/FamilyModals.tsx'), 'utf8');
  const geminiSrc = fs.readFileSync(path.join(ROOT, 'services/geminiService.ts'), 'utf8');

  assert.equal(homeSrc.includes("{ id: 'm1', name: '엄마'"), false);
  assert.equal(familySrc.includes('displayFamilyMembers'), true);
  assert.equal(familyModalsSrc.includes('MIN_FEEDBACK_LENGTH'), true);
  assert.equal(familyModalsSrc.includes('(필수 · 5자 이상)'), true);
  assert.equal(familyModalsSrc.includes('개선 의견 (선택)'), false);
  assert.equal(geminiSrc.includes('storybookPrologueSubject'), true);
  assert.equal(geminiSrc.includes('essayPrologueSubject'), true);
  assert.equal(geminiSrc.includes('${memberNames} 가족이'), false);
});

test('Review hardening: UUID guards on profile updates, offline petmong creation, and viewport clamping', () => {
  const authHookSrc = fs.readFileSync(path.join(ROOT, 'hooks/useAuthAndSystem.ts'), 'utf8');
  const interiorSrc = fs.readFileSync(path.join(ROOT, 'components/InteriorScreen.tsx'), 'utf8');
  const engineSrc = fs.readFileSync(path.join(ROOT, 'components/PetmongGameEngine.tsx'), 'utf8');
  const actionsSrc = fs.readFileSync(path.join(ROOT, 'hooks/useFamilyActions.ts'), 'utf8');

  assert.equal(authHookSrc.includes('isValidUuid(formatted.id)'), true);
  assert.equal(authHookSrc.includes('isValidUuid(session?.user?.id)'), true);
  assert.equal(interiorSrc.includes('canPersistRemotely'), true);
  assert.equal(engineSrc.includes('const maxPetX = Math.max(16, Math.round(roomWidth - 156))'), true);
  assert.equal(actionsSrc.includes('return { ok: true, awardedPoints: actualAwardedPoints }'), true);
});

test('koreanParticles chooses natural Korean particles for batchim, rieul, digits, and emojis', () => {
  assert.equal(withKoreanParticle('과일 슬라이스', '을/를'), '과일 슬라이스를');
  assert.equal(withKoreanParticle('버블 팝', '을/를'), '버블 팝을');
  assert.equal(withKoreanParticle('몽이', '이/가'), '몽이가');
  assert.equal(withKoreanParticle('반려몽', '이/가'), '반려몽이');
  assert.equal(withKoreanParticle('초코', '은/는'), '초코는');
  assert.equal(withKoreanParticle('구름', '은/는'), '구름은');
  assert.equal(withKoreanParticle('초코', '과/와'), '초코와');
  assert.equal(withKoreanParticle('반려몽', '과/와'), '반려몽과');
  assert.equal(withKoreanParticle('구름', '으로/로'), '구름으로');
  assert.equal(withKoreanParticle('하늘', '으로/로'), '하늘로');
  assert.equal(withKoreanParticle('초코', '으로/로'), '초코로');
  assert.equal(withKoreanParticle('P.1', '으로/로'), 'P.1로');
  assert.equal(withKoreanParticle('P.2', '으로/로'), 'P.2로');
  assert.equal(withKoreanParticle('P.3', '으로/로'), 'P.3으로');
  assert.equal(withKoreanParticle('P.7', '으로/로'), 'P.7로');
  assert.equal(withKoreanParticle('P.10', '으로/로'), 'P.10으로');
  assert.equal(withKoreanParticle('우리 가족 포토북 📖', '은/는'), '우리 가족 포토북 📖은');
  assert.equal(withKoreanParticle('몽이', '이의/의'), '몽이의');
  assert.equal(withKoreanParticle('구름', '이의/의'), '구름이의');
  assert.equal(withKoreanParticle('초코', '이의/의'), '초코의');
  assert.equal(getKoreanParticle('', '을/를'), '를');
});

test('isCalendarEventOngoing accurately checks current time for single-day and multi-day events', () => {
  // 2026-08-03 15:00 local time
  const afternoon = new Date(2026, 7, 3, 15, 0, 0);
  // 2026-08-03 19:30 local time
  const evening = new Date(2026, 7, 3, 19, 30, 0);
  // 2026-08-03 21:00 local time
  const night = new Date(2026, 7, 3, 21, 0, 0);

  // Single-day 19:00 event should NOT be ongoing at 15:00 or 21:00, ONLY at 19:00~19:59
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '19:00' }, afternoon), false);
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '19:00' }, evening), true);
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '19:00' }, night), false);

  // Time range "14:00 ~ 16:00"
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '14:00 ~ 16:00' }, afternoon), true);
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '14:00 ~ 16:00' }, evening), false);

  // Korean AM/PM & 시/분 formats
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '오후 7:00' }, afternoon), false);
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '오후 7:00' }, evening), true);
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '오후 7시' }, afternoon), false);
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '오후 7시' }, evening), true);
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '19시 30분' }, evening), true);
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '19시 30분' }, night), false);

  // All-day vs unspecified time
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '종일' }, afternoon), true);
  assert.equal(isCalendarEventOngoing({ date: '2026-08-03', time: '시간 미정' }, afternoon), false);

  // Multi-day event
  assert.equal(
    isCalendarEventOngoing({ date: '2026-08-01', endDate: '2026-08-05', time: '19:00' }, afternoon),
    true
  );
  // Multi-day event ending today with explicit end time (ended at 14:00)
  assert.equal(
    isCalendarEventOngoing({ date: '2026-08-01', endDate: '2026-08-03', time: '10:00 ~ 14:00' }, afternoon),
    false
  );
  assert.equal(
    isCalendarEventOngoing({ date: '2026-08-01', endDate: '2026-08-03', time: '10:00 ~ 16:00' }, afternoon),
    true
  );
  // Multi-day event starting today at 19:00
  assert.equal(
    isCalendarEventOngoing({ date: '2026-08-03', endDate: '2026-08-05', time: '19:00' }, afternoon),
    false
  );
  assert.equal(
    isCalendarEventOngoing({ date: '2026-08-03', endDate: '2026-08-05', time: '19:00' }, evening),
    true
  );

  // Future or past dates
  assert.equal(isCalendarEventOngoing({ date: '2026-08-04', time: '15:00' }, afternoon), false);
  assert.equal(isCalendarEventOngoing({ date: '2026-08-02', time: '15:00' }, afternoon), false);
});

test('2nd QA fixes: Gemini 3.5 Flash-Lite, location memo sharing, +30P modal, web order confirm, and UI polish', () => {
  const geminiSrc = fs.readFileSync(path.join(ROOT, 'services/geminiService.ts'), 'utf8');
  const proxySrc = fs.readFileSync(path.join(ROOT, 'supabase/functions/gemini-proxy/index.ts'), 'utf8');
  const locHookSrc = fs.readFileSync(path.join(ROOT, 'components/chat/useChatAttachments.ts'), 'utf8');
  const richCardSrc = fs.readFileSync(path.join(ROOT, 'components/chat/ChatRichCards.tsx'), 'utf8');
  const navShellSrc = fs.readFileSync(path.join(ROOT, 'components/app/AppNavigationShell.tsx'), 'utf8');
  const orderModalSrc = fs.readFileSync(path.join(ROOT, 'components/photobook/PhotobookOrderModal.tsx'), 'utf8');
  const smallTalkModalsSrc = fs.readFileSync(path.join(ROOT, 'components/smalltalk/SmallTalkModals.tsx'), 'utf8');
  const calendarSrc = fs.readFileSync(path.join(ROOT, 'components/CalendarScreen.tsx'), 'utf8');
  const authSrc = fs.readFileSync(path.join(ROOT, 'screens/AuthScreen.tsx'), 'utf8');
  const homeSrc = fs.readFileSync(path.join(ROOT, 'components/HomeScreen.tsx'), 'utf8');
  const petEngineSrc = fs.readFileSync(path.join(ROOT, 'components/PetmongGameEngine.tsx'), 'utf8');

  // 1. Gemini 3.5 Flash-Lite + text fallback loop
  assert.equal(geminiSrc.includes("export const GEMINI_TEXT_MODEL = 'gemini-3.5-flash-lite'"), true);
  assert.equal(geminiSrc.includes('[...GEMINI_TEXT_FALLBACK_MODELS]'), true);
  assert.equal(proxySrc.includes("'gemini-3.5-flash-lite'"), true);

  // 2. Location memo fallback without permission/coords
  assert.equal(locHookSrc.includes('hasCoords: false'), true);
  assert.equal(richCardSrc.includes('GPS 좌표 없이 장소 메모로 공유됨'), true);
  assert.equal(richCardSrc.includes('{hasCoords && ('), true);

  // 3. Smalltalk celebration points +30P
  assert.equal(navShellSrc.includes('+30 포인트 적립!'), true);
  assert.equal(navShellSrc.includes('+100 포인트 적립!'), false);

  // 4. Photobook empty page alert has style: 'cancel' on navigate button so web confirm can proceed
  assert.match(orderModalSrc, /이동`,\s*style:\s*'cancel'/);

  // 5-1. Smalltalk edit modal placeholder & edit mode
  assert.equal(smallTalkModalsSrc.includes('가족에게 전할 따뜻한 마음을 입력해보세요'), false);
  assert.equal(smallTalkModalsSrc.includes('수정할 답변 내용을 입력해 주세요.'), true);

  // 5-2. CalendarScreen uses isCalendarEventOngoing
  assert.equal(calendarSrc.includes('isCalendarEventOngoing(e, now)'), true);

  // 5-3. AuthScreen resets inputs when toggling login/signup
  assert.equal(authSrc.includes('resetAuthInputs'), true);
  assert.equal(authSrc.includes('onPress={handleToggleAuthMode}'), true);

  // 5-5. HomeScreen avoids duplicate pet name in stage title
  assert.equal(homeSrc.includes('getStageNameWithPet'), false);
  assert.equal(homeSrc.includes('stageShortName'), true);

  // 5-6. PetmongGameEngine uses non-overlapping petFloatingBadgesRow
  assert.equal(petEngineSrc.includes('styles.petFloatingBadgesRow'), true);
});

test('Desktop web maxWidth, Home wrapping, Korean copy, and zero mechanical particles', () => {
  const fullViewerSrc = fs.readFileSync(path.join(ROOT, 'components/photobook/PhotobookFullViewerModal.tsx'), 'utf8');
  const studioSrc = fs.readFileSync(path.join(ROOT, 'components/PhotobookStudioScreen.tsx'), 'utf8');
  const albumSrc = fs.readFileSync(path.join(ROOT, 'components/PhotoAlbumScreen.tsx'), 'utf8');
  const bubbleSrc = fs.readFileSync(path.join(ROOT, 'components/minigames/BubblePopGame.tsx'), 'utf8');
  const snackSrc = fs.readFileSync(path.join(ROOT, 'components/minigames/SnackCatchGame.tsx'), 'utf8');
  const orderModalSrc = fs.readFileSync(path.join(ROOT, 'components/photobook/PhotobookOrderModal.tsx'), 'utf8');
  const actionsSrc = fs.readFileSync(path.join(ROOT, 'hooks/useFamilyActions.ts'), 'utf8');

  assert.equal(fullViewerSrc.includes('WEB_APP_MAX_WIDTH'), true);
  assert.equal(fullViewerSrc.includes('styles.fullViewerWebOuter'), true);
  assert.equal(studioSrc.includes('effectivePageWidth'), true);
  assert.equal(studioSrc.includes('windowWidth={screenWidth}'), true);
  assert.equal(albumSrc.includes('WEB_APP_MAX_WIDTH'), true);
  assert.equal(bubbleSrc.includes('WEB_APP_MAX_WIDTH'), true);
  assert.equal(snackSrc.includes('WEB_APP_MAX_WIDTH'), true);
  assert.equal(orderModalSrc.includes('주문 발주하시겠습니까'), false);
  assert.equal(orderModalSrc.includes('(DB 실시간)'), false);
  assert.equal(actionsSrc.includes("withKoreanParticle(targetChar.name, '이/가')"), true);

  // Verify zero mechanical particles across all source files
  const mechanicalRe = /을\(를\)|를\(을\)|이\(가\)|가\(이\)|은\(는\)|는\(은\)|과\(와\)|와\(과\)|\(으\)로|로\(으로\)|\(이\)가|\(이\)의|\(을\)를|\(은\)는|\(과\)와/;
  const dirsToCheck = ['components', 'hooks', 'screens', 'services', 'lib', 'utils'];
  const filesToCheck = [path.join(ROOT, 'App.tsx')];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) filesToCheck.push(full);
    }
  };
  dirsToCheck.forEach((d) => walk(path.join(ROOT, d)));
  for (const file of filesToCheck) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      mechanicalRe.test(content),
      false,
      `Found mechanical Korean particle in ${path.relative(ROOT, file)}`
    );
  }
});
