import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';

// Enable extensionless .ts relative imports under Node ESM test runner
register(
  `data:text/javascript,${encodeURIComponent(`
    import fs from 'node:fs';
    import { fileURLToPath, pathToFileURL } from 'node:url';
    import path from 'node:path';
    export async function resolve(specifier, context, nextResolve) {
      if ((specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier) && context.parentURL) {
        const parentDir = path.dirname(fileURLToPath(context.parentURL));
        const tsCandidate = path.resolve(parentDir, specifier + '.ts');
        if (fs.existsSync(tsCandidate)) {
          return nextResolve(pathToFileURL(tsCandidate).href, context);
        }
      }
      return nextResolve(specifier, context);
    }
  `)}`
);

const asyncStore = new Map();
const storageFiles = new Map();
let nextUploadImpl = null;
let nextGenerateImpl = null;
const generateCalls = [];

const asyncStorageMock = {
  getItem: async (k) => (asyncStore.has(k) ? asyncStore.get(k) : null),
  setItem: async (k, v) => {
    asyncStore.set(k, v);
  },
  removeItem: async (k) => {
    asyncStore.delete(k);
  },
};

const supabaseMock = {
  storage: {
    from: () => ({
      upload: async (filePath, body) => {
        if (nextUploadImpl) {
          const fn = nextUploadImpl;
          nextUploadImpl = null;
          return fn(filePath, body);
        }
        const name = filePath.replace(/^petmong_stages\//, '');
        storageFiles.set(name, { name, updated_at: new Date().toISOString(), body });
        return { error: null };
      },
      list: async (_prefix, opts) => {
        const search = opts?.search || '';
        const data = [...storageFiles.values()].filter((f) => f.name.includes(search));
        return { data, error: null };
      },
      remove: async (paths) => {
        for (const p of paths) {
          storageFiles.delete(p.replace(/^petmong_stages\//, ''));
        }
        return { error: null };
      },
      getPublicUrl: (filePath) => ({
        data: { publicUrl: `https://cdn.example.com/storage/v1/object/public/family-photos/${filePath}` },
      }),
    }),
  },
};

mock.module('@react-native-async-storage/async-storage', {
  defaultExport: asyncStorageMock,
});

mock.module('../lib/supabase.ts', {
  namedExports: { supabase: supabaseMock },
});

mock.module('../lib/imageTransparencyService.ts', {
  namedExports: {
    makeBackgroundTransparentOnDevice: async (url) => url,
  },
});

mock.module('../lib/petmongEvolution.ts', {
  namedExports: {
    detectArchetype: () => 'animal',
    getStageEvolutionPrompt: (stage, traits) => `Stage ${stage} prompt for ${traits}`,
  },
});

mock.module('../services/geminiService.ts', {
  namedExports: {
    isGeminiConfigured: () => true,
    analyzeImageWithGeminiVision: async () => 'Cute orange puppy mascot #FF6B47',
    generateImageWithGeminiModels: async (parts) => {
      generateCalls.push(parts);
      if (nextGenerateImpl) {
        const fn = nextGenerateImpl;
        nextGenerateImpl = null;
        return fn(parts);
      }
      const refData = parts.find((p) => p.inlineData)?.inlineData?.data || 'none';
      const idx = generateCalls.length;
      return `data:image/png;base64,${Buffer.from(`gen-${idx}-from-${refData}`).toString('base64')}`;
    },
  },
});

const { detectSpecies, createPetmongSvg } = await import('../lib/petmongSvgGenerator.ts');
const cache = await import('../lib/petmongStageCache.ts');
const service = await import('../lib/petmongEvolutionService.ts');

test.beforeEach(() => {
  asyncStore.clear();
  storageFiles.clear();
  nextUploadImpl = null;
  nextGenerateImpl = null;
  generateCalls.length = 0;
});

test('detectSpecies identifies all 10 lineages and defaults to fantasy', () => {
  assert.equal(detectSpecies('🐶', '멍멍이'), 'canine');
  assert.equal(detectSpecies('🐱', '야옹이'), 'feline');
  assert.equal(detectSpecies('🐰', '토순이'), 'rabbit');
  assert.equal(detectSpecies('🐻', '곰돌이'), 'bear');
  assert.equal(detectSpecies('🐣', '삐약이'), 'bird');
  assert.equal(detectSpecies('🦊', '여우'), 'fox');
  assert.equal(detectSpecies('🦌', '사슴'), 'deer');
  assert.equal(detectSpecies('🐹', '햄찌'), 'rodent');
  assert.equal(detectSpecies('🐉', '드래곤'), 'dragon');
  assert.equal(detectSpecies('🦭', '물범'), 'aquatic');
  assert.equal(detectSpecies('', ''), 'fantasy');
  assert.equal(detectSpecies('✨', '별빛몽'), 'fantasy');
});

test('createPetmongSvg generates valid base64 SVG across stages 1~4 and clamps out-of-range stages', () => {
  for (const stage of [1, 2, 3, 4]) {
    const uri = createPetmongSvg(stage, '#FF6B47', '다정한', 'canine');
    assert.ok(uri.startsWith('data:image/svg+xml;base64,'));
    const decoded = Buffer.from(uri.replace('data:image/svg+xml;base64,', ''), 'base64').toString('utf8');
    assert.ok(decoded.includes('<svg'));
    assert.ok(decoded.includes('</svg>'));
    assert.ok(decoded.includes('#FF6B47'));
  }

  assert.equal(createPetmongSvg(0, '#123456', '다정한', 'feline'), createPetmongSvg(1, '#123456', '다정한', 'feline'));
  assert.equal(createPetmongSvg(99, '#123456', '다정한', 'feline'), createPetmongSvg(4, '#123456', '다정한', 'feline'));
});

test('petmongEvolutionService re-exports exact references and has zero circular imports', () => {
  assert.equal(service.computeImageSignature, cache.computeImageSignature);
  assert.equal(service.getPetmongMeta, cache.getPetmongMeta);
  assert.equal(service.savePetmongMeta, cache.savePetmongMeta);
  assert.equal(service.clearLocalPetmongStageCache, cache.clearLocalPetmongStageCache);
  assert.equal(service.getPetmongStageImages, cache.getPetmongStageImages);
  assert.equal(service.savePetmongStageImage, cache.savePetmongStageImage);
  assert.equal(service.resetPetmongStageImages, cache.resetPetmongStageImages);
  assert.equal(service.detectSpecies, detectSpecies);
  assert.equal(service.createPetmongSvg, createPetmongSvg);

  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const cacheCode = fs.readFileSync(path.join(root, 'lib/petmongStageCache.ts'), 'utf8');
  const svgCode = fs.readFileSync(path.join(root, 'lib/petmongSvgGenerator.ts'), 'utf8');
  assert.equal(svgCode.includes('petmongEvolutionService'), false);
  assert.equal(svgCode.includes('petmongStageCache'), false);
  assert.equal(cacheCode.includes('petmongEvolutionService'), false);
  assert.equal(cacheCode.includes('petmongSvgGenerator'), false);
});

test('baseSignature invalidates stale local cache when character image changes on another device', async () => {
  const charId = 'char-sig-1';
  const imgA = 'https://cdn.example.com/pet_v1.png?token=111';
  const imgB = 'https://cdn.example.com/pet_v2.png?token=222';

  await service.savePetmongMeta(charId, { baseSignature: service.computeImageSignature(imgA) });
  await service.savePetmongStageImage(charId, 1, imgA);
  await service.savePetmongStageImage(charId, 2, 'https://cdn.example.com/stage2_old.png');

  const sameRes = await service.getPetmongStageImages(charId, 'https://cdn.example.com/pet_v1.png?token=999');
  assert.equal(sameRes[2], 'https://cdn.example.com/stage2_old.png');

  const changedRes = await service.getPetmongStageImages(charId, imgB);
  assert.equal(changedRes[1], imgB);
  assert.equal(changedRes[2], undefined);
  const updatedMeta = await service.getPetmongMeta(charId);
  assert.equal(updatedMeta.baseSignature, service.computeImageSignature(imgB));
});

test('Supabase Storage sync loads stages generated on another device when local cache is empty', async () => {
  const charId = 'char-cloud-1';
  storageFiles.set(`${charId}_stage_2.png`, {
    name: `${charId}_stage_2.png`,
    updated_at: '2026-12-21T00:00:00.000Z',
    body: new Uint8Array([1, 2, 3]),
  });

  const stages = await service.getPetmongStageImages(charId);
  assert.ok(stages[2]?.includes(`petmong_stages/${charId}_stage_2.png?v=`));
});

test('jobEpochs blocks stale Storage upload overwrite after resetPetmongStageImages', async () => {
  const charId = 'char-epoch-1';
  let resolveUpload;
  nextUploadImpl = () =>
    new Promise((resolve) => {
      resolveUpload = resolve;
    });

  const b64Stage1 = `data:image/png;base64,${Buffer.from('old-pet').toString('base64')}`;
  await service.savePetmongStageImage(charId, 1, b64Stage1);

  await service.resetPetmongStageImages(charId);

  resolveUpload({ error: null });
  await new Promise((r) => setTimeout(r, 20));

  const afterReset = await service.getPetmongStageImages(charId);
  assert.equal(afterReset[1], undefined);
});

test('1->2->3->4 lineage chaining uses previous stage in-memory base64 as reference', async () => {
  const charId = 'char-chain-1';
  const stage1B64 = `data:image/png;base64,${Buffer.from('stage-1-origin').toString('base64')}`;
  await service.savePetmongStageImage(charId, 1, stage1B64);

  const character = { id: charId, name: '몽이', emoji: '🐶', image_url: stage1B64, personality: '다정한' };

  const s2 = await service.generateStageAiImage(character, 2);
  assert.ok(s2.startsWith('data:image/png;base64,'));
  const s2RefUsed = generateCalls[0][0].inlineData.data;
  assert.equal(Buffer.from(s2RefUsed, 'base64').toString('utf8'), 'stage-1-origin');

  const s3 = await service.generateStageAiImage(character, 3);
  const s3RefUsed = generateCalls[1][0].inlineData.data;
  assert.equal(s3RefUsed, s2.replace(/^data:image\/png;base64,/, ''));

  const s4 = await service.generateStageAiImage(character, 4);
  const s4RefUsed = generateCalls[2][0].inlineData.data;
  assert.equal(s4RefUsed, s3.replace(/^data:image\/png;base64,/, ''));
});

test('startBackgroundStagePreGeneration completes stages 1~4 on forceRegenerate without self-preempting', async () => {
  const charId = 'char-bg-force-1';
  const stage1B64 = `data:image/png;base64,${Buffer.from('fresh-reincarnation').toString('base64')}`;
  const character = { id: charId, name: '복실이', emoji: '🐶', image_url: stage1B64, style_preset: 'cozy_creature' };

  const updatedStages = [];
  const origSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn) => origSetTimeout(fn, 0);

  try {
    await service.startBackgroundStagePreGeneration(
      character,
      (stage) => {
        updatedStages.push(stage);
      },
      true
    );
  } finally {
    globalThis.setTimeout = origSetTimeout;
  }

  assert.deepEqual(updatedStages, [1, 2, 3, 4]);
  assert.equal(service.isStageGenerationRunning(charId), false);
  const cached = await service.getPetmongStageImages(charId);
  assert.ok(cached[1]);
  assert.ok(cached[2]);
  assert.ok(cached[3]);
  assert.ok(cached[4]);
});

test('resetPetmongStageImages during in-flight generation resolves attached waiters and blocks stale stage writes', async () => {
  const charId = 'char-inflight-reset-1';
  const oldStage1 = `data:image/png;base64,${Buffer.from('old-pet-v1').toString('base64')}`;
  const character = { id: charId, name: '구버전몽', emoji: '🐶', image_url: oldStage1 };

  let resolveGemini;
  nextGenerateImpl = () =>
    new Promise((resolve) => {
      resolveGemini = resolve;
    });

  const origSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn) => origSetTimeout(fn, 0);

  try {
    const job1Promise = service.startBackgroundStagePreGeneration(character, undefined, true);
    // Wait until Stage 2 Gemini call is actually in-flight
    while (!resolveGemini) {
      await new Promise((r) => origSetTimeout(r, 5));
    }

    // Attach a second caller (like PetmongGrowthBookModal) while job 1 is running
    let waiterResolved = false;
    const waiterPromise = service
      .startBackgroundStagePreGeneration(character, () => {}, false)
      .then(() => {
        waiterResolved = true;
      });

    // User reincarnates mid-generation
    await service.resetPetmongStageImages(charId);

    // Waiter must resolve promptly instead of hanging forever
    await Promise.race([
      waiterPromise,
      new Promise((_, reject) => origSetTimeout(() => reject(new Error('Waiter hung after reset')), 200)),
    ]);
    assert.equal(waiterResolved, true);
    assert.equal(service.isStageGenerationRunning(charId), false);

    // Now the stale Gemini call from old pet finishes
    resolveGemini(`data:image/png;base64,${Buffer.from('stale-old-stage2').toString('base64')}`);
    await job1Promise;
    await new Promise((r) => origSetTimeout(r, 20));

    // Stale stage 2 must NOT have been written to RAM, AsyncStorage, or Supabase Storage
    const afterReset = await service.getPetmongStageImages(charId);
    assert.equal(afterReset[2], undefined);
    assert.equal(asyncStore.get(`@famlink_petmong_stage_${charId}_2`), undefined);
    assert.equal(storageFiles.has(`${charId}_stage_2.png`), false);
  } finally {
    globalThis.setTimeout = origSetTimeout;
  }
});

test('baseSignature mismatch clears stale local cache AND immediately syncs new stages from Supabase Storage', async () => {
  const charId = 'char-sig-cloud-sync-1';
  const imgA = 'https://cdn.example.com/pet_old.png?v=1';
  const imgB = 'https://cdn.example.com/pet_new.png?v=2';

  // Device B has old pet cached locally
  await service.savePetmongMeta(charId, { baseSignature: service.computeImageSignature(imgA) });
  await service.savePetmongStageImage(charId, 1, imgA);
  await service.savePetmongStageImage(charId, 2, 'https://cdn.example.com/old_stage2.png');

  // Device A reincarnated to imgB and uploaded new stages 1~4 to Supabase Storage
  storageFiles.set(`${charId}_stage_1.png`, {
    name: `${charId}_stage_1.png`,
    updated_at: '2026-12-21T01:00:00.000Z',
    body: new Uint8Array([1]),
  });
  storageFiles.set(`${charId}_stage_2.png`, {
    name: `${charId}_stage_2.png`,
    updated_at: '2026-12-21T01:00:01.000Z',
    body: new Uint8Array([2]),
  });
  storageFiles.set(`${charId}_stage_3.png`, {
    name: `${charId}_stage_3.png`,
    updated_at: '2026-12-21T01:00:02.000Z',
    body: new Uint8Array([3]),
  });

  // Device B calls getPetmongStageImages with new base image URL
  const synced = await service.getPetmongStageImages(charId, imgB);
  assert.ok(synced[1]?.includes(`petmong_stages/${charId}_stage_1.png?v=`));
  assert.ok(synced[2]?.includes(`petmong_stages/${charId}_stage_2.png?v=`));
  assert.ok(synced[3]?.includes(`petmong_stages/${charId}_stage_3.png?v=`));
  assert.equal((await service.getPetmongMeta(charId)).baseSignature, service.computeImageSignature(imgB));
});

test('clearRemotePetmongStageFiles only removes exact characterId prefix files', async () => {
  storageFiles.set('char-1_stage_2.png', { name: 'char-1_stage_2.png', updated_at: new Date().toISOString() });
  storageFiles.set('char-10_stage_2.png', { name: 'char-10_stage_2.png', updated_at: new Date().toISOString() });

  await cache.clearRemotePetmongStageFiles('char-1');

  assert.equal(storageFiles.has('char-1_stage_2.png'), false);
  assert.equal(storageFiles.has('char-10_stage_2.png'), true);
});

test('Web IndexedDB persistence saves, reloads across RAM/AsyncStorage clear, and clears cleanly', async () => {
  const idbData = new Map();
  const makeRequest = (executor) => {
    const req = {};
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.({ target: req });
      } catch (err) {
        req.onerror?.(err);
      }
    });
    return req;
  };
  const fakeDb = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => {},
    transaction: () => ({
      objectStore: () => ({
        get: (k) => makeRequest(() => idbData.get(k)),
        put: (v, k) => makeRequest(() => { idbData.set(k, v); return k; }),
        delete: (k) => makeRequest(() => { idbData.delete(k); return undefined; }),
      }),
    }),
  };

  const prevWindow = globalThis.window;
  globalThis.window = {
    indexedDB: {
      open: () => makeRequest(() => fakeDb),
    },
  };

  try {
    const charId = 'char-idb-1';
    const stage1Url = 'https://cdn.example.com/idb_stage1.png';
    const stage2Url = 'https://cdn.example.com/idb_stage2.png';

    await service.savePetmongMeta(charId, { baseSignature: service.computeImageSignature(stage1Url), stylePreset: 'storybook' });
    await service.savePetmongStageImage(charId, 1, stage1Url);
    await service.savePetmongStageImage(charId, 2, stage2Url);

    assert.ok(idbData.has(`@famlink_petmong_stages_${charId}`));
    assert.ok(idbData.has(`@famlink_petmong_meta_${charId}`));

    // Clear AsyncStorage while keeping IndexedDB to verify IDB priority path
    asyncStore.clear();
    const idbStages = idbData.get(`@famlink_petmong_stages_${charId}`);
    assert.equal(idbStages[1], stage1Url);
    assert.equal(idbStages[2], stage2Url);

    // Clear local cache removes IndexedDB entries too
    await service.clearLocalPetmongStageCache(charId);
    assert.equal(idbData.has(`@famlink_petmong_stages_${charId}`), false);
    assert.equal(idbData.has(`@famlink_petmong_meta_${charId}`), false);

    // Seed IndexedDB directly (simulating cold browser reload with empty RAM & AsyncStorage)
    idbData.set(`@famlink_petmong_stages_${charId}`, { 1: stage1Url, 2: stage2Url });
    idbData.set(`@famlink_petmong_meta_${charId}`, { baseSignature: service.computeImageSignature(stage1Url), stylePreset: 'storybook' });

    const reloadedStages = await service.getPetmongStageImages(charId, stage1Url);
    const reloadedMeta = await service.getPetmongMeta(charId);
    assert.equal(reloadedStages[1], stage1Url);
    assert.equal(reloadedStages[2], stage2Url);
    assert.equal(reloadedMeta.stylePreset, 'storybook');
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
});

test('legacy AsyncStorage cache without meta.baseSignature is invalidated and re-synced with expectedBaseImageUrl', async () => {
  const charId = 'char-legacy-async-1';
  const oldStage1 = 'https://cdn.example.com/old_legacy_pet.png';
  const oldStage2 = 'https://cdn.example.com/old_legacy_stage2.png';
  const newDbImage = 'https://cdn.example.com/fresh_pet.png?v=10';

  // Seed legacy cache in AsyncStorage with NO meta.baseSignature
  asyncStore.set(`@famlink_petmong_stages_${charId}`, JSON.stringify({ 1: oldStage1, 2: oldStage2 }));
  asyncStore.set(`@famlink_petmong_stage_${charId}_1`, oldStage1);
  asyncStore.set(`@famlink_petmong_stage_${charId}_2`, oldStage2);

  const synced = await service.getPetmongStageImages(charId, newDbImage);
  assert.equal(synced[1], newDbImage);
  assert.equal(synced[2], undefined);
  assert.equal(asyncStore.get(`@famlink_petmong_stage_${charId}_2`), undefined);
  assert.equal((await service.getPetmongMeta(charId)).baseSignature, service.computeImageSignature(newDbImage));
});

test('legacy IndexedDB cache without meta.baseSignature and polluted stages[1] mismatch are invalidated on cold reload', async () => {
  const idbData = new Map();
  const makeRequest = (executor) => {
    const req = {};
    queueMicrotask(() => {
      try {
        req.result = executor();
        req.onsuccess?.({ target: req });
      } catch (err) {
        req.onerror?.(err);
      }
    });
    return req;
  };
  const fakeDb = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => {},
    transaction: () => ({
      objectStore: () => ({
        get: (k) => makeRequest(() => idbData.get(k)),
        put: (v, k) => makeRequest(() => { idbData.set(k, v); return k; }),
        delete: (k) => makeRequest(() => { idbData.delete(k); return undefined; }),
      }),
    }),
  };

  const prevWindow = globalThis.window;
  globalThis.window = {
    indexedDB: {
      open: () => makeRequest(() => fakeDb),
    },
  };

  try {
    // Case 1: Legacy IDB cache with NO meta.baseSignature
    const charLegacy = 'char-idb-legacy-1';
    const newImg = 'https://cdn.example.com/new_pet_v3.png';
    idbData.set(`@famlink_petmong_stages_${charLegacy}`, {
      1: 'https://cdn.example.com/stale_idb_s1.png',
      2: 'https://cdn.example.com/stale_idb_s2.png',
    });

    const res1 = await service.getPetmongStageImages(charLegacy, newImg);
    assert.equal(res1[1], newImg);
    assert.equal(res1[2], undefined);
    assert.equal((await service.getPetmongMeta(charLegacy)).baseSignature, service.computeImageSignature(newImg));

    // Case 2: Polluted IDB cache where meta.baseSignature matches newImg, but stages[1] is still an old non-managed URL
    const charPolluted = 'char-idb-polluted-1';
    idbData.set(`@famlink_petmong_meta_${charPolluted}`, {
      baseSignature: service.computeImageSignature(newImg),
    });
    idbData.set(`@famlink_petmong_stages_${charPolluted}`, {
      1: 'https://cdn.example.com/old_polluted_s1.png',
      2: 'https://cdn.example.com/old_polluted_s2.png',
    });

    const res2 = await service.getPetmongStageImages(charPolluted, newImg);
    assert.equal(res2[1], newImg);
    assert.equal(res2[2], undefined);
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
});

test('managed Supabase Storage stage 1 URL is preserved across repeated getPetmongStageImages calls when meta.baseSignature matches', async () => {
  const charId = 'char-managed-storage-1';
  const dbBaseImg = 'https://cdn.example.com/db_avatar_v5.png?token=abc';

  storageFiles.set(`${charId}_stage_1.png`, {
    name: `${charId}_stage_1.png`,
    updated_at: '2026-12-22T01:00:00.000Z',
    body: new Uint8Array([1]),
  });
  storageFiles.set(`${charId}_stage_2.png`, {
    name: `${charId}_stage_2.png`,
    updated_at: '2026-12-22T01:00:01.000Z',
    body: new Uint8Array([2]),
  });

  const first = await service.getPetmongStageImages(charId, dbBaseImg);
  assert.ok(first[1]?.includes(`petmong_stages/${charId}_stage_1.png?v=`));
  assert.ok(first[2]?.includes(`petmong_stages/${charId}_stage_2.png?v=`));

  // Wait a microtask for async meta persistence on fresh cloud sync
  await new Promise((r) => setTimeout(r, 10));

  // Clear remote storage to prove second call hits valid RAM cache without false invalidation
  storageFiles.clear();
  const second = await service.getPetmongStageImages(charId, dbBaseImg);
  assert.equal(second[1], first[1]);
  assert.equal(second[2], first[2]);
});

test('immediate back-to-back getPetmongStageImages after fresh cloud sync does not self-invalidate before meta persists', async () => {
  const charId = 'char-immediate-cloud-sync-1';
  const dbBaseImg = 'https://cdn.example.com/db_avatar_immediate.png';

  storageFiles.set(`${charId}_stage_1.png`, {
    name: `${charId}_stage_1.png`,
    updated_at: '2026-12-22T02:00:00.000Z',
    body: new Uint8Array([1]),
  });
  storageFiles.set(`${charId}_stage_2.png`, {
    name: `${charId}_stage_2.png`,
    updated_at: '2026-12-22T02:00:01.000Z',
    body: new Uint8Array([2]),
  });

  const first = await service.getPetmongStageImages(charId, dbBaseImg);
  assert.ok(first[1]?.includes(`petmong_stages/${charId}_stage_1.png?v=`));
  assert.ok(first[2]?.includes(`petmong_stages/${charId}_stage_2.png?v=`));

  // NO setTimeout: immediately clear remote storage and call again
  storageFiles.clear();
  const second = await service.getPetmongStageImages(charId, dbBaseImg);
  assert.equal(second[1], first[1]);
  assert.equal(second[2], first[2]);
});

test('locally transparentized stage 1 saved under matching baseSignature is NOT falsely invalidated while Storage upload is offline/pending', async () => {
  const charId = 'char-transparent-offline-1';
  const origDbImg = 'https://cdn.example.com/original_opaque_pet.jpg';
  const transparentStage1 = `data:image/png;base64,${Buffer.from('transparent-stage-1-png-bytes').toString('base64')}`;
  const stage2Img = `data:image/png;base64,${Buffer.from('generated-stage-2-png-bytes').toString('base64')}`;

  // Simulate Storage upload failure (offline) so stage 1 stays a local data:image/png URI
  nextUploadImpl = async () => ({ error: new Error('network offline') });

  await service.savePetmongMeta(charId, {
    baseSignature: service.computeImageSignature(origDbImg),
  });
  await service.savePetmongStageImage(charId, 1, transparentStage1);
  nextUploadImpl = async () => ({ error: new Error('network offline') });
  await service.savePetmongStageImage(charId, 2, stage2Img);

  const stages = await service.getPetmongStageImages(charId, origDbImg);
  assert.equal(stages[1], transparentStage1);
  assert.equal(stages[2], stage2Img);
});

test('corrupt "null" JSON in AsyncStorage bulk stages key recovers safely without throwing', async () => {
  const charId = 'char-corrupt-null-1';
  const freshImg = 'https://cdn.example.com/fresh_after_null.png';
  asyncStore.set(`@famlink_petmong_stages_${charId}`, 'null');

  const stages = await service.getPetmongStageImages(charId, freshImg);
  assert.equal(stages[1], freshImg);
});
