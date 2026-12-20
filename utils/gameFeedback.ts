/**
 * FamLink 미니게임 공통 손맛(Game Feel) 엔진 — 정밀 햅틱 + 경량 효과음 + 음소거 영구 저장
 */
import { Platform, Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';

export type GameFeedbackEvent =
  | 'drop'
  | 'merge'
  | 'bigMerge'
  | 'combo'
  | 'danger'
  | 'record';

const SFX_MUTE_STORAGE_KEY = '@famlink_minigame_sfx_muted';

let cachedMuted = false;
let initializedMute = false;

export async function loadGameSoundMuted(): Promise<boolean> {
  if (initializedMute) return cachedMuted;
  try {
    const val = await AsyncStorage.getItem(SFX_MUTE_STORAGE_KEY);
    cachedMuted = val === '1';
  } catch (_) {}
  initializedMute = true;
  return cachedMuted;
}

export function getGameSoundMutedSync(): boolean {
  return cachedMuted;
}

export async function setGameSoundMuted(muted: boolean): Promise<void> {
  cachedMuted = muted;
  initializedMute = true;
  try {
    await AsyncStorage.setItem(SFX_MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch (_) {}
}

/**
 * 기기별 정밀 햅틱 피드백 (iOS Taptic Engine / Android Haptics / 미지원 기기 안전 폴백)
 */
export function triggerGameHaptic(event: GameFeedbackEvent): void {
  if (Platform.OS === 'web') return;
  try {
    switch (event) {
      case 'drop':
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        break;
      case 'merge':
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        break;
      case 'bigMerge':
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
        break;
      case 'combo':
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        break;
      case 'record':
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        break;
      case 'danger':
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {
          try {
            Vibration.vibrate(40);
          } catch (_) {}
        });
        break;
    }
  } catch (_) {
    if (event === 'danger' || event === 'bigMerge') {
      try {
        Vibration.vibrate(event === 'danger' ? 45 : 20);
      } catch (_) {}
    }
  }
}

/**
 * 웹/지원 환경 경량 신디사이저 효과음 (단계별 상승 음정 지원)
 */
function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak: number = 0.08,
  delayMs: number = 0
): void {
  if (cachedMuted || Platform.OS !== 'web' || typeof window === 'undefined') return;
  const run = () => {
    try {
      const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!(window as any).__famlinkGameAudioCtx) {
        (window as any).__famlinkGameAudioCtx = new AudioCtx();
      }
      const ctx = (window as any).__famlinkGameAudioCtx;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(gainPeak, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + durationSec);
    } catch (_) {}
  };
  if (delayMs > 0) {
    setTimeout(run, delayMs);
  } else {
    run();
  }
}

const MERGE_SCALE_HZ = [330, 392, 440, 493.88, 523.25, 587.33, 659.25, 783.99, 880, 1046.5];

export function playGameSfx(event: GameFeedbackEvent, tierOrCombo: number = 1): void {
  if (cachedMuted) return;
  switch (event) {
    case 'drop':
      playTone(260, 0.055, 'sine', 0.05);
      break;
    case 'merge': {
      const idx = Math.max(0, Math.min(MERGE_SCALE_HZ.length - 1, tierOrCombo - 1));
      const base = MERGE_SCALE_HZ[idx];
      playTone(base, 0.09, 'triangle', 0.08);
      playTone(base * 1.25, 0.11, 'sine', 0.06, 45);
      break;
    }
    case 'bigMerge': {
      const idx = Math.max(0, Math.min(MERGE_SCALE_HZ.length - 1, tierOrCombo - 1));
      const base = MERGE_SCALE_HZ[idx];
      playTone(base, 0.11, 'triangle', 0.09);
      playTone(base * 1.25, 0.12, 'triangle', 0.08, 55);
      playTone(base * 1.5, 0.18, 'sine', 0.08, 110);
      break;
    }
    case 'combo':
      playTone(587.33, 0.08, 'triangle', 0.08);
      playTone(783.99, 0.12, 'triangle', 0.09, 55);
      break;
    case 'record':
      playTone(523.25, 0.1, 'triangle', 0.09);
      playTone(659.25, 0.1, 'triangle', 0.09, 80);
      playTone(783.99, 0.12, 'triangle', 0.1, 160);
      playTone(1046.5, 0.24, 'sine', 0.1, 240);
      break;
    case 'danger':
      playTone(190, 0.14, 'sawtooth', 0.06);
      playTone(140, 0.18, 'sawtooth', 0.06, 80);
      break;
  }
}

/**
 * 햅틱 + 효과음 통합 트리거
 */
export function triggerGameFeedback(event: GameFeedbackEvent, tierOrCombo: number = 1): void {
  triggerGameHaptic(event);
  playGameSfx(event, tierOrCombo);
}
