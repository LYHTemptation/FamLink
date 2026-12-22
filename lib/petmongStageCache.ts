import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

const STAGE_IMAGES_PREFIX = '@famlink_petmong_stages_';
const STAGE_SINGLE_PREFIX = '@famlink_petmong_stage_';
const STAGE_META_PREFIX = '@famlink_petmong_meta_';

const IDB_NAME = 'famlink_petmong_db';
const IDB_STORE = 'stage_images';

export interface PetmongStageMeta {
  baseSignature?: string;
  stage1Signature?: string;
  stylePreset?: string;
  updatedAt?: number;
}

export interface PetmongStageCacheHooks {
  getEpoch?: (characterId: string) => number;
  onStageSaved?: (characterId: string, stageNum: number, imageUrl: string) => void;
  onStageReset?: (characterId: string) => void;
}

let cacheHooks: PetmongStageCacheHooks = {};
const fallbackEpochs = new Map<string, number>();

export function registerPetmongStageCacheHooks(hooks: PetmongStageCacheHooks): void {
  cacheHooks = { ...cacheHooks, ...hooks };
}

function getCurrentEpoch(characterId: string): number {
  return cacheHooks.getEpoch ? cacheHooks.getEpoch(characterId) : fallbackEpochs.get(characterId) || 0;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// High-speed RAM Memory Cache for multi-megabyte base64 stage images
const stageMemoryCache = new Map<string, Record<number, string>>();
// Preserves raw data:image/... base64 strings in RAM for 0ms, loss-free Stage 1->2->3->4 chaining
const stageBase64MemoryCache = new Map<string, Record<number, string>>();
const stageMetaMemoryCache = new Map<string, PetmongStageMeta>();

export function getCachedStageBase64Map(characterId?: string | null): Record<number, string> | undefined {
  if (!characterId) return undefined;
  return stageBase64MemoryCache.get(characterId);
}

// Compute a fast, deterministic signature of a base image URL/base64 so we only reset stages when the source photo genuinely changes
export function computeImageSignature(imgUrl?: string | null): string {
  if (!imgUrl) return '';
  if (imgUrl.startsWith('http://') || imgUrl.startsWith('https://')) {
    return imgUrl.split('?')[0];
  }
  const len = imgUrl.length;
  const head = imgUrl.slice(0, 64);
  const mid = imgUrl.slice(Math.floor(len / 2), Math.floor(len / 2) + 64);
  const tail = imgUrl.slice(Math.max(0, len - 64));
  return `b64:${len}:${head}:${mid}:${tail}`;
}

// Helper: Convert base64 data URI to Uint8Array for cross-platform upload
function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/^data:image\/[a-zA-Z0-9.+_-]+;base64,/, '');
  if (typeof (globalThis as any).Buffer !== 'undefined') {
    const buf = (globalThis as any).Buffer.from(clean, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// Upload stage image to Supabase Storage and return public HTTPS URL
async function uploadStageImageToStorage(characterId: string, stageNum: number, imageUrl: string): Promise<string> {
  if (!characterId || !stageNum || !imageUrl) return imageUrl;
  if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
    return imageUrl;
  }
  try {
    const isPng = imageUrl.startsWith('data:image/png');
    const isSvg = imageUrl.includes('image/svg') || imageUrl.includes('<svg');
    const ext = isSvg ? 'svg' : isPng ? 'png' : 'jpeg';
    const contentType = isSvg ? 'image/svg+xml' : isPng ? 'image/png' : 'image/jpeg';
    const filePath = `petmong_stages/${characterId}_stage_${stageNum}.${ext}`;

    const fileBody = base64ToUint8Array(imageUrl);

    const { error } = await supabase.storage
      .from('family-photos')
      .upload(filePath, fileBody, {
        contentType,
        upsert: true,
      });

    if (!error) {
      const { data: pubData } = supabase.storage
        .from('family-photos')
        .getPublicUrl(filePath);
      if (pubData?.publicUrl) {
        return `${pubData.publicUrl}?v=${Date.now()}`;
      }
    }
  } catch (err) {
    console.warn('uploadStageImageToStorage error:', err);
  }
  return imageUrl;
}

// Lightweight Native IndexedDB helper for Web (zero quota limits, persists across browser reloads)
function getIndexedDB(): Promise<any> {
  if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = (e: any) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = (e: any) => resolve(e.target.result);
      request.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
}

async function getIdbItem(key: string): Promise<any> {
  const db = await getIndexedDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
}

async function setIdbItem(key: string, val: any): Promise<boolean> {
  const db = await getIndexedDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.put(val, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch (_) {
      resolve(false);
    }
  });
}

async function removeIdbItem(key: string): Promise<boolean> {
  const db = await getIndexedDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch (_) {
      resolve(false);
    }
  });
}

// Persist & retrieve stage metadata (baseSignature, stylePreset) across sessions
export async function getPetmongMeta(characterId?: string | null): Promise<PetmongStageMeta> {
  if (!characterId) return {};
  const mem = stageMetaMemoryCache.get(characterId);
  if (mem) return mem;

  try {
    const idbVal = await getIdbItem(`${STAGE_META_PREFIX}${characterId}`);
    if (idbVal && typeof idbVal === 'object') {
      stageMetaMemoryCache.set(characterId, idbVal);
      return idbVal;
    }
  } catch (_) {}

  try {
    const raw = await AsyncStorage.getItem(`${STAGE_META_PREFIX}${characterId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      stageMetaMemoryCache.set(characterId, parsed);
      return parsed;
    }
  } catch (_) {}

  return {};
}

export async function savePetmongMeta(
  characterId: string,
  metaUpdate: Partial<PetmongStageMeta>
): Promise<PetmongStageMeta> {
  if (!characterId) return {};
  const existing = await getPetmongMeta(characterId);
  const merged: PetmongStageMeta = {
    ...existing,
    ...metaUpdate,
    updatedAt: Date.now(),
  };
  stageMetaMemoryCache.set(characterId, merged);
  try {
    await setIdbItem(`${STAGE_META_PREFIX}${characterId}`, merged);
  } catch (_) {}
  try {
    await AsyncStorage.setItem(`${STAGE_META_PREFIX}${characterId}`, JSON.stringify(merged));
  } catch (_) {}
  return merged;
}

// Local-only cache clear (safe to call when another device reincarnated the pet, without deleting new Storage files)
export async function clearLocalPetmongStageCache(characterId: string): Promise<void> {
  if (!characterId) return;
  stageMemoryCache.delete(characterId);
  stageBase64MemoryCache.delete(characterId);
  stageMetaMemoryCache.delete(characterId);
  try {
    await removeIdbItem(`${STAGE_IMAGES_PREFIX}${characterId}`);
    await removeIdbItem(`${STAGE_META_PREFIX}${characterId}`);
  } catch (_) {}
  try {
    await AsyncStorage.removeItem(`${STAGE_IMAGES_PREFIX}${characterId}`);
    await AsyncStorage.removeItem(`${STAGE_META_PREFIX}${characterId}`);
    for (const s of [1, 2, 3, 4]) {
      await AsyncStorage.removeItem(`${STAGE_SINGLE_PREFIX}${characterId}_${s}`).catch(() => {});
    }
  } catch (_) {}
}

// Remove remote stage files from Supabase Storage (used upon appearance change/reincarnation)
export async function clearRemotePetmongStageFiles(characterId: string): Promise<void> {
  if (!characterId) return;
  try {
    const { data: remoteFiles } = await supabase.storage
      .from('family-photos')
      .list('petmong_stages', { search: characterId });
    if (remoteFiles && remoteFiles.length > 0) {
      const stagePrefix = `${characterId}_stage_`;
      const pathsToDelete = remoteFiles
        .filter((f: any) => typeof f?.name === 'string' && f.name.startsWith(stagePrefix))
        .map((f: any) => `petmong_stages/${f.name}`);
      if (pathsToDelete.length > 0) {
        await supabase.storage.from('family-photos').remove(pathsToDelete);
      }
    }
  } catch (_) {}
}

// 1. Get cached stage images for a character: { 1: url, 2: url, 3: url, 4: url }
export async function getPetmongStageImages(
  characterId?: string | null,
  expectedBaseImageUrl: string | null = null
): Promise<Record<number, string>> {
  if (!characterId) return {};

  const expectedSig = expectedBaseImageUrl ? computeImageSignature(expectedBaseImageUrl) : '';

  // 1. Restore local cache from RAM -> Web IndexedDB -> AsyncStorage before signature verification
  let loadedFromRam = false;
  const cachedRam = stageMemoryCache.get(characterId);
  let stages: Record<number, string> = cachedRam ? { ...cachedRam } : {};
  if (Object.keys(stages).length > 0) {
    loadedFromRam = true;
  } else {
    // 1a. Try Web IndexedDB (Unlimited quota, persists perfectly across page reloads)
    try {
      const fromIdb = await getIdbItem(`${STAGE_IMAGES_PREFIX}${characterId}`);
      if (fromIdb && typeof fromIdb === 'object' && !Array.isArray(fromIdb) && Object.keys(fromIdb).length > 0) {
        stages = { ...fromIdb };
      }
    } catch (_) {}

    // 1b. Try bulk & individual stage keys from AsyncStorage (Fallback)
    if (!stages || Object.keys(stages).length === 0) {
      try {
        const raw = await AsyncStorage.getItem(`${STAGE_IMAGES_PREFIX}${characterId}`);
        const parsed = raw ? JSON.parse(raw) : {};
        stages = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
      } catch (err) {
        stages = {};
      }

      // Check per-stage keys [1, 2, 3, 4] if bulk key was partial or missing
      for (const s of [1, 2, 3, 4]) {
        if (!stages[s]) {
          try {
            const singleVal = await AsyncStorage.getItem(`${STAGE_SINGLE_PREFIX}${characterId}_${s}`);
            if (singleVal) {
              stages[s] = singleVal;
            }
          } catch (_) {}
        }
      }
    }
  }

  const hasLocalStages = Object.keys(stages).length > 0;
  let wasInvalidated = false;

  // 2. Verify RAM / IndexedDB / AsyncStorage local cache against expectedBaseImageUrl signature
  if (expectedBaseImageUrl && expectedSig) {
    const meta = await getPetmongMeta(characterId);
    const stage1Url = stages[1];
    const stage1Sig = stage1Url ? computeImageSignature(stage1Url) : '';
    const isManagedStorageStage1 =
      typeof stage1Url === 'string' &&
      new RegExp(`/petmong_stages/${escapeRegExp(characterId)}_stage_1\\.`).test(stage1Url);
    const isVerifiedSavedStage1 = Boolean(
      meta.baseSignature &&
      meta.baseSignature === expectedSig &&
      meta.stage1Signature &&
      stage1Sig &&
      meta.stage1Signature === stage1Sig
    );

    const isMissingMetaSignature = Boolean(!meta.baseSignature && hasLocalStages);
    const isDifferentMeta = Boolean(meta.baseSignature && meta.baseSignature !== expectedSig);
    const isStage1SignatureMismatch = Boolean(
      stage1Url &&
      !isManagedStorageStage1 &&
      !isVerifiedSavedStage1 &&
      stage1Sig &&
      stage1Sig !== expectedSig
    );

    if (isMissingMetaSignature || isDifferentMeta || isStage1SignatureMismatch) {
      await clearLocalPetmongStageCache(characterId);
      await savePetmongMeta(characterId, { baseSignature: expectedSig });
      stages = {};
      loadedFromRam = false;
      wasInvalidated = true;
      // Fall through so Supabase Storage sync can fetch newly generated stages from another device
    }
  }

  // 3. CLOUD STORAGE SYNC: Check Supabase Storage for stages generated on OTHER devices (e.g. PC -> Mobile)
  if (!loadedFromRam || wasInvalidated) {
    try {
      const { data: remoteFiles } = await supabase.storage
        .from('family-photos')
        .list('petmong_stages', { search: characterId });

      if (remoteFiles && remoteFiles.length > 0) {
        if (!stages) stages = {};
        const stageFileRegex = new RegExp(`^${escapeRegExp(characterId)}_stage_([1-4])\\.`);
        for (const f of remoteFiles) {
          const match = f.name.match(stageFileRegex);
          if (match && match[1]) {
            const sNum = parseInt(match[1], 10);
            if (!stages[sNum]) {
              const { data: pubData } = supabase.storage
                .from('family-photos')
                .getPublicUrl(`petmong_stages/${f.name}`);
              if (pubData?.publicUrl) {
                const ver = f.updated_at ? new Date(f.updated_at).getTime() : Date.now();
                stages[sNum] = `${pubData.publicUrl}?v=${ver}`;
              }
            }
          }
        }
      }
    } catch (storageListErr) {
      console.warn('Supabase storage stage sync note:', storageListErr);
    }

    if (!stages) stages = {};

    // If freshly synced from cloud with no prior local cache, persist baseSignature BEFORE populating RAM
    // so immediate back-to-back calls never observe RAM stages without a matching baseSignature.
    if (!hasLocalStages && !wasInvalidated && expectedSig && Object.keys(stages).length > 0) {
      try {
        const currentMeta = await getPetmongMeta(characterId);
        if (!currentMeta.baseSignature) {
          await savePetmongMeta(characterId, { baseSignature: expectedSig });
        }
      } catch (_) {}
    }

    stageMemoryCache.set(characterId, { ...stages });
  }

  // Only populate Stage 1 if missing, and persist baseSignature before populating RAM
  if (expectedBaseImageUrl && !stages[1]) {
    stages[1] = expectedBaseImageUrl;
    if (expectedSig) {
      try {
        await savePetmongMeta(characterId, {
          baseSignature: expectedSig,
          stage1Signature: expectedSig,
        });
      } catch (_) {}
    }
    stageMemoryCache.set(characterId, { ...stages });
    savePetmongStageImage(characterId, 1, expectedBaseImageUrl).catch(() => {});
  }

  return stages || {};
}

// 2. Save a stage image to cache & upload to Supabase Storage for cross-device family sync
export async function savePetmongStageImage(
  characterId: string,
  stageNum: number,
  imageUrl: string,
  expectedEpoch?: number
): Promise<Record<number, string>> {
  if (!characterId || !stageNum || !imageUrl) return {};
  const startEpoch = expectedEpoch !== undefined ? expectedEpoch : getCurrentEpoch(characterId);
  if (getCurrentEpoch(characterId) !== startEpoch) return {};
  try {
    const current = { ...((await getPetmongStageImages(characterId)) || {}) };
    if (getCurrentEpoch(characterId) !== startEpoch) return {};
    current[stageNum] = imageUrl;

    // Preserve raw data:image/... in dedicated RAM cache so Stage 1->2->3->4 chaining never needs to re-download over HTTP
    if (imageUrl.startsWith('data:image/')) {
      const b64Map = stageBase64MemoryCache.get(characterId) || {};
      b64Map[stageNum] = imageUrl;
      stageBase64MemoryCache.set(characterId, b64Map);
    }

    // 1. Always keep in high-speed RAM memory cache (unlimited size, 0ms latency)
    stageMemoryCache.set(characterId, current);
    cacheHooks.onStageSaved?.(characterId, stageNum, imageUrl);

    // Track verified Stage 1 signature only when baseSignature already exists
    // (preserves transparentized Stage 1 PNGs during offline/pending Storage upload without weakening legacy invalidation)
    if (stageNum === 1) {
      try {
        const existingMeta = await getPetmongMeta(characterId);
        if (getCurrentEpoch(characterId) !== startEpoch) return {};
        if (existingMeta.baseSignature) {
          await savePetmongMeta(characterId, {
            stage1Signature: computeImageSignature(imageUrl),
          });
        }
      } catch (_) {}
    }

    // 2. Persist to Web IndexedDB (Unlimited quota, completely immune to localStorage limits)
    try {
      if (getCurrentEpoch(characterId) !== startEpoch) return {};
      await setIdbItem(`${STAGE_IMAGES_PREFIX}${characterId}`, current);
    } catch (_) {}

    // 3. Persist per-stage key in AsyncStorage (Small single payload, prevents quota overflow)
    try {
      if (getCurrentEpoch(characterId) !== startEpoch) return {};
      await AsyncStorage.setItem(`${STAGE_SINGLE_PREFIX}${characterId}_${stageNum}`, imageUrl);
    } catch (_) {}

    // 4. Safely attempt to persist bulk JSON to AsyncStorage if within reasonable size
    try {
      if (getCurrentEpoch(characterId) !== startEpoch) return {};
      const serialized = JSON.stringify(current);
      if (serialized.length < 2.0 * 1024 * 1024) {
        await AsyncStorage.setItem(`${STAGE_IMAGES_PREFIX}${characterId}`, serialized);
      }
    } catch (_) {}

    if (getCurrentEpoch(characterId) !== startEpoch) return {};

    // 5. CLOUD SYNC: Asynchronously upload to Supabase Storage so ALL family devices (PC & Mobile) share it!
    uploadStageImageToStorage(characterId, stageNum, imageUrl)
      .then((publicUrl) => {
        if (getCurrentEpoch(characterId) !== startEpoch) return;
        if (publicUrl && publicUrl !== imageUrl) {
          const latest = stageMemoryCache.get(characterId);
          // Only update if this stage hasn't been reset or replaced in the meantime
          if (latest && latest[stageNum] === imageUrl) {
            const updated = { ...latest, [stageNum]: publicUrl };
            stageMemoryCache.set(characterId, updated);
            setIdbItem(`${STAGE_IMAGES_PREFIX}${characterId}`, updated).catch(() => {});
            AsyncStorage.setItem(`${STAGE_SINGLE_PREFIX}${characterId}_${stageNum}`, publicUrl).catch(() => {});
          }
        }
      })
      .catch(() => {});

    return current;
  } catch (err) {
    console.warn('savePetmongStageImage warning:', (err as any)?.message || err);
    return {};
  }
}

// Reset/clear cached stage images for a character (e.g., upon appearance change/reincarnation)
export async function resetPetmongStageImages(characterId?: string | null): Promise<boolean> {
  if (!characterId) return false;
  // Bump epoch immediately to cancel any in-flight background stage generation or Storage upload from the old pet
  if (cacheHooks.onStageReset) {
    cacheHooks.onStageReset(characterId);
  } else {
    fallbackEpochs.set(characterId, (fallbackEpochs.get(characterId) || 0) + 1);
  }
  await clearLocalPetmongStageCache(characterId);
  // Also clean up remote stage files on reincarnation
  await clearRemotePetmongStageFiles(characterId);
  return true;
}
