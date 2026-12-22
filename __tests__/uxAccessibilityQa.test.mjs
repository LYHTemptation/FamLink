import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { colors } from '../theme/colors.ts';
import {
  scaleHomeFont,
  shouldShowPhotobookPromoBanner,
} from '../utils/homeMode.ts';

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

test('shouldShowPhotobookPromoBanner hides banner for 0P single-member new families and handles edge inputs', () => {
  assert.equal(shouldShowPhotobookPromoBanner(0, 1), false);
  assert.equal(shouldShowPhotobookPromoBanner(999, 1), false);
  assert.equal(shouldShowPhotobookPromoBanner(1000, 1), true);
  assert.equal(shouldShowPhotobookPromoBanner(0, 2), true);
  assert.equal(shouldShowPhotobookPromoBanner(12000, 4), true);

  // Boundary & invalid inputs
  assert.equal(shouldShowPhotobookPromoBanner(0, 0), false);
  assert.equal(shouldShowPhotobookPromoBanner(-100, 1), false);
  assert.equal(shouldShowPhotobookPromoBanner(NaN, 1), false);
  assert.equal(shouldShowPhotobookPromoBanner(null, null), false);
  assert.equal(shouldShowPhotobookPromoBanner(undefined, undefined), false);
  assert.equal(shouldShowPhotobookPromoBanner(undefined, 2), true);
});

test('theme/colors.ts provides WCAG AA (4.5:1+) accessible tokens while preserving Warm Cozy Living brand palette', () => {
  // Brand decorative palette preserved
  assert.equal(colors.primary, '#FF6B47');
  assert.equal(colors.primaryLight, '#FFF5F2');
  assert.equal(colors.background, '#FAF8F3');

  // High-contrast accessible tokens meet WCAG AA (>= 4.5:1)
  assert.equal(colors.primaryText, '#C2410C');
  assert.equal(colors.primaryCta, '#C2410C');
  assert.equal(colors.text.secondary, '#57534E');
  assert.equal(colors.text.muted, '#57534E');

  assert.ok(contrastRatio(colors.primaryText, '#FFFFFF') >= 4.5);
  assert.ok(contrastRatio(colors.primaryText, colors.background) >= 4.5);
  assert.ok(contrastRatio(colors.primaryText, colors.primaryLight) >= 4.5);
  assert.ok(contrastRatio(colors.primaryCta, '#FFFFFF') >= 4.5);
  assert.ok(contrastRatio(colors.text.secondary, '#FFFFFF') >= 4.5);
  assert.ok(contrastRatio(colors.text.muted, colors.background) >= 4.5);
});

test('Navigation & back buttons: FamilyScreen, CalendarScreen, AppNavigationShell, and onboarding copy are aligned', () => {
  const familySrc = fs.readFileSync(path.join(ROOT, 'components/FamilyScreen.tsx'), 'utf8');
  const calendarSrc = fs.readFileSync(path.join(ROOT, 'components/CalendarScreen.tsx'), 'utf8');
  const shellSrc = fs.readFileSync(path.join(ROOT, 'components/app/AppNavigationShell.tsx'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');
  const homeSubSrc = fs.readFileSync(path.join(ROOT, 'components/home/HomeSubComponents.tsx'), 'utf8');

  // Back to home header buttons
  assert.equal(familySrc.includes('accessibilityLabel="홈으로 돌아가기"'), true);
  assert.equal(familySrc.includes("onNavigateScreen('home')"), true);
  assert.equal(calendarSrc.includes('accessibilityLabel="홈으로 돌아가기"'), true);
  assert.equal(calendarSrc.includes("onNavigateScreen('home')"), true);
  assert.equal(appSrc.includes('onNavigateScreen={setCurrentScreen}'), true);

  // Top navbar intuitive family menu + homeMode subscription
  assert.equal(shellSrc.includes('subscribeHomeModeChanges'), true);
  assert.equal(shellSrc.includes('내 가족'), true);
  assert.equal(shellSrc.includes('tabLabelParents'), true);
  assert.equal(appSrc.includes('userId={homeModeUserId}'), true);

  // Onboarding copy matches actual entry path
  assert.equal(homeSubSrc.includes('우상단 내 가족 메뉴에서 언제든 바꿀 수 있어요.'), true);
  assert.equal(homeSubSrc.includes('가족 탭에서 언제든 바꿀 수 있어요.'), false);
});

test('Parents mode hero emphasis, conditional promo banner, and minimum readable font sizes', () => {
  const homeSrc = fs.readFileSync(path.join(ROOT, 'components/HomeScreen.tsx'), 'utf8');
  const homeSubSrc = fs.readFileSync(path.join(ROOT, 'components/home/HomeSubComponents.tsx'), 'utf8');
  const homeStylesSrc = fs.readFileSync(path.join(ROOT, 'components/home/HomeStyles.ts'), 'utf8');
  const familyStylesSrc = fs.readFileSync(path.join(ROOT, 'components/family/FamilyStyles.ts'), 'utf8');
  const appStylesSrc = fs.readFileSync(path.join(ROOT, 'components/app/AppStyles.ts'), 'utf8');

  // Redundant photobook promo banner removed & parents hero card preserved
  assert.equal(homeSrc.includes('선착순 10가족'), false);
  assert.equal(homeSrc.includes('가족 포인트 12,000P로 실물 양장본'), false);
  assert.equal(homeSubSrc.includes('smallTalkHomeCardParentsHero'), true);
  assert.equal(homeSubSrc.includes('오늘 안부 한 줄'), true);

  // Minimum font size in parents mode (12px base -> 14px in parents mode)
  assert.equal(scaleHomeFont(12, 'parents') >= 14, true);

  // FamilyScreen mode description raised to >= 13px
  assert.match(familyStylesSrc, /homeModeDescText:\s*\{[\s\S]*?fontSize:\s*1[3-9]/);

  // Bottom tab bar default 12px -> parents 13px, and 1920px web maxWidth preserved
  assert.match(appStylesSrc, /tabLabel:\s*\{[\s\S]*?fontSize:\s*12/);
  assert.match(appStylesSrc, /tabLabelParents:\s*\{[\s\S]*?fontSize:\s*13/);
  assert.equal(appStylesSrc.includes('WEB_APP_MAX_WIDTH'), true);
  assert.equal(appStylesSrc.includes('MODAL_CARD_MAX_WIDTH'), true);

  // No sub-12px text font sizes in HomeStyles (excluding emoji-only petFruitBadgeEmoji)
  const homeStylesWithoutEmoji = homeStylesSrc.replace(
    /petFruitBadgeEmoji:\s*\{[\s\S]*?\}/,
    ''
  );
  const sub12Matches = homeStylesWithoutEmoji.match(/fontSize:\s*(?:[0-9]|1[01])(?:\.[0-9]+)?\b/g);
  assert.equal(sub12Matches, null, `Found sub-12px fontSize in HomeStyles: ${sub12Matches}`);
});

test('Hardened QA review: Family/Calendar WCAG AA, disabled submit legibility, homeModeUserId alignment, and 360px flex guard', () => {
  const familySrc = fs.readFileSync(path.join(ROOT, 'components/FamilyScreen.tsx'), 'utf8');
  const familyStylesSrc = fs.readFileSync(path.join(ROOT, 'components/family/FamilyStyles.ts'), 'utf8');
  const calendarStylesSrc = fs.readFileSync(path.join(ROOT, 'components/calendar/CalendarStyles.ts'), 'utf8');
  const homeSubSrc = fs.readFileSync(path.join(ROOT, 'components/home/HomeSubComponents.tsx'), 'utf8');
  const homeStylesSrc = fs.readFileSync(path.join(ROOT, 'components/home/HomeStyles.ts'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');
  const appStylesSrc = fs.readFileSync(path.join(ROOT, 'components/app/AppStyles.ts'), 'utf8');
  const shellSrc = fs.readFileSync(path.join(ROOT, 'components/app/AppNavigationShell.tsx'), 'utf8');

  // FamilyStyles has no sub-12px text font sizes and uses high-contrast CTA/text tokens
  const familySub12 = familyStylesSrc.match(/fontSize:\s*(?:[0-9]|1[01])(?:\.[0-9]+)?\b/g);
  assert.equal(familySub12, null, `Found sub-12px fontSize in FamilyStyles: ${familySub12}`);
  assert.match(familyStylesSrc, /policyModalCloseCta:\s*\{[\s\S]*?backgroundColor:\s*colors\.primaryCta/);
  assert.match(familyStylesSrc, /modalConfirmBtn:\s*\{[\s\S]*?backgroundColor:\s*colors\.primaryCta/);
  assert.equal(familySrc.includes("color: '#A8A29E'"), false);

  // CalendarStyles key CTA & text styles meet WCAG AA
  assert.match(calendarStylesSrc, /selectedDayCell:\s*\{[\s\S]*?backgroundColor:\s*colors\.primaryCta/);
  assert.match(calendarStylesSrc, /confirmButton:\s*\{[\s\S]*?backgroundColor:\s*colors\.primaryCta/);
  assert.match(calendarStylesSrc, /summaryBigNumber:\s*\{[\s\S]*?color:\s*colors\.primaryText/);
  assert.match(calendarStylesSrc, /emptyText:\s*\{[\s\S]*?color:\s*colors\.text\.secondary/);

  // Disabled submit button on HomeSmallTalkCard has WCAG AA contrast (#57534E on #E8E0D0 >= 4.5:1)
  assert.ok(contrastRatio(colors.text.secondary, '#E8E0D0') >= 4.5);
  assert.equal(homeStylesSrc.includes('quickAnswerSubmitBtnTextDisabled'), true);
  assert.equal(homeSubSrc.includes('quickAnswerSubmitBtnTextDisabled'), true);

  // FamilyScreen receives currentUser and aligns homeModeUserId fallback with App & HomeScreen
  assert.equal(appSrc.includes('currentUser={auth.currentUser}'), true);
  assert.equal(familySrc.includes("typeof currentUser === 'string' ? currentUser : null"), true);

  // 360px flex-shrink overflow guard & deduplicated AsyncStorage read in AppNavigationShell
  assert.match(appStylesSrc, /topRightControls:\s*\{[\s\S]*?minWidth:\s*0/);
  assert.match(appStylesSrc, /userBadge:\s*\{[\s\S]*?minWidth:\s*0/);
  assert.equal(shellSrc.includes('readStoredHomeModeShared'), true);
});
