import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  HOME_MODE_STORAGE_PREFIX,
  PARENTS_FONT_SCALE,
  getHomeModeStorageKey,
  parseStoredHomeMode,
  parseHomeMode,
  getHomeSectionOrder,
  getHomeFontScale,
  scaleHomeFont,
  getHomeModeLabel,
  subscribeHomeModeChanges,
  notifyHomeModeChanged,
} from '../utils/homeMode.ts';

import {
  DEFAULT_INVITE_WEB_ORIGIN,
  normalizeFamilyInviteCode,
  extractInviteCodeFromUrl,
  buildFamilyInviteUrl,
  buildFamilyInviteMessage,
} from '../utils/inviteLink.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

test('homeMode generates per-user AsyncStorage keys and parses stored values safely', () => {
  assert.equal(HOME_MODE_STORAGE_PREFIX, '@famlink_home_mode_');
  assert.equal(getHomeModeStorageKey('user-123'), '@famlink_home_mode_user-123');
  assert.equal(getHomeModeStorageKey('  user-abc  '), '@famlink_home_mode_user-abc');
  assert.equal(getHomeModeStorageKey(''), '@famlink_home_mode_guest');
  assert.equal(getHomeModeStorageKey(null), '@famlink_home_mode_guest');
  assert.equal(getHomeModeStorageKey(undefined), '@famlink_home_mode_guest');

  assert.equal(parseStoredHomeMode('kids'), 'kids');
  assert.equal(parseStoredHomeMode('parents'), 'parents');
  assert.equal(parseStoredHomeMode('default'), 'default');
  assert.equal(parseStoredHomeMode('invalid'), null);
  assert.equal(parseStoredHomeMode(''), null);
  assert.equal(parseStoredHomeMode(null), null);

  assert.equal(parseHomeMode('kids'), 'kids');
  assert.equal(parseHomeMode('parents'), 'parents');
  assert.equal(parseHomeMode('default'), null);
  assert.equal(parseHomeMode(undefined), null);

  assert.equal(getHomeModeLabel('kids'), '아이와 함께');
  assert.equal(getHomeModeLabel('parents'), '부모님과 함께');
  assert.equal(getHomeModeLabel('default'), '기본값');
  assert.equal(getHomeModeLabel(null), '기본값');
});

test('homeMode returns exact section ordering for kids, parents, and default modes', () => {
  assert.deepEqual(getHomeSectionOrder('kids'), [
    'petmong',
    'quest',
    'smalltalk',
    'schedule',
    'photobook',
  ]);
  assert.deepEqual(getHomeSectionOrder('parents'), [
    'smalltalk',
    'photobook',
    'schedule',
    'petmong',
    'quest',
  ]);
  assert.deepEqual(getHomeSectionOrder('default'), [
    'photobook',
    'schedule',
    'smalltalk',
    'quest',
    'petmong',
  ]);
  assert.deepEqual(getHomeSectionOrder(null), [
    'photobook',
    'schedule',
    'smalltalk',
    'quest',
    'petmong',
  ]);

  // Returned array should be a fresh copy (mutating it does not pollute internal constants)
  const copy = getHomeSectionOrder('kids');
  copy.reverse();
  assert.equal(getHomeSectionOrder('kids')[0], 'petmong');
});

test('homeMode scales typography by 1.12~1.15x only in parents mode and guards invalid numbers', () => {
  assert.ok(PARENTS_FONT_SCALE >= 1.12 && PARENTS_FONT_SCALE <= 1.15);
  assert.equal(getHomeFontScale('parents'), PARENTS_FONT_SCALE);
  assert.equal(getHomeFontScale('kids'), 1);
  assert.equal(getHomeFontScale('default'), 1);
  assert.equal(getHomeFontScale(null), 1);

  assert.equal(scaleHomeFont(14, 'parents'), Math.round(14 * PARENTS_FONT_SCALE));
  assert.equal(scaleHomeFont(16, 'parents'), Math.round(16 * PARENTS_FONT_SCALE));
  assert.equal(scaleHomeFont(14, 'kids'), 14);
  assert.equal(scaleHomeFont(14, 'default'), 14);
  assert.equal(scaleHomeFont(14, null), 14);
  assert.equal(scaleHomeFont(0, 'parents'), 0);
  assert.equal(scaleHomeFont(-5, 'parents'), -5);
  assert.ok(Number.isNaN(scaleHomeFont(NaN, 'parents')));
});

test('homeMode pub/sub syncs mode changes across screens and cleans up on unsubscribe', () => {
  const received = [];
  const unsub1 = subscribeHomeModeChanges((uid, mode) => {
    received.push({ uid, mode });
  });
  const unsub2 = subscribeHomeModeChanges(() => {
    throw new Error('broken listener should not block others');
  });

  notifyHomeModeChanged('user-mom', 'parents');
  assert.deepEqual(received, [{ uid: 'user-mom', mode: 'parents' }]);

  unsub1();
  unsub2();

  notifyHomeModeChanged('user-mom', 'kids');
  assert.equal(received.length, 1);
});

test('inviteLink normalizes and parses web query, hash query, and native deep link URLs', () => {
  assert.equal(normalizeFamilyInviteCode('fam-x891'), 'FAM-X891');
  assert.equal(normalizeFamilyInviteCode('  FAM-RICH99  '), 'FAM-RICH99');
  assert.equal(normalizeFamilyInviteCode('FAM%2D1234'), 'FAM-1234');
  assert.equal(normalizeFamilyInviteCode(''), null);
  assert.equal(normalizeFamilyInviteCode('ab'), null);
  assert.equal(normalizeFamilyInviteCode('<script>alert(1)</script>'), null);
  assert.equal(normalizeFamilyInviteCode('FAM 1234'), null);
  assert.equal(normalizeFamilyInviteCode('FAM-NONE'), null);
  assert.equal(normalizeFamilyInviteCode('fam-none'), null);
  assert.equal(normalizeFamilyInviteCode(null), null);

  // Web search & full URLs
  assert.equal(extractInviteCodeFromUrl('?invite=FAM-X891'), 'FAM-X891');
  assert.equal(extractInviteCodeFromUrl('?code=fam-apple01'), 'FAM-APPLE01');
  assert.equal(
    extractInviteCodeFromUrl('https://famlink.app/?utm_source=kakao&invite=FAM-9999&ref=home'),
    'FAM-9999'
  );
  // invite takes precedence over code
  assert.equal(
    extractInviteCodeFromUrl('https://famlink.app/?code=FAM-OLD1&invite=FAM-NEW2'),
    'FAM-NEW2'
  );
  // Hash-based route query
  assert.equal(
    extractInviteCodeFromUrl('https://famlink.app/#/?invite=FAM-HASH1'),
    'FAM-HASH1'
  );
  // Native deep link schemes
  assert.equal(extractInviteCodeFromUrl('famlink://join?invite=FAM-APP01'), 'FAM-APP01');
  assert.equal(
    extractInviteCodeFromUrl('exp://192.168.0.10:8081/--/?code=FAM-EXPO1'),
    'FAM-EXPO1'
  );
  assert.equal(extractInviteCodeFromUrl('https://famlink.app/?invite=FAM%2DENC9'), 'FAM-ENC9');

  // Empty & invalid URLs
  assert.equal(extractInviteCodeFromUrl(''), null);
  assert.equal(extractInviteCodeFromUrl(null), null);
  assert.equal(extractInviteCodeFromUrl('https://famlink.app/'), null);
  assert.equal(extractInviteCodeFromUrl('?invite='), null);
  assert.equal(extractInviteCodeFromUrl('?invite=<script>'), null);
  assert.equal(extractInviteCodeFromUrl('?invite=FAM-NONE'), null);
  assert.equal(extractInviteCodeFromUrl('?other=FAM-X891'), null);
});

test('inviteLink builds clickable invite URLs and share messages for web and native', () => {
  assert.equal(
    buildFamilyInviteUrl('fam-x891', 'https://my.famlink.kr/'),
    'https://my.famlink.kr/?invite=FAM-X891'
  );
  assert.equal(
    buildFamilyInviteUrl('FAM-RICH99', 'http://localhost:8081'),
    'http://localhost:8081/?invite=FAM-RICH99'
  );
  assert.equal(
    buildFamilyInviteUrl('FAM-X891', undefined),
    `${DEFAULT_INVITE_WEB_ORIGIN}/?invite=FAM-X891`
  );
  assert.equal(buildFamilyInviteUrl('', 'https://my.famlink.kr'), '');
  assert.equal(buildFamilyInviteUrl('FAM-NONE', 'https://my.famlink.kr'), '');

  const { inviteUrl, message } = buildFamilyInviteMessage('FAM-X891', 'https://famlink.app');
  assert.equal(inviteUrl, 'https://famlink.app/?invite=FAM-X891');
  assert.equal(message.includes('https://famlink.app/?invite=FAM-X891'), true);
  assert.equal(message.includes('FAM-X891'), true);
});

test('UI wiring regression: HomeScreen, HomeSubComponents, FamilyScreen, and AuthScreen implement all requirements', () => {
  const homeSrc = fs.readFileSync(path.join(ROOT, 'components/HomeScreen.tsx'), 'utf8');
  const homeSubSrc = fs.readFileSync(
    path.join(ROOT, 'components/home/HomeSubComponents.tsx'),
    'utf8'
  );
  const familySrc = fs.readFileSync(path.join(ROOT, 'components/FamilyScreen.tsx'), 'utf8');
  const authSrc = fs.readFileSync(path.join(ROOT, 'screens/AuthScreen.tsx'), 'utf8');

  // HomeScreen personal mode wiring
  assert.equal(homeSrc.includes('getHomeModeStorageKey'), true);
  assert.equal(homeSrc.includes('getHomeSectionOrder'), true);
  assert.equal(homeSrc.includes('scaleHomeFont'), true);
  assert.equal(homeSrc.includes('subscribeHomeModeChanges'), true);
  assert.equal(homeSrc.includes('<HomeModeSelectModal'), true);

  // HomeModeSelectModal exact copy & modal maxWidth
  assert.equal(homeSubSrc.includes('주로 누구와 함께 사용하시나요?'), true);
  assert.equal(homeSubSrc.includes('아이와 함께 (놀이 · 칭찬판)'), true);
  assert.equal(homeSubSrc.includes('부모님과 함께 (안부 · 추억 · 큰 글씨)'), true);
  assert.equal(homeSubSrc.includes('나중에 설정하기(기본값 유지)'), true);
  assert.equal(homeSubSrc.includes('MODAL_CARD_MAX_WIDTH'), true);

  // FamilyScreen settings toggle + invite link generation
  assert.equal(familySrc.includes('홈 화면 모드'), true);
  assert.equal(familySrc.includes('아이와 함께'), true);
  assert.equal(familySrc.includes('부모님과 함께'), true);
  assert.equal(familySrc.includes('notifyHomeModeChanged'), true);
  assert.equal(familySrc.includes('buildFamilyInviteMessage'), true);

  // AuthScreen deep link & web query auto-fill + banner copy + stale banner guard
  assert.equal(authSrc.includes('extractInviteCodeFromUrl'), true);
  assert.equal(authSrc.includes('Linking.getInitialURL'), true);
  assert.equal(authSrc.includes("Linking.addEventListener('url'"), true);
  assert.equal(authSrc.includes('초대 링크로 가족 코드가 자동 입력되었어요'), true);
  assert.equal(authSrc.includes("setFamilyOption('join')"), true);
  assert.equal(authSrc.includes('setIsLogin(false)'), true);
  assert.equal(authSrc.includes("inviteAutoFilledCode && !isLogin && familyOption === 'join'"), true);
  assert.equal(authSrc.includes('text.trim().toUpperCase() !== inviteAutoFilledCode'), true);

  // HomeScreen parents-mode typography matches HomeStyles.ts base sizes (no shrinking) & async race guard
  assert.equal(homeSrc.includes('styles.cardMainTitle,\n                      isParentsMode && { fontSize: fs(20) }') || homeSrc.includes('isParentsMode && { fontSize: fs(20) }'), true);
  assert.equal(homeSrc.includes('isParentsMode && { fontSize: fs(18) }'), true);
  assert.equal(homeSrc.includes('styles.petTitleSub,\n                    isParentsMode && { fontSize: fs(14) }'), true);
  assert.equal(homeSrc.includes('hasNewerModeUpdate'), true);
  assert.equal(familySrc.includes('hasNewerModeUpdate'), true);
  assert.equal(familySrc.includes('normalizeFamilyInviteCode(familyCode)'), true);
});
