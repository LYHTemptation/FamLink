import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const studioSrc = fs.readFileSync(path.join(ROOT, 'components/PhotobookStudioScreen.tsx'), 'utf8');
const stylesSrc = fs.readFileSync(path.join(ROOT, 'components/photobook/PhotobookStyles.ts'), 'utf8');
const orderModalSrc = fs.readFileSync(
  path.join(ROOT, 'components/photobook/PhotobookOrderModal.tsx'),
  'utf8'
);

test('1. Top toolbar eliminates 520px horizontal clipping with flexWrap and raises labels to >= 11~12px', () => {
  // canvasHudBar uses flexWrap container instead of clipped horizontal ScrollView
  assert.equal(studioSrc.includes('style={styles.canvasHudWrap}'), true);
  assert.equal(studioSrc.includes('contentContainerStyle={styles.canvasHudScrollContent}'), false);
  assert.match(stylesSrc, /canvasHudWrap:\s*\{[\s\S]*?flexDirection:\s*'row'[\s\S]*?flexWrap:\s*'wrap'/);

  // slimTopHeader protects right controls from clipping via flexShrink on title button
  assert.match(stylesSrc, /headerTitleBtn:\s*\{[\s\S]*?flexShrink:\s*1[\s\S]*?minWidth:\s*0/);
  assert.match(stylesSrc, /headerRightControls:\s*\{[\s\S]*?flexShrink:\s*0/);

  // Toolbar font sizes >= 11px (no 9px / 9.5px / 10px toolbar labels)
  assert.match(stylesSrc, /headerStatusBadgeText:\s*\{[\s\S]*?fontSize:\s*1[1-9]/);
  assert.match(stylesSrc, /headerOrderBtnText:\s*\{[\s\S]*?fontSize:\s*1[1-9]/);
  assert.match(stylesSrc, /headerModeTabText:\s*\{[\s\S]*?fontSize:\s*1[1-9]/);
  assert.match(stylesSrc, /hudChipText:\s*\{[\s\S]*?fontSize:\s*1[2-9]/);
  assert.match(stylesSrc, /hudPageDropdownText:\s*\{[\s\S]*?fontSize:\s*1[2-9]/);
  assert.match(stylesSrc, /singlePageViewerJumpBtnText:\s*\{[\s\S]*?fontSize:\s*1[2-9]/);

  // Old inline 9px/10px badges in slimTopHeader are gone
  assert.equal(studioSrc.includes("fontSize: 9, fontWeight: '700', color: '#78716C'"), false);
  assert.equal(studioSrc.includes("fontSize: 10, fontWeight: '700', color: '#1C1917'"), false);
});

test('2. Overview ("전체 보기") uses 2-column thumbnail grid (Cover + 1~16P spreads) with tap-to-edit navigation', () => {
  // 2-column width calculation & row layout
  assert.equal(studioSrc.includes('overviewThumbWidth'), true);
  assert.equal(studioSrc.includes('overviewThumbHeight'), true);
  assert.equal(studioSrc.includes('renderOverviewThumbnail(0, -1, \'cover\')'), true);
  assert.equal(studioSrc.includes('renderOverviewThumbnail(sDef.leftPage, sIdx, \'left\')'), true);
  assert.equal(studioSrc.includes('renderOverviewThumbnail(sDef.rightPage, sIdx, \'right\')'), true);
  assert.match(stylesSrc, /overviewRow:\s*\{[\s\S]*?flexDirection:\s*'row'[\s\S]*?justifyContent:\s*'space-between'/);

  // Tap thumbnail -> switches back to layout mode and deterministically syncs scroll position
  assert.equal(studioSrc.includes('handleSelectOverviewPage'), true);
  assert.equal(studioSrc.includes('onPress={() => handleSelectOverviewPage(0)}'), true);
  assert.equal(studioSrc.includes('onPress={() => handleSelectOverviewPage(pageNum)}'), true);
  assert.equal(studioSrc.includes("setStudioViewMode('layout')"), true);
  assert.equal(studioSrc.includes('pendingLayoutScrollPageRef'), true);
  assert.equal(studioSrc.includes('flushPendingLayoutScroll'), true);
  assert.equal(studioSrc.includes('onContentSizeChange={() => flushPendingLayoutScroll()}'), true);
  assert.equal(studioSrc.includes('handleSelectOverviewPage(currentPageNum)'), true);
  assert.equal(studioSrc.includes('clearTimeout(overviewJumpTimerRef.current)'), true);
  assert.equal(studioSrc.includes('clearTimeout(layoutScrollSettleTimerRef.current)'), true);

  // Overview summary overflow protection, locked-volume copy, and >= 11px readability
  assert.match(stylesSrc, /overviewSummaryCard:\s*\{[\s\S]*?overflow:\s*'hidden'/);
  assert.match(stylesSrc, /overviewThumbEditPillText:\s*\{[\s\S]*?fontSize:\s*1[1-9]/);
  assert.match(stylesSrc, /previewBottomCtaSub:\s*\{[\s\S]*?fontSize:\s*1[2-9]/);
  assert.equal(studioSrc.includes("isVolumeLocked ? '사진 없음' : '탭하여 사진 추가'"), true);
  assert.equal(studioSrc.includes("isVolumeLocked ? '탭하여 보기 →' : '탭하여 편집 →'"), true);
});

test('3. PhotobookOrderModal removes misleading "발간 완료되어" copy and uses 12px+ accordion terms', () => {
  // No misleading pre-print "발간 완료되어" copy anywhere in order modal
  assert.equal(orderModalSrc.includes('발간 완료되어'), false);

  // Natural state-accurate copy
  assert.equal(
    orderModalSrc.includes('주문 접수 후 인쇄가 시작되면 수정할 수 없습니다'),
    true
  );
  assert.equal(
    orderModalSrc.includes('주문 접수 후 인쇄가 시작되면 현재 권차'),
    true
  );

  // Collapsible accordion state, modal-close reset, and accessibility
  assert.equal(orderModalSrc.includes('const [termsExpanded, setTermsExpanded] = useState(false);'), true);
  assert.match(orderModalSrc, /if\s*\(!visible\)\s*\{\s*setTermsExpanded\(false\);/);
  assert.equal(orderModalSrc.includes('accessibilityState={{ expanded: termsExpanded }}'), true);
  assert.equal(orderModalSrc.includes('청약철회 · 품질 보증 및 주의사항 자세히 보기'), true);
  assert.equal(orderModalSrc.includes('청약철회 · 품질 보증 및 주의사항 접기'), true);

  // 12px+ readable typography for terms & notices
  assert.match(stylesSrc, /orderNoticeSummaryTitle:\s*\{[\s\S]*?fontSize:\s*1[2-9]/);
  assert.match(stylesSrc, /orderNoticeSummarySub:\s*\{[\s\S]*?fontSize:\s*1[2-9]/);
  assert.match(stylesSrc, /orderNoticeToggleText:\s*\{[\s\S]*?fontSize:\s*1[2-9]/);
  assert.match(stylesSrc, /orderNoticeBodyText:\s*\{[\s\S]*?fontSize:\s*1[2-9]/);
  assert.match(stylesSrc, /pointsApplySub:\s*\{[\s\S]*?fontSize:\s*1[2-9]/);
});

test('4. Invariants preserved: StorybookPages, 4 paper themes, realtime sync, and atomic order RPC', () => {
  assert.equal(studioSrc.includes('StorybookCoverView'), true);
  assert.equal(studioSrc.includes('StorybookProloguePage'), true);
  assert.equal(studioSrc.includes('StorybookTextPage'), true);
  assert.equal(studioSrc.includes('StorybookWordIndexPage'), true);
  assert.equal(studioSrc.includes('StorybookEpiloguePage'), true);
  assert.equal(studioSrc.includes('STUDIO_THEMES'), true);
  assert.equal(studioSrc.includes('usePhotobookSync'), true);
  assert.equal(orderModalSrc.includes('createPhotobookOrderInDB'), true);
});
