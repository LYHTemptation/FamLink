import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { register } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

let mockPlatformOS = 'web';
const nativeShareCalls = [];
let nativeShareImpl = async (content) => {
  nativeShareCalls.push(content);
  return { action: 'sharedAction' };
};

globalThis.__COLOR_POSTCARD_RN_MOCK__ = {
  getPlatformOS: () => mockPlatformOS,
  share: (content) => nativeShareImpl(content),
};

// Enable extensionless .ts / index.ts relative imports and mock react-native under Node ESM test runner
register(
  `data:text/javascript,${encodeURIComponent(`
    import fs from 'node:fs';
    import { fileURLToPath, pathToFileURL } from 'node:url';
    import path from 'node:path';

    const RN_MOCK_URL = 'data:text/javascript,' + encodeURIComponent(\`
      export const Platform = {
        get OS() { return globalThis.__COLOR_POSTCARD_RN_MOCK__.getPlatformOS(); }
      };
      export const Share = {
        dismissedAction: 'dismissedAction',
        sharedAction: 'sharedAction',
        share: (content) => globalThis.__COLOR_POSTCARD_RN_MOCK__.share(content),
      };
    \`);

    export async function resolve(specifier, context, nextResolve) {
      if (specifier === 'react-native') {
        return { url: RN_MOCK_URL, shortCircuit: true };
      }
      if ((specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier) && context.parentURL) {
        const parentDir = path.dirname(fileURLToPath(context.parentURL));
        const tsCandidate = path.resolve(parentDir, specifier + '.ts');
        if (fs.existsSync(tsCandidate)) {
          return nextResolve(pathToFileURL(tsCandidate).href, context);
        }
        const indexTsCandidate = path.resolve(parentDir, specifier, 'index.ts');
        if (fs.existsSync(indexTsCandidate)) {
          return nextResolve(pathToFileURL(indexTsCandidate).href, context);
        }
      }
      return nextResolve(specifier, context);
    }
  `)}`
);

const {
  POSTCARD_CANVAS_WIDTH,
  POSTCARD_CANVAS_HEIGHT,
  getPostcardStatusLabel,
  buildPostcardExportPayload,
  buildPostcardFileName,
  buildPostcardShareText,
  computeCoverCropRect,
  wrapCanvasText,
  drawColorPostcardOnContext,
  exportColorPostcard,
} = await import('../components/feed/colorPostcardExporter.ts');

const { getColorSpecById } = await import(
  '../components/feed/colorChallengeConstants.ts'
);

function createMockCanvas(options = {}) {
  const ops = [];
  const texts = [];
  const drawnImages = [];
  let lineDash = [];

  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    beginPath: () => ops.push('beginPath'),
    closePath: () => ops.push('closePath'),
    moveTo: () => ops.push('moveTo'),
    lineTo: () => ops.push('lineTo'),
    quadraticCurveTo: () => ops.push('quadraticCurveTo'),
    arc: () => ops.push('arc'),
    clip: () => ops.push('clip'),
    fill: () => ops.push({ op: 'fill', fillStyle: ctx.fillStyle }),
    stroke: () => ops.push({ op: 'stroke', strokeStyle: ctx.strokeStyle }),
    fillRect: (x, y, w, h) =>
      ops.push({ op: 'fillRect', x, y, w, h, fillStyle: ctx.fillStyle }),
    drawImage: (img, sx, sy, sw, sh, dx, dy, dw, dh) =>
      drawnImages.push({ img, sx, sy, sw, sh, dx, dy, dw, dh }),
    fillText: (text, x, y) => texts.push({ text: String(text), x, y }),
    measureText: (text) => ({ width: String(text || '').length * 14 }),
    setLineDash: (dash) => {
      lineDash = Array.isArray(dash) ? [...dash] : [];
    },
  };

  const canvas = {
    width: POSTCARD_CANVAS_WIDTH,
    height: POSTCARD_CANVAS_HEIGHT,
    getContext: (type) => (type === '2d' ? ctx : null),
    toBlob: (cb, mimeType) => {
      if (options.toBlobThrows) {
        throw new Error('SecurityError: tainted canvas');
      }
      if (options.toBlobReturnsNull) {
        cb(null);
        return;
      }
      cb(new Blob(['fake-png-bytes'], { type: mimeType || 'image/png' }));
    },
    toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=',
  };

  return {
    canvas,
    ctx,
    ops,
    texts,
    drawnImages,
    getLineDash: () => lineDash,
  };
}

function makeSampleEntry(overrides = {}) {
  const yellow = getColorSpecById('sunshine_yellow');
  return {
    weekKey: '2026-W16',
    weekLabel: '2026년 16주차',
    colorId: 'sunshine_yellow',
    colorSpec: yellow,
    status: 'completed',
    isCurrentWeek: false,
    isAllParticipated: true,
    participantKeys: ['p-mom', 'p-dad', 'p-kid'],
    participantCount: 3,
    totalMembers: 3,
    missionPostsCount: 3,
    collagePhotos: [
      {
        postId: '1',
        uri: 'https://example.com/yellow-1.jpg',
        senderKey: 'p-mom',
        senderName: '엄마',
      },
      {
        postId: '2',
        uri: 'https://example.com/yellow-2.jpg',
        senderKey: 'p-dad',
        senderName: '아빠',
      },
      {
        postId: '3',
        uri: 'https://example.com/yellow-3.jpg',
        senderKey: 'p-kid',
        senderName: '민수',
      },
    ],
    memos: [
      {
        postId: '1',
        senderKey: 'p-mom',
        senderName: '엄마',
        text: '산책길에 만난 노란 민들레!',
        image: 'https://example.com/yellow-1.jpg',
      },
      {
        postId: '2',
        senderKey: 'p-dad',
        senderName: '아빠',
        text: '',
        image: 'https://example.com/yellow-2.jpg',
      },
    ],
    ...overrides,
  };
}

test('Canvas dimensions strictly match 1080x1350 (4:5 aspect ratio)', () => {
  assert.equal(POSTCARD_CANVAS_WIDTH, 1080);
  assert.equal(POSTCARD_CANVAS_HEIGHT, 1350);
  assert.equal(POSTCARD_CANVAS_WIDTH / POSTCARD_CANVAS_HEIGHT, 4 / 5);
});

test('buildPostcardExportPayload, buildPostcardFileName, and buildPostcardShareText handle normal & edge cases', () => {
  assert.equal(getPostcardStatusLabel('completed'), '전원 완성');
  assert.equal(getPostcardStatusLabel('in_progress'), '진행 중');
  assert.equal(getPostcardStatusLabel('archived'), '보존됨');

  const payload = buildPostcardExportPayload(makeSampleEntry(), (input) =>
    input.senderKey === 'p-kid' ? '막내 민수' : input.senderName || '가족'
  );
  assert.equal(payload.colorName, '노랑');
  assert.equal(payload.statusLabel, '전원 완성');
  assert.equal(payload.photos.length, 3);
  assert.equal(payload.photos[2].authorName, '막내 민수');
  assert.equal(payload.memos.length, 2);

  // Filename sanitization
  assert.equal(
    buildPostcardFileName('2026-W16', 'sunshine_yellow'),
    'famlink-postcard-2026-W16-sunshine_yellow.png'
  );
  assert.equal(
    buildPostcardFileName('../2026 W16!', 'Color/Red?'),
    'famlink-postcard-2026W16-colorred.png'
  );

  // Share text summary includes week, color, memos, fallback for photo-only memo, and FamLink footer
  const shareText = buildPostcardShareText(payload);
  assert.equal(shareText.includes('2026년 16주차'), true);
  assert.equal(shareText.includes('노랑의 기록'), true);
  assert.equal(shareText.includes('엄마: 산책길에 만난 노란 민들레!'), true);
  assert.equal(
    shareText.includes('아빠: 사진으로 이번 주 노랑 컬러를 남겼어요.'),
    true
  );
  assert.equal(shareText.includes('FamLink'), true);

  // Empty memos & missing colorSpec fallback cleanly
  const minimalPayload = buildPostcardExportPayload(
    makeSampleEntry({
      colorSpec: null,
      colorId: 'custom',
      status: 'archived',
      collagePhotos: [{ postId: 'bad', uri: '   ', senderKey: 'p-1' }],
      memos: [],
      participantCount: 0,
      totalMembers: 0,
    })
  );
  assert.equal(minimalPayload.photos.length, 0);
  assert.equal(minimalPayload.totalMembers, 1);
  assert.equal(minimalPayload.statusLabel, '보존됨');
  assert.equal(buildPostcardShareText(minimalPayload).includes('• '), false);
});

test('computeCoverCropRect and wrapCanvasText handle boundary geometries and Korean wrapping', () => {
  // Landscape into square -> crops left/right symmetrically
  const land = computeCoverCropRect(1600, 800, 350, 350);
  assert.deepEqual(land, { sx: 400, sy: 0, sw: 800, sh: 800 });

  // Portrait into square -> crops top/bottom symmetrically
  const port = computeCoverCropRect(600, 1200, 350, 350);
  assert.deepEqual(port, { sx: 0, sy: 300, sw: 600, sh: 600 });

  // Zero/negative dimensions do not produce NaN
  const zero = computeCoverCropRect(0, 0, 350, 350);
  assert.equal(Number.isFinite(zero.sx), true);
  assert.equal(Number.isFinite(zero.sw), true);

  // Korean text wrapping & ellipsis truncation
  const measure = (t) => Array.from(String(t || '')).length * 10;
  const wrapped = wrapCanvasText(
    measure,
    '오늘 공원 산책길에서 예쁜 노란 꽃을 발견했어요 정말 따뜻했어요',
    100,
    2
  );
  assert.equal(wrapped.length, 2);
  assert.equal(wrapped[1].endsWith('…'), true);
  assert.deepEqual(wrapCanvasText(measure, '   ', 100, 2), []);

  // Surrogate-pair emoji truncation must not produce broken lone surrogates
  const emojiWrapped = wrapCanvasText(
    measure,
    '가족산책🌻🌼💛🌟✨',
    60,
    1
  );
  assert.equal(emojiWrapped.length, 1);
  assert.equal(emojiWrapped[0].endsWith('…'), true);
  assert.equal(/[\uD800-\uDFFF]/.test(emojiWrapped[0].replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')), false);
});

test('drawColorPostcardOnContext draws warm paper background, loaded images, CORS fallback placeholders, memos, and FamLink imprint', () => {
  const payload = buildPostcardExportPayload(makeSampleEntry());
  const mockCanvas = createMockCanvas();
  const loadedImages = [
    { naturalWidth: 1200, naturalHeight: 900 },
    null, // simulated CORS load failure
    { naturalWidth: 800, naturalHeight: 1200 },
  ];

  drawColorPostcardOnContext(mockCanvas.ctx, payload, loadedImages);

  // Background fill uses Warm Ivory (#FAF8F3)
  const bgOp = mockCanvas.ops.find(
    (o) => typeof o === 'object' && o.op === 'fillRect' && o.w === 1080 && o.h === 1350
  );
  assert.ok(bgOp);
  assert.equal(bgOp.fillStyle, '#FAF8F3');

  // Only the 2 valid images are drawn via drawImage; failed cell & empty 4th cell get placeholder
  assert.equal(mockCanvas.drawnImages.length, 2);

  // Rendered texts include color title, weekLabel, placeholder #노랑, memo, and FamLink imprint
  const allTexts = mockCanvas.texts.map((t) => t.text);
  assert.equal(allTexts.includes('노랑의 기록'), true);
  assert.equal(allTexts.includes('2026년 16주차'), true);
  assert.equal(allTexts.includes('#노랑'), true);
  assert.equal(allTexts.includes('FamLink'), true);
  assert.equal(allTexts.includes('Color Postcard'), true);
  assert.equal(allTexts.includes('2026-W16'), true);

  // Line dash is cleanly reset after dashed divider
  assert.deepEqual(mockCanvas.getLineDash(), []);

  // 4+ memos extra-count line must stay strictly above footer divider (Y = 1230) with safe clearance
  const manyMemoPayload = buildPostcardExportPayload(
    makeSampleEntry({
      memos: [
        { postId: '1', senderKey: 'p-1', senderName: '엄마', text: '메모 1' },
        { postId: '2', senderKey: 'p-2', senderName: '아빠', text: '메모 2' },
        { postId: '3', senderKey: 'p-3', senderName: '민수', text: '메모 3' },
        { postId: '4', senderKey: 'p-4', senderName: '지우', text: '메모 4' },
      ],
    })
  );
  const manyCanvas = createMockCanvas();
  drawColorPostcardOnContext(manyCanvas.ctx, manyMemoPayload, []);
  const extraText = manyCanvas.texts.find((t) =>
    t.text.includes('외 1명의 한 줄 메모가 더 담겨 있어요')
  );
  assert.ok(extraText);
  // Footer divider is at cardY (44) + cardH (1262) - 76 = 1230; 20px text needs >= 24px clearance
  assert.equal(extraText.y + 24 <= 1230, true);
});

test('exportColorPostcard on web prefers Web Share API when supported, handles AbortError cancel, and falls back to PNG download', async () => {
  const payload = buildPostcardExportPayload(makeSampleEntry());

  // 1. Web Share API file sharing supported
  const sharedPayloads = [];
  const downloads = [];
  const resShare = await exportColorPostcard(payload, {
    platformOS: 'web',
    createCanvas: () => createMockCanvas().canvas,
    loadImage: async (uri) =>
      uri.includes('yellow-2') ? null : { naturalWidth: 800, naturalHeight: 800 },
    webNavigator: {
      canShare: (data) => Array.isArray(data?.files) && data.files.length === 1,
      share: async (data) => {
        sharedPayloads.push(data);
      },
    },
    triggerWebDownload: (blob, fileName) => downloads.push({ blob, fileName }),
  });

  assert.equal(resShare.ok, true);
  assert.equal(resShare.method, 'web-share');
  assert.equal(resShare.failedPhotoCount, 1);
  assert.equal(sharedPayloads.length, 1);
  assert.equal(sharedPayloads[0].files[0].type, 'image/png');
  assert.equal(downloads.length, 0);

  // 2. Web Share API user cancellation (AbortError) does NOT trigger download
  const resCancel = await exportColorPostcard(payload, {
    platformOS: 'web',
    createCanvas: () => createMockCanvas().canvas,
    loadImage: async () => ({ naturalWidth: 500, naturalHeight: 500 }),
    webNavigator: {
      canShare: () => true,
      share: async () => {
        const err = new Error('User cancelled');
        err.name = 'AbortError';
        throw err;
      },
    },
    triggerWebDownload: (blob, fileName) => downloads.push({ blob, fileName }),
  });
  assert.equal(resCancel.ok, false);
  assert.equal(resCancel.method, 'cancelled');
  assert.equal(downloads.length, 0);

  // 3. Web Share API unsupported -> downloads PNG directly
  const resDownload = await exportColorPostcard(payload, {
    platformOS: 'web',
    createCanvas: () => createMockCanvas().canvas,
    loadImage: async () => null, // all photos fail -> still succeeds with color placeholders
    webNavigator: null,
    triggerWebDownload: (blob, fileName) => downloads.push({ blob, fileName }),
  });
  assert.equal(resDownload.ok, true);
  assert.equal(resDownload.method, 'web-download');
  assert.equal(resDownload.failedPhotoCount, 3);
  assert.equal(downloads.length, 1);
  assert.equal(
    downloads[0].fileName,
    'famlink-postcard-2026-W16-sunshine_yellow.png'
  );
  assert.equal(downloads[0].blob.type, 'image/png');

  // 4. Canvas creation error returns graceful error result
  const resNoCanvas = await exportColorPostcard(payload, {
    platformOS: 'web',
    createCanvas: () => null,
  });
  assert.equal(resNoCanvas.ok, false);
  assert.equal(resNoCanvas.method, 'error');
  assert.ok(resNoCanvas.error);

  // 5. dataUrlToBlob fallback preserves binary PNG magic bytes (0x89 0x50 0x4E 0x47) without UTF-8 corruption when fetch is unavailable
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = undefined;
    const fallbackDownloads = [];
    const resFallback = await exportColorPostcard(payload, {
      platformOS: 'web',
      createCanvas: () => createMockCanvas({ toBlobReturnsNull: true }).canvas,
      loadImage: async () => null,
      webNavigator: null,
      triggerWebDownload: (blob, fileName) =>
        fallbackDownloads.push({ blob, fileName }),
    });
    assert.equal(resFallback.ok, true);
    assert.equal(fallbackDownloads.length, 1);
    const bytes = new Uint8Array(await fallbackDownloads[0].blob.arrayBuffer());
    assert.deepEqual(Array.from(bytes.slice(0, 4)), [0x89, 0x50, 0x4e, 0x47]);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('exportColorPostcard on mobile native uses React Native Share.share fallback cleanly', async () => {
  const payload = buildPostcardExportPayload(makeSampleEntry());
  mockPlatformOS = 'ios';
  nativeShareCalls.length = 0;
  nativeShareImpl = async (content) => {
    nativeShareCalls.push(content);
    return { action: 'sharedAction' };
  };

  const resNative = await exportColorPostcard(payload);
  assert.equal(resNative.ok, true);
  assert.equal(resNative.method, 'native-share');
  assert.equal(nativeShareCalls.length, 1);
  assert.equal(nativeShareCalls[0].message.includes('2026년 16주차'), true);
  assert.equal(nativeShareCalls[0].message.includes('노랑의 기록'), true);

  // Dismissed share sheet
  nativeShareImpl = async () => ({ action: 'dismissedAction' });
  const resDismissed = await exportColorPostcard(payload);
  assert.equal(resDismissed.ok, false);
  assert.equal(resDismissed.method, 'cancelled');

  // Share error
  nativeShareImpl = async () => {
    throw new Error('Share unavailable');
  };
  const resErr = await exportColorPostcard(payload);
  assert.equal(resErr.ok, false);
  assert.equal(resErr.method, 'error');
  assert.equal(resErr.error, 'Share unavailable');

  mockPlatformOS = 'web';
});

test('Static UI & theme integrity checks for ColorArchiveModal, FeedStyles, and colorPostcardExporter', () => {
  const modalSrc = fs.readFileSync(
    path.join(ROOT, 'components/feed/ColorArchiveModal.tsx'),
    'utf8'
  );
  const exporterSrc = fs.readFileSync(
    path.join(ROOT, 'components/feed/colorPostcardExporter.ts'),
    'utf8'
  );
  const stylesSrc = fs.readFileSync(
    path.join(ROOT, 'components/feed/FeedStyles.ts'),
    'utf8'
  );

  // CTA button, loading indicator, stale-export guard, and Alert notifications in ColorArchiveModal
  assert.equal(modalSrc.includes('엽서 저장 / 공유하기'), true);
  assert.equal(modalSrc.includes('ActivityIndicator'), true);
  assert.equal(modalSrc.includes('isExporting'), true);
  assert.equal(modalSrc.includes('exportSessionIdRef'), true);
  assert.equal(modalSrc.includes('Alert.alert'), true);
  assert.equal(modalSrc.includes('exportColorPostcard'), true);

  // CORS handling, cache-bypass retry, and 4:5 dimensions in exporter
  assert.equal(exporterSrc.includes("crossOrigin = 'anonymous'"), true);
  assert.equal(exporterSrc.includes("mode: 'cors', cache: 'no-cache'"), true);
  assert.equal(exporterSrc.includes('POSTCARD_CANVAS_WIDTH = 1080'), true);
  assert.equal(exporterSrc.includes('POSTCARD_CANVAS_HEIGHT = 1350'), true);

  // Web maxWidth preserved and zero legacy colors
  assert.equal(stylesSrc.includes('MODAL_SHEET_MAX_WIDTH'), true);
  for (const src of [modalSrc, exporterSrc, stylesSrc]) {
    assert.equal(src.includes('#FF7E82'), false);
    assert.equal(src.includes('#F8F9FA'), false);
    assert.equal(src.includes('#F2F2F7'), false);
  }
});

test('drawColorPostcardOnContext renders 1 to 10 photos in adaptive Bento Grid without clipping or empty holes', () => {
  for (const count of [1, 3, 5, 7, 10]) {
    const photos = Array.from({ length: count }, (_, i) => ({
      postId: `p-${i + 1}`,
      uri: `https://example.com/photo-${i + 1}.jpg`,
      senderKey: `m-${i + 1}`,
      senderName: `가족${i + 1}`,
    }));
    const payload = buildPostcardExportPayload(
      makeSampleEntry({
        participantCount: count,
        totalMembers: count,
        collagePhotos: photos,
      })
    );
    assert.equal(payload.photos.length, count);

    const mockCanvas = createMockCanvas();
    const loaded = photos.map(() => ({ naturalWidth: 1000, naturalHeight: 750 }));
    drawColorPostcardOnContext(mockCanvas.ctx, payload, loaded);

    assert.equal(mockCanvas.drawnImages.length, count);
    for (const imgCall of mockCanvas.drawnImages) {
      assert.ok(imgCall.dw > 0 && imgCall.dh > 0);
      assert.ok(imgCall.dx >= 190 && imgCall.dx + imgCall.dw <= 890.01);
      assert.ok(imgCall.dy >= 190 && imgCall.dy + imgCall.dh <= 890.01);
    }
  }
});
