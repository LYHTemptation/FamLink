import { getStageEvolutionPrompt, detectArchetype } from './petmongEvolution';
import { makeBackgroundTransparentOnDevice } from './imageTransparencyService';
import {
  isGeminiConfigured,
  analyzeImageWithGeminiVision,
  generateImageWithGeminiModels,
} from '../services/geminiService';
import type { GeminiContentPart } from './aiSystemPrompts';
import { detectSpecies, createPetmongSvg } from './petmongSvgGenerator';
import {
  type PetmongStageMeta,
  computeImageSignature,
  getPetmongMeta,
  savePetmongMeta,
  clearLocalPetmongStageCache,
  clearRemotePetmongStageFiles,
  getPetmongStageImages,
  savePetmongStageImage,
  resetPetmongStageImages,
  getCachedStageBase64Map,
  registerPetmongStageCacheHooks,
} from './petmongStageCache';

// Re-export cache & SVG APIs for full backward compatibility with existing consumers
export type { PetmongStageMeta };
export {
  computeImageSignature,
  getPetmongMeta,
  savePetmongMeta,
  clearLocalPetmongStageCache,
  getPetmongStageImages,
  savePetmongStageImage,
  resetPetmongStageImages,
  detectSpecies,
  createPetmongSvg,
};

// Background Queue Manager & Real-Time Stage Subscriber Bus for Stages 2, 3, 4
const runningJobs = new Set<string>();
const jobEpochs = new Map<string, number>();

type StageUpdateListener = (event: {
  stage?: number;
  url?: string;
  isRunning?: boolean;
}) => void;
const stageListeners = new Map<string, Set<StageUpdateListener>>();

function notifyStageUpdateListeners(
  characterId: string,
  stage?: number,
  url?: string,
  isRunning?: boolean
) {
  const listeners = stageListeners.get(characterId);
  if (!listeners || listeners.size === 0) return;
  listeners.forEach((fn) => {
    try {
      fn({ stage, url, isRunning });
    } catch (_) {}
  });
}

// Wire cache adapter hooks to the orchestration epoch & subscriber bus (no circular imports)
registerPetmongStageCacheHooks({
  getEpoch: (characterId: string) => jobEpochs.get(characterId) || 0,
  onStageSaved: (characterId: string, stageNum: number, imageUrl: string) => {
    notifyStageUpdateListeners(characterId, stageNum, imageUrl);
  },
  onStageReset: (characterId: string) => {
    jobEpochs.set(characterId, (jobEpochs.get(characterId) || 0) + 1);
    const wasRunning = runningJobs.delete(characterId);
    if (wasRunning) {
      notifyStageUpdateListeners(characterId, undefined, undefined, false);
    }
  },
});

export function isStageGenerationRunning(characterId?: string | null): boolean {
  if (!characterId) return false;
  return runningJobs.has(characterId);
}

export function subscribePetmongStageUpdates(
  characterId: string,
  listener: StageUpdateListener
): () => void {
  if (!characterId) return () => {};
  let set = stageListeners.get(characterId);
  if (!set) {
    set = new Set<StageUpdateListener>();
    stageListeners.set(characterId, set);
  }
  set.add(listener);
  return () => {
    const currentSet = stageListeners.get(characterId);
    if (currentSet) {
      currentSet.delete(listener);
      if (currentSet.size === 0) stageListeners.delete(characterId);
    }
  };
}

// Helper: Extract or fetch base64 data ({ mimeType, data }) from data URI or remote HTTP(S) URL
export async function getImageBase64Data(
  imgSource?: string | null
): Promise<{ mimeType: string; data: string } | null> {
  if (!imgSource || typeof imgSource !== 'string') return null;
  // If data URI
  if (imgSource.startsWith('data:image')) {
    const mimeMatch = imgSource.match(/^data:(image\/[a-zA-Z0-9.+_-]+);base64,/);
    const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
    const data = imgSource.replace(/^data:image\/[a-zA-Z0-9.+_-]+;base64,/, '');
    return { mimeType, data };
  }
  // If remote URL (http/https)
  if (imgSource.startsWith('http://') || imgSource.startsWith('https://')) {
    try {
      const resp = await fetch(imgSource);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      const mimeType = blob.type || 'image/png';
      if (typeof FileReader !== 'undefined') {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            const res = reader.result;
            if (typeof res === 'string') {
              const data = res.replace(/^data:image\/[a-zA-Z0-9.+_-]+;base64,/, '');
              resolve({ mimeType, data });
            } else {
              resolve(null);
            }
          };
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        });
      } else if (typeof (globalThis as any).Buffer !== 'undefined') {
        const buffer = await resp.arrayBuffer();
        const data = (globalThis as any).Buffer.from(buffer).toString('base64');
        return { mimeType, data };
      }
    } catch (e) {
      console.warn('Failed to fetch image as base64:', e);
      return null;
    }
  }
  return null;
}

// Generate a specific stage image for a petmong using AI (Strict Lineage Chaining)
export async function generateStageAiImage(
  character: any,
  targetStage: number,
  options?: { allowSvgFallback?: boolean; explicitRefImage?: string; expectedEpoch?: number }
): Promise<string> {
  if (!character) throw new Error('No character to evolve');

  const startEpoch =
    options?.expectedEpoch !== undefined
      ? options.expectedEpoch
      : character.id
        ? jobEpochs.get(character.id) || 0
        : 0;
  const isStale = () => Boolean(character.id && (jobEpochs.get(character.id) || 0) !== startEpoch);

  // Chaining: Stage 2 builds on Stage 1; Stage 3 builds on Stage 2; Stage 4 builds on Stage 3
  // Prefer in-memory Base64 first (0ms latency, immune to CDN/Storage caching delays)
  const memMap = character.id ? getCachedStageBase64Map(character.id) : undefined;
  const cachedStages = await getPetmongStageImages(character.id);
  let refImage: string | null = options?.explicitRefImage || null;
  if (!refImage) {
    if (targetStage === 4) {
      refImage =
        memMap?.[3] ||
        cachedStages[3] ||
        memMap?.[2] ||
        cachedStages[2] ||
        memMap?.[1] ||
        cachedStages[1] ||
        character.image_url;
    } else if (targetStage === 3) {
      refImage =
        memMap?.[2] ||
        cachedStages[2] ||
        memMap?.[1] ||
        cachedStages[1] ||
        character.image_url;
    } else {
      refImage = memMap?.[1] || cachedStages[1] || character.image_url;
    }
  }

  const hasGeminiKey = isGeminiConfigured();
  let evolvedImageUrl: string | null = null;
  let detectedColor = '#FFAAA6';
  const detectedSpecies = detectSpecies(character.emoji, character.name);
  let characterTraits = `${character.name} (${detectedSpecies})`;

  // Resolve persisted style_preset across memory, DB vitals JSONB, and local metadata
  const meta = character.id ? await getPetmongMeta(character.id) : {};
  const resolvedStylePreset =
    character.style_preset ||
    character.stylePreset ||
    character.vitals?.style_preset ||
    meta.stylePreset ||
    'cozy_creature';

  // Extract visual DNA from previous stage reference image (SVG or Raster)
  let refBase64Data: { mimeType: string; data: string } | null = null;
  if (refImage) {
    const isSvg = refImage.includes('image/svg') || refImage.includes('<svg');
    if (isSvg) {
      try {
        const cleanB64 = refImage.replace(/^data:image\/[a-zA-Z0-9.+_-]+;base64,/, '');
        let rawSvg = '';
        if (typeof atob !== 'undefined') {
          rawSvg = atob(cleanB64);
        } else if (typeof (globalThis as any).Buffer !== 'undefined') {
          rawSvg = (globalThis as any).Buffer.from(cleanB64, 'base64').toString('utf8');
        }

        if (rawSvg) {
          const fillMatches = [...rawSvg.matchAll(/fill="(#[0-9a-fA-F]{6})"/g)].map((m) => m[1]);
          const candidateColor = fillMatches.find(
            (c) => c !== '#2D3142' && c !== '#FFFFFF' && c !== '#FF4D6D' && c !== '#000000'
          );
          if (candidateColor) {
            detectedColor = candidateColor;
          } else {
            const allHex = rawSvg.match(/#[0-9a-fA-F]{6}/g);
            if (allHex && allHex.length > 0) detectedColor = allHex[0];
          }
        }
      } catch (_) {}
    } else {
      try {
        refBase64Data = await getImageBase64Data(refImage);
      } catch (err) {
        console.warn('Failed to extract reference image base64:', err);
      }
    }
  }

  // Vision Analysis via unified geminiService
  if (hasGeminiKey && refBase64Data?.data) {
    const txt = await analyzeImageWithGeminiVision(
      refBase64Data.data,
      refBase64Data.mimeType,
      'Analyze this character in detail. Describe its visual identity: whether person, baby, or animal mascot, art medium (webtoon, 2D vector, watercolor, or cartoon), primary body/outfit colors (hex code), facial features (eyes, expression, smile), hair or ears, and signature accessories in 2-3 sentences. Focus strictly on visual identity so its proportions can be physically evolved consistently.'
    );
    if (txt) {
      characterTraits = txt;
      const colMatch = txt.match(/#[0-9a-fA-F]{6}/);
      if (colMatch) detectedColor = colMatch[0];
    }
  }

  // Multimodal Image-to-Image via unified geminiService (with 1 automatic retry on transient timeout/429)
  if (!evolvedImageUrl && hasGeminiKey) {
    const resolvedArchetype = detectArchetype(character.emoji, character.name, characterTraits);
    const stagePrompt = getStageEvolutionPrompt(
      targetStage,
      `Character Visual Identity: ${characterTraits}`,
      character.personality || '다정한',
      resolvedStylePreset,
      resolvedArchetype
    );

    const parts: GeminiContentPart[] = [];
    if (refBase64Data?.data) {
      parts.push({
        inlineData: {
          mimeType: refBase64Data.mimeType === 'image/svg+xml' ? 'image/png' : refBase64Data.mimeType,
          data: refBase64Data.data,
        },
      });
    }
    parts.push({ text: stagePrompt });

    evolvedImageUrl = await generateImageWithGeminiModels(parts);
    if (!evolvedImageUrl) {
      console.warn(
        `[petmongEvolutionService] Stage ${targetStage} AI image call returned null; retrying once after 2.5s...`
      );
      await new Promise((r) => setTimeout(r, 2500));
      evolvedImageUrl = await generateImageWithGeminiModels(parts);
    }
  }

  // True Physical & Lineage Growth Vector SVG Fallback
  // Only use SVG fallback when explicitly allowed (e.g. manual instant fallback or no Gemini key configured).
  // In background pre-generation, we do NOT want a temporary network hiccup to permanently overwrite a stage with a generic SVG!
  const shouldAllowSvgFallback = options?.allowSvgFallback !== false || !hasGeminiKey;
  if (!evolvedImageUrl && shouldAllowSvgFallback) {
    evolvedImageUrl = createPetmongSvg(
      targetStage,
      detectedColor,
      character.personality || '다정한',
      detectedSpecies
    );
  }

  if (evolvedImageUrl) {
    if (isStale()) {
      return evolvedImageUrl;
    }
    try {
      const transparent = await makeBackgroundTransparentOnDevice(evolvedImageUrl);
      if (transparent) evolvedImageUrl = transparent;
    } catch (e) {
      console.warn('[petmongEvolutionService] Transparency error:', e);
    }
    if (isStale()) {
      return evolvedImageUrl;
    }
    await savePetmongStageImage(character.id, targetStage, evolvedImageUrl, startEpoch);
    return evolvedImageUrl;
  }

  throw new Error(`Stage ${targetStage} AI image generation temporarily unavailable`);
}

export async function startBackgroundStagePreGeneration(
  character: any,
  onStageUpdated?: (stage: number, url: string) => void,
  forceRegenerate: boolean = false
): Promise<void> {
  if (!character?.id || !character?.image_url) return;

  // If a job is already running and this is NOT a forced regeneration:
  // Attach onStageUpdated to the active subscriber bus so the caller (e.g. Growth Book Modal) still gets real-time updates!
  if (runningJobs.has(character.id) && !forceRegenerate) {
    if (onStageUpdated) {
      await new Promise<void>((resolve) => {
        const unsub = subscribePetmongStageUpdates(character.id, (evt) => {
          if (evt.stage && evt.url) {
            onStageUpdated(evt.stage, evt.url);
          }
          if (evt.isRunning === false) {
            unsub();
            resolve();
          }
        });
      });
    }
    return;
  }

  // Bump epoch so any older in-flight background job for this character stops immediately
  const myEpoch = (jobEpochs.get(character.id) || 0) + 1;
  jobEpochs.set(character.id, myEpoch);
  runningJobs.add(character.id);
  notifyStageUpdateListeners(character.id, undefined, undefined, true);

  const isStaleEpoch = () => jobEpochs.get(character.id) !== myEpoch;

  try {
    let existing = await getPetmongStageImages(character.id);
    const meta = await getPetmongMeta(character.id);
    const currentSig = computeImageSignature(character.image_url);
    const resolvedStyle =
      character.style_preset ||
      character.stylePreset ||
      character.vitals?.style_preset ||
      meta.stylePreset ||
      'cozy_creature';

    // Compare deterministic baseSignature rather than comparing a Storage URL against a Base64 string
    const isBaseImageChanged = Boolean(
      meta.baseSignature && currentSig && meta.baseSignature !== currentSig
    );

    if (forceRegenerate || isBaseImageChanged) {
      console.log(
        `[Background Stage Generator] Base image changed or forceRegenerate requested for ${character.name}. Resetting stages 2~4...`
      );
      await clearLocalPetmongStageCache(character.id);
      await clearRemotePetmongStageFiles(character.id);
      existing = {};
    }

    if (isStaleEpoch()) return;

    // Persist metadata (baseSignature + stylePreset) so refreshes never trigger false resets
    await savePetmongMeta(character.id, {
      baseSignature: currentSig || meta.baseSignature,
      stylePreset: resolvedStyle,
    });

    // Save Stage 1 as the original image if not yet saved
    let lastStageBase64: string | null = character.image_url;
    if (!existing[1] && character.image_url) {
      let stage1Img: string = character.image_url;
      try {
        const transparent1 = await makeBackgroundTransparentOnDevice(stage1Img);
        if (transparent1) stage1Img = transparent1;
      } catch (_) {}
      if (isStaleEpoch()) return;
      await savePetmongStageImage(character.id, 1, stage1Img, myEpoch);
      existing[1] = stage1Img;
      lastStageBase64 = stage1Img;
      if (onStageUpdated) onStageUpdated(1, stage1Img);
    }

    // Stages to generate sequentially: 2, 3, 4
    const stagesToGenerate = [2, 3, 4].filter((s) => !existing[s]);
    if (stagesToGenerate.length === 0) {
      console.log(
        `[Background Stage Generator] All stages (1~4) already cached for ${character.name}. Skipping generation.`
      );
      return;
    }

    for (const stage of stagesToGenerate) {
      if (isStaleEpoch()) {
        console.log(`[Background Stage Generator] Preempted by newer job for ${character.name}.`);
        return;
      }
      try {
        console.log(`[Background Stage Generator] Starting Stage ${stage} generation for ${character.name}...`);
        const memStages = getCachedStageBase64Map(character.id);
        const explicitRef = memStages?.[stage - 1] || lastStageBase64 || undefined;
        const evolvedUrl = await generateStageAiImage(
          { ...character, style_preset: resolvedStyle },
          stage,
          { allowSvgFallback: false, explicitRefImage: explicitRef, expectedEpoch: myEpoch }
        );
        if (isStaleEpoch()) return;
        if (evolvedUrl) {
          lastStageBase64 = evolvedUrl;
          if (onStageUpdated) {
            onStageUpdated(stage, evolvedUrl);
          }
        }
        // Graceful 2.5s pause between sequential AI calls to avoid rate-limit bursts
        await new Promise((r) => setTimeout(r, 2500));
      } catch (stageErr) {
        console.warn(
          `[Background Stage Generator] Stage ${stage} generation paused (will retry next session):`,
          stageErr
        );
        break; // Pause cleanly without locking in a fallback SVG
      }
    }
  } finally {
    if (!isStaleEpoch()) {
      runningJobs.delete(character.id);
      notifyStageUpdateListeners(character.id, undefined, undefined, false);
    }
  }
}
