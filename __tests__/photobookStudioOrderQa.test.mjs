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
  extractFeedReactions,
  parseColorMissionText,
} = await import('../components/feed/feedTimelineHelpers.ts');
import {
  extractPhotobookChatPhotos,
  filterPhotobookChatPhotos,
} from '../components/photobook/photobookPhotoHelpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const studioSrc = fs.readFileSync(path.join(ROOT, 'components/PhotobookStudioScreen.tsx'), 'utf8');
const stylesSrc = fs.readFileSync(path.join(ROOT, 'components/photobook/PhotobookStyles.ts'), 'utf8');
const editorModalsSrc = fs.readFileSync(
  path.join(ROOT, 'components/photobook/PhotobookEditorModals.tsx'),
  'utf8'
);
const constantsSrc = fs.readFileSync(
  path.join(ROOT, 'components/photobook/photobookConstants.ts'),
  'utf8'
);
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

test('2. Overview ("전체 보기") uses 2-column thumbnail grid (Cover + 1~24P spreads) with tap-to-edit navigation', () => {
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
  assert.equal(constantsSrc.includes('export const TOTAL_PHOTOBOOK_PAGES = 24;'), true);
  assert.equal(constantsSrc.includes('export const TOTAL_PHOTOBOOK_SPREADS = 12;'), true);
  assert.equal(constantsSrc.includes('export const TOTAL_PHOTOBOOK_PHOTO_SLOTS = 12;'), true);
  assert.equal(constantsSrc.includes("category: 'color_challenge'"), true);
});

test('5. Color challenge photos are tagged with colorSpec and filterable in PhotobookEditorModals', () => {
  // 5-1. PhotobookStudioScreen wires parseColorMissionText + extractPhotobookChatPhotos
  assert.equal(studioSrc.includes('parseColorMissionText'), true);
  assert.equal(studioSrc.includes("from './feed/feedTimelineHelpers'"), true);
  assert.equal(studioSrc.includes('extractPhotobookChatPhotos'), true);

  // 5-2. Execute actual production extractPhotobookChatPhotos across edge cases
  const sampleMessages = [
    {
      id: 'm1',
      image_url: 'https://example.com/yellow.jpg',
      text: '[COLOR_MISSION:2026-W52:sunshine_yellow] 산책길 노란 꽃\n[[REACT:{"❤️":["u1"]}]]',
      sender: '엄마',
    },
    {
      id: 'm2',
      image: 'https://example.com/green.jpg',
      text: '[COLOR_MISSION:2026-W51:FOREST_GREEN]\n[[EDITED]]',
      sender: '아빠',
    },
    {
      id: 'm3',
      image_url: 'https://example.com/regular.jpg',
      text: '오늘 저녁 맛있었어요',
      sender: '딸',
    },
    {
      id: 'm4',
      text: 'data:image/png;base64,iVBORw0KGgo=',
      sender: '아들',
    },
    {
      id: 'm5',
      image_url: 'https://example.com/unknown.jpg',
      text: '[COLOR_MISSION:2026-W50:custom_future_color] 미래 색상',
      sender: '엄마',
    },
    {
      id: 'm6',
      image_url: 'https://example.com/deleted-flag.jpg',
      text: '[COLOR_MISSION:2026-W52:sunshine_yellow] 플래그 삭제됨',
      is_deleted: true,
    },
    {
      id: 'm7',
      image: 'https://example.com/deleted-sentinel.jpg',
      text: '[삭제된 메시지입니다]\n[[REACT:{"❤️":["u1"]}]]',
      sender: '엄마',
    },
    {
      id: 'm8',
      image_url: '   ',
      text: '[COLOR_MISSION:2026-W52:sky_blue] 공백 URL은 제외되어야 함',
      sender: '아빠',
    },
    {
      id: 'm9',
      image_url: '   ',
      image: 'https://example.com/fallback-valid.jpg',
      text: '[답장:엄마]\n[COLOR_MISSION:2026-W52:sky_blue] 답장 헤더 포함 챌린지',
      sender: '딸',
    },
  ];

  const extracted = extractPhotobookChatPhotos(sampleMessages, {
    extractFeedReactions,
    parseColorMissionText,
  });

  assert.equal(extracted.length, 6);
  assert.equal(extracted[0].id, 'm1');
  assert.equal(extracted[0].colorSpec?.id, 'sunshine_yellow');
  assert.equal(extracted[0].colorSpec?.name, '노랑');
  assert.equal(extracted[0].colorSpec?.hex, '#F59E0B');
  assert.equal(extracted[0].colorSpec?.weekKey, '2026-W52');

  assert.equal(extracted[1].id, 'm2');
  assert.equal(extracted[1].colorSpec?.id, 'forest_green');
  assert.equal(extracted[1].colorSpec?.name, '초록');
  assert.equal(extracted[1].colorSpec?.hex, '#10B981');
  assert.equal(extracted[1].colorSpec?.weekKey, '2026-W51');

  assert.equal(extracted[2].id, 'm3');
  assert.equal(extracted[2].colorSpec, null);

  assert.equal(extracted[3].id, 'm4');
  assert.equal(extracted[3].uri, 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(extracted[3].colorSpec, null);

  assert.equal(extracted[4].id, 'm5');
  assert.equal(extracted[4].colorSpec?.id, 'custom_future_color');
  assert.equal(extracted[4].colorSpec?.name, '컬러');
  assert.equal(extracted[4].colorSpec?.hex, '#FF6B47');
  assert.equal(extracted[4].colorSpec?.weekKey, '2026-W50');

  // m6(is_deleted), m7([삭제된 메시지입니다]), m8(whitespace URI) are excluded;
  // m9 falls back from whitespace image_url to m.image and parses reply-prefixed [COLOR_MISSION:...]
  assert.equal(extracted[5].id, 'm9');
  assert.equal(extracted[5].uri, 'https://example.com/fallback-valid.jpg');
  assert.equal(extracted[5].colorSpec?.id, 'sky_blue');
  assert.equal(extracted[5].colorSpec?.name, '파랑');
  assert.equal(extracted[5].colorSpec?.hex, '#3B82F6');
  assert.equal(extracted[5].colorSpec?.weekKey, '2026-W52');

  // Null/undefined defensive handling & filterPhotobookChatPhotos behavior
  assert.deepEqual(extractPhotobookChatPhotos(null, { extractFeedReactions, parseColorMissionText }), []);
  assert.equal(filterPhotobookChatPhotos(extracted, 'all').length, 6);
  const onlyColor = filterPhotobookChatPhotos(extracted, 'color_challenge');
  assert.equal(onlyColor.length, 4);
  assert.deepEqual(
    onlyColor.map((p) => p.id),
    ['m1', 'm2', 'm5', 'm9']
  );
  assert.deepEqual(filterPhotobookChatPhotos(undefined, 'all'), []);
  assert.deepEqual(filterPhotobookChatPhotos(undefined, 'color_challenge'), []);

  // 5-3. PhotobookEditorModals filter chips, top-left color badge, immediate placement, and 4-column thumb invariant
  assert.equal(editorModalsSrc.includes("useState<PhotobookPhotoTrayFilter>('all')"), true);
  assert.equal(editorModalsSrc.includes("setPhotoTrayFilter('all')"), true);
  assert.equal(editorModalsSrc.includes("setPhotoTrayFilter('color_challenge')"), true);
  assert.equal(editorModalsSrc.includes('filterPhotobookChatPhotos'), true);
  assert.equal(editorModalsSrc.includes('전체 ({safeChatPhotos.length})'), true);
  assert.equal(editorModalsSrc.includes('컬러 챌린지 ({colorChallengePhotos.length})'), true);
  assert.equal(editorModalsSrc.includes('styles.colorChallengeThumbBadge'), true);
  assert.equal(editorModalsSrc.includes('styles.colorChallengeThumbDot'), true);
  assert.equal(editorModalsSrc.includes('onPress={() => handleSelectPhoto(item.uri)}'), true);

  // 4-column thumbnail box size remains unchanged
  assert.match(
    stylesSrc,
    /gridThumbBox:\s*\{\s*width:\s*Math\.min\(84,\s*Math\.floor\(\(Math\.min\(SCREEN_WIDTH,\s*460\)\s*-\s*64\)\s*\/\s*4\)\),\s*height:\s*Math\.min\(84,\s*Math\.floor\(\(Math\.min\(SCREEN_WIDTH,\s*460\)\s*-\s*64\)\s*\/\s*4\)\)/
  );
  assert.match(stylesSrc, /colorChallengeThumbBadge:\s*\{[\s\S]*?position:\s*'absolute'[\s\S]*?top:\s*4[\s\S]*?left:\s*4/);
});

test('6. Weekly color collages (1~10 photos) can be inserted directly into photobook slots via color-collage:// URI', async () => {
  const { buildColorCollageUri, parseColorCollageWeekKey } = await import(
    '../components/photobook/photobookPhotoHelpers.ts'
  );
  assert.equal(buildColorCollageUri('2026-W16'), 'color-collage://2026-W16');
  assert.equal(buildColorCollageUri('  2026-w05  '), 'color-collage://2026-W05');
  assert.equal(buildColorCollageUri(''), '');

  assert.equal(parseColorCollageWeekKey('color-collage://2026-W16'), '2026-W16');
  assert.equal(parseColorCollageWeekKey('COLOR-COLLAGE://2026-w05'), '2026-W05');
  assert.equal(parseColorCollageWeekKey('https://example.com/photo.jpg'), null);
  assert.equal(parseColorCollageWeekKey(null), null);

  assert.equal(studioSrc.includes('PhotobookPhotoContent'), true);
  assert.equal(studioSrc.includes('colorCollagesByWeekKey'), true);
  assert.equal(studioSrc.includes('weeklyColorCollages'), true);
  assert.equal(editorModalsSrc.includes("setPhotoTrayFilter('color_collage')"), true);
  assert.equal(editorModalsSrc.includes('컬러 콜라주 ({safeColorCollages.length})'), true);
  assert.equal(editorModalsSrc.includes('buildColorCollageUri'), true);
});
