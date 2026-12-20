/**
 * FamLink 과일 슬라이스 60fps Canvas2D 물리 엔진 + 실시간 Web Audio 신디사이저 HTML 런타임
 * iOS/Android(WebView)와 Web(iframe) 모두에서 단일 소스코드로 60/120fps 실행됩니다.
 */
import { NORMAL_FRUITS, SPECIAL_FRUITS, BOMB_SPEC, FRUIT_SPECS_MAP } from './fruitSliceConfig';

/**
 * 순수 JS 엔진 본문 생성 (단위 테스트에서도 Node VM으로 직접 실행·검증 가능)
 */
export function buildFruitSliceScript(initialMuted: boolean = false): string {
  const normalFruitsJson = JSON.stringify(NORMAL_FRUITS);
  const specialFruitsJson = JSON.stringify(SPECIAL_FRUITS);
  const bombSpecJson = JSON.stringify(BOMB_SPEC);
  const specsMapJson = JSON.stringify(FRUIT_SPECS_MAP);

  return `
(function() {
  'use strict';

  var NORMAL_FRUITS = ${normalFruitsJson};
  var SPECIAL_FRUITS = ${specialFruitsJson};
  var BOMB_SPEC = ${bombSpecJson};
  var SPECS_MAP = ${specsMapJson};

  var WORLD_W = 360;
  var WORLD_H = 560;
  var GRAVITY = 960;
  var MAX_LIVES = 3;
  var FEVER_DURATION = 5.0;
  var FREEZE_DURATION = 4.0;
  var FREEZE_TIME_SCALE = 0.45;
  var COMBO_SLOW_DURATION = 0.36;
  var COMBO_SLOW_SCALE = 0.38;
  var SWIPE_COMBO_WINDOW = 0.28;
  var BLADE_POINT_LIFE = 0.16;

  var canvas = document.getElementById('gameCanvas');
  var ctx = canvas.getContext('2d');

  function postToHost(msg) {
    try {
      var str = JSON.stringify(msg);
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
        window.ReactNativeWebView.postMessage(str);
      } else if (window.parent && window.parent !== window && typeof window.parent.postMessage === 'function') {
        window.parent.postMessage(str, '*');
      }
    } catch (_) {}
  }

  // -----------------------------------------------------------------
  // Real-time Procedural Web Audio Synthesizer (iOS/Android/Web)
  // -----------------------------------------------------------------
  var audioCtx = null;
  var audioUnlocked = false;
  var isMuted = ${initialMuted ? 'true' : 'false'};
  var lastWhooshTime = 0;
  var COMBO_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

  function unlockAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) {
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') {
        var resumeP = audioCtx.resume();
        if (resumeP && typeof resumeP.catch === 'function') resumeP.catch(function() {});
      }
      if (!audioUnlocked || audioCtx.state !== 'running') {
        // Silent 1-sample unlock for iOS WKWebView / Safari (allocated only once)
        var buf = audioCtx.createBuffer(1, 1, 22050);
        var src = audioCtx.createBufferSource();
        src.buffer = buf;
        src.connect(audioCtx.destination);
        if (src.start) src.start(0);
        audioUnlocked = true;
      }
    } catch (_) {}
  }

  function playTone(freqStart, freqEnd, duration, type, gainPeak, delaySec) {
    if (isMuted || !audioCtx) return;
    try {
      if (audioCtx.state === 'suspended') {
        var resumeP = audioCtx.resume();
        if (resumeP && typeof resumeP.catch === 'function') resumeP.catch(function() {});
      }
      var t0 = audioCtx.currentTime + (delaySec || 0);
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freqStart, t0);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + duration);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(gainPeak || 0.12, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    } catch (_) {}
  }

  function playFilteredNoise(duration, filterType, freqStart, freqEnd, qVal, gainPeak) {
    if (isMuted || !audioCtx) return;
    try {
      if (audioCtx.state === 'suspended') {
        var resumeP = audioCtx.resume();
        if (resumeP && typeof resumeP.catch === 'function') resumeP.catch(function() {});
      }
      var t0 = audioCtx.currentTime;
      var len = Math.max(16, Math.floor(audioCtx.sampleRate * duration));
      var buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
      }
      var src = audioCtx.createBufferSource();
      src.buffer = buf;
      var filter = audioCtx.createBiquadFilter();
      filter.type = filterType || 'bandpass';
      if (filter.frequency && typeof filter.frequency.setValueAtTime === 'function') {
        filter.frequency.setValueAtTime(freqStart || 1200, t0);
        if (freqEnd && freqEnd !== freqStart && typeof filter.frequency.exponentialRampToValueAtTime === 'function') {
          filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
        }
      } else if (filter.frequency) {
        filter.frequency.value = freqStart || 1200;
      }
      if (filter.Q) filter.Q.value = qVal || 1.5;
      var gain = audioCtx.createGain();
      if (gain.gain && typeof gain.gain.setValueAtTime === 'function') {
        gain.gain.setValueAtTime(gainPeak || 0.09, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      } else if (gain.gain) {
        gain.gain.value = gainPeak || 0.09;
      }
      src.connect(filter);
      filter.connect(gain);
      gain.connect(audioCtx.destination);
      src.start(t0);
    } catch (_) {}
  }

  function sfxWhoosh(speed) {
    if (isMuted) return;
    var now = performance.now();
    if (now - lastWhooshTime < 120) return;
    lastWhooshTime = now;
    var norm = Math.min(1, Math.max(0.2, speed / 1500));
    playFilteredNoise(0.085, 'bandpass', 700 + norm * 900, 2200 + norm * 1200, 2.2, 0.04 + norm * 0.05);
  }

  function sfxSlice(comboCount) {
    if (isMuted) return;
    var pitchBoost = Math.min(1.6, 1 + (Math.max(1, comboCount) - 1) * 0.12);
    // Wet juice squish + crisp slice pop
    playFilteredNoise(0.06, 'bandpass', 1400 * pitchBoost, 650, 1.6, 0.10);
    playTone(420 * pitchBoost, 780 * pitchBoost, 0.08, 'triangle', 0.12, 0);
    playTone(260 * pitchBoost, 160, 0.07, 'sine', 0.07, 0.015);
  }

  function sfxCombo(count) {
    if (isMuted) return;
    var baseIdx = Math.min(COMBO_SCALE.length - 3, Math.max(0, count - 3));
    playTone(COMBO_SCALE[baseIdx], COMBO_SCALE[baseIdx] * 1.02, 0.14, 'triangle', 0.13, 0);
    playTone(COMBO_SCALE[baseIdx + 1], COMBO_SCALE[baseIdx + 1] * 1.02, 0.16, 'triangle', 0.12, 0.055);
    playTone(COMBO_SCALE[baseIdx + 2], COMBO_SCALE[baseIdx + 2] * 1.04, 0.24, 'sine', 0.13, 0.11);
  }

  function sfxGolden() {
    if (isMuted) return;
    playTone(587.33, 880, 0.14, 'triangle', 0.13, 0);
    playTone(783.99, 1174.66, 0.16, 'sine', 0.12, 0.06);
    playTone(1046.5, 1567.98, 0.24, 'sine', 0.13, 0.12);
    playTone(1318.51, 1760, 0.30, 'triangle', 0.10, 0.18);
  }

  function sfxIce() {
    if (isMuted) return;
    playFilteredNoise(0.16, 'highpass', 3200, 1800, 2.0, 0.07);
    playTone(1567.98, 1046.5, 0.20, 'sine', 0.11, 0);
    playTone(1318.51, 880, 0.26, 'triangle', 0.10, 0.07);
  }

  function sfxExplosion() {
    if (isMuted) return;
    playFilteredNoise(0.32, 'lowpass', 620, 110, 1.0, 0.22);
    playTone(140, 34, 0.32, 'sawtooth', 0.18, 0);
    playTone(92, 28, 0.38, 'triangle', 0.16, 0.03);
  }

  function sfxMiss() {
    if (isMuted) return;
    playTone(230, 165, 0.13, 'triangle', 0.10, 0);
    playTone(165, 115, 0.18, 'sine', 0.09, 0.09);
  }

  function sfxGameOver() {
    if (isMuted) return;
    playTone(392, 330, 0.16, 'triangle', 0.11, 0);
    playTone(330, 261.6, 0.22, 'triangle', 0.11, 0.15);
    playTone(261.6, 196, 0.34, 'sine', 0.11, 0.31);
  }

  // -----------------------------------------------------------------
  // Game State
  // -----------------------------------------------------------------
  var state = 'idle'; // 'idle' | 'playing' | 'paused' | 'gameover'
  var fruits = [];
  var halves = [];
  var splatters = [];
  var particles = [];
  var rings = [];
  var slashFlashes = [];
  var floatTexts = [];
  var missMarkers = [];
  var bladePoints = [];
  var snowflakes = [];

  var nextEntityId = 1;
  var score = 0;
  var slicedCount = 0;
  var lives = MAX_LIVES;
  var maxCombo = 0;
  var currentCombo = 0;
  var comboDisplayTimer = 0;
  var survivedSec = 0;
  var waveCount = 0;
  var waveTimer = 0;
  var feverTimer = 0;
  var feverSpawnAccum = 0;
  var freezeTimer = 0;
  var comboSlowTimer = 0;
  var specialCooldown = 0;
  var goldenCount = 0;
  var iceCount = 0;
  var missedCount = 0;
  var bombHits = 0;

  // Swipe & Combo tracking
  var isPointerDown = false;
  var activePointerId = null;
  var lastPointerPos = null;
  var lastPointerTime = 0;
  var bladeStrokeId = 0;
  var swipeComboCount = 0;
  var swipeComboTimer = 0;
  var swipeComboAwarded = 0;

  // Camera & Feedback
  var shakeMag = 0;
  var hitstopTimer = 0;
  var flashAlpha = 0;
  var flashColor = '#FFFFFF';
  var bannerText = '';
  var bannerSub = '';
  var bannerColor = '#FF6B47';
  var bannerTimer = 0;
  var hudSyncAccum = 0;

  // Snowflakes for Freeze mode
  for (var s = 0; s < 22; s++) {
    snowflakes.push({
      x: Math.random() * WORLD_W,
      y: Math.random() * WORLD_H,
      r: 2 + Math.random() * 3.5,
      vy: 28 + Math.random() * 44,
      drift: Math.random() * Math.PI * 2
    });
  }

  // Viewport transform cache
  var viewScale = 1;
  var viewOffsetX = 0;
  var viewOffsetY = 0;
  var dpr = 1;

  function resizeCanvas() {
    var w = window.innerWidth || WORLD_W;
    var h = window.innerHeight || WORLD_H;
    if (w < 40) w = WORLD_W;
    if (h < 40) h = WORLD_H;
    dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.floor(w * dpr));
    canvas.height = Math.max(1, Math.floor(h * dpr));
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';

    var padX = 6;
    var padY = 6;
    viewScale = Math.max(0.1, Math.min((w - padX * 2) / WORLD_W, (h - padY * 2) / WORLD_H));
    viewOffsetX = (w - WORLD_W * viewScale) * 0.5;
    viewOffsetY = (h - WORLD_H * viewScale) * 0.5;
  }

  function screenToWorld(clientX, clientY) {
    var rectLeft = 0;
    var rectTop = 0;
    if (canvas && typeof canvas.getBoundingClientRect === 'function') {
      try {
        var rect = canvas.getBoundingClientRect();
        rectLeft = rect.left || 0;
        rectTop = rect.top || 0;
      } catch (_) {}
    }
    return {
      x: ((clientX - rectLeft) - viewOffsetX) / viewScale,
      y: ((clientY - rectTop) - viewOffsetY) / viewScale
    };
  }

  // -----------------------------------------------------------------
  // Wave Acceleration Curve (Score-Driven)
  // -----------------------------------------------------------------
  function getWaveParams(sc) {
    var safeScore = Math.max(0, sc || 0);
    var waveLevel = 1 + Math.floor(safeScore / 180);
    var interval = Math.max(0.82, 1.85 - (waveLevel - 1) * 0.13);
    var minBatch = Math.min(3, 1 + Math.floor((waveLevel - 1) / 3));
    var maxBatch = Math.min(6, 2 + Math.floor(waveLevel / 2));
    var bombChance = Math.min(0.24, 0.08 + (waveLevel - 1) * 0.025);
    return {
      waveLevel: waveLevel,
      interval: interval,
      minBatch: minBatch,
      maxBatch: maxBatch,
      bombChance: bombChance
    };
  }

  function getTimeScale() {
    var scale = 1.0;
    if (freezeTimer > 0) scale = Math.min(scale, FREEZE_TIME_SCALE);
    if (comboSlowTimer > 0) scale = Math.min(scale, COMBO_SLOW_SCALE);
    return scale;
  }

  function getStats() {
    var wp = getWaveParams(score);
    return {
      score: Math.round(score),
      slicedCount: slicedCount,
      lives: lives,
      maxLives: MAX_LIVES,
      maxCombo: maxCombo,
      currentCombo: comboDisplayTimer > 0 ? currentCombo : 0,
      survivedSec: Math.floor(survivedSec),
      waveLevel: wp.waveLevel,
      feverRemaining: Number(Math.max(0, feverTimer).toFixed(1)),
      freezeRemaining: Number(Math.max(0, freezeTimer).toFixed(1)),
      goldenCount: goldenCount,
      iceCount: iceCount,
      missedCount: missedCount,
      bombHits: bombHits
    };
  }

  function emitHud() {
    postToHost({ type: 'hud', payload: getStats() });
  }

  // -----------------------------------------------------------------
  // Spawning & VFX Helpers
  // -----------------------------------------------------------------
  function createFruitEntity(type, x, y, vx, vy, opts) {
    var spec = SPECS_MAP[type] || NORMAL_FRUITS[0];
    var options = opts || {};
    return {
      id: nextEntityId++,
      type: spec.type,
      spec: spec,
      r: spec.radius,
      x: x,
      y: y,
      vx: vx,
      vy: vy,
      angle: Math.random() * Math.PI * 2,
      omega: (Math.random() - 0.5) * 4.2,
      isBomb: !!spec.isBomb,
      special: spec.special || null,
      noMissPenalty: !!options.noMissPenalty,
      enteredPlay: y < WORLD_H - spec.radius * 0.25,
      pulsePhase: Math.random() * Math.PI * 2
    };
  }

  function launchArcFruit(type, opts) {
    var spec = SPECS_MAP[type] || NORMAL_FRUITS[0];
    var options = opts || {};
    var margin = spec.radius + 20;
    var startX = typeof options.startX === 'number'
      ? Math.max(margin, Math.min(WORLD_W - margin, options.startX))
      : margin + Math.random() * (WORLD_W - margin * 2);
    var startY = WORLD_H + spec.radius + 8;

    // Target apex between 14% and 35% of world height
    var apexRatio = 0.14 + Math.random() * 0.21;
    var apexY = WORLD_H * apexRatio;
    var rise = Math.max(240, startY - apexY);
    var vy = -Math.sqrt(2 * GRAVITY * rise);

    // Curve inward toward center with natural horizontal variety
    var centerBias = (WORLD_W * 0.5 - startX) / (WORLD_W * 0.5);
    var vx = centerBias * (70 + Math.random() * 115) + (Math.random() - 0.5) * 40;

    var entity = createFruitEntity(spec.type, startX, startY, vx, vy, options);
    fruits.push(entity);
    return entity;
  }

  function spawnWave() {
    waveCount += 1;
    var wp = getWaveParams(score);
    var count = wp.minBatch + Math.floor(Math.random() * (wp.maxBatch - wp.minBatch + 1));

    var hasSpecialOnScreen = false;
    for (var i = 0; i < fruits.length; i++) {
      if (fruits[i].special) {
        hasSpecialOnScreen = true;
        break;
      }
    }

    var bombsInWave = 0;
    var maxBombsInWave = wp.waveLevel >= 4 ? 2 : 1;
    var laneWidth = (WORLD_W - 88) / Math.max(1, count);

    for (var k = 0; k < count; k++) {
      var laneX = 44 + laneWidth * (k + 0.2 + Math.random() * 0.6);
      var allowBomb = waveCount > 1 && feverTimer <= 0 && bombsInWave < maxBombsInWave;
      if (allowBomb && Math.random() < wp.bombChance) {
        bombsInWave += 1;
        launchArcFruit('bomb', { startX: laneX });
      } else if (!hasSpecialOnScreen && specialCooldown <= 0 && waveCount >= 2 && Math.random() < 0.14) {
        hasSpecialOnScreen = true;
        specialCooldown = 6.5;
        var specialKind = Math.random() < 0.54 ? 'golden' : 'ice';
        launchArcFruit(specialKind, { noMissPenalty: true, startX: laneX });
      } else {
        var idx = Math.floor(Math.random() * NORMAL_FRUITS.length);
        launchArcFruit(NORMAL_FRUITS[idx].type, { startX: laneX });
      }
    }
  }

  function spawnFeverWaterfallBurst() {
    var count = Math.random() < 0.55 ? 2 : 1;
    for (var i = 0; i < count; i++) {
      var idx = Math.floor(Math.random() * NORMAL_FRUITS.length);
      var f = launchArcFruit(NORMAL_FRUITS[idx].type, { noMissPenalty: true });
      // Slightly tighter fountain spread for juicy multi-slices
      f.vx *= 0.85;
    }
  }

  function spawnSplatter(x, y, color, radius) {
    var blobs = [];
    var blobCount = 6 + Math.floor(Math.random() * 5);
    for (var i = 0; i < blobCount; i++) {
      var ang = (Math.PI * 2 * i) / blobCount + (Math.random() - 0.5) * 0.6;
      var dist = radius * (0.45 + Math.random() * 1.15);
      blobs.push({
        dx: Math.cos(ang) * dist,
        dy: Math.sin(ang) * dist,
        r: 3 + Math.random() * (radius * 0.28)
      });
    }
    var drips = [];
    var dripCount = 2 + Math.floor(Math.random() * 2);
    for (var d = 0; d < dripCount; d++) {
      drips.push({
        dx: (Math.random() - 0.5) * radius * 0.9,
        dy: radius * 0.2,
        len: 4 + Math.random() * 8,
        speed: 4 + Math.random() * 7,
        w: 2.2 + Math.random() * 2.2
      });
    }
    splatters.push({
      x: x,
      y: y,
      color: color,
      r: radius * (0.65 + Math.random() * 0.3),
      life: 5.8,
      maxLife: 5.8,
      blobs: blobs,
      drips: drips
    });
    if (splatters.length > 26) {
      splatters.shift();
    }
  }

  function spawnJuiceParticles(x, y, color, highlight, cutAngle, count, isExplosion) {
    for (var i = 0; i < count; i++) {
      var ang = isExplosion
        ? (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4
        : cutAngle + (Math.random() - 0.5) * 1.9 + (i % 2 === 0 ? 0 : Math.PI);
      var spd = isExplosion ? (120 + Math.random() * 280) : (90 + Math.random() * 230);
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (isExplosion ? 40 : 65),
        r: isExplosion ? (3.5 + Math.random() * 6.5) : (2.5 + Math.random() * 5),
        color: isExplosion
          ? (i % 3 === 0 ? '#1E293B' : i % 3 === 1 ? '#F97316' : '#FACC15')
          : (i % 4 === 0 ? highlight : color),
        life: 0.42 + Math.random() * 0.36,
        maxLife: 0.78,
        gravityScale: isExplosion ? 0.5 : 0.95
      });
    }
    if (particles.length > 200) {
      particles.splice(0, particles.length - 200);
    }
  }

  function spawnRing(x, y, r, color) {
    rings.push({
      x: x,
      y: y,
      r: r * 0.5,
      maxR: r * 2.4,
      color: color,
      life: 0.34,
      maxLife: 0.34
    });
  }

  function spawnSlashFlash(x, y, angle, r, color) {
    slashFlashes.push({
      x: x,
      y: y,
      angle: angle,
      len: r * 2.8,
      color: color || '#FFFFFF',
      life: 0.16,
      maxLife: 0.16
    });
  }

  function spawnFloatText(x, y, text, color, scale) {
    floatTexts.push({
      x: Math.max(54, Math.min(WORLD_W - 54, x)),
      y: Math.max(52, Math.min(WORLD_H - 52, y)),
      text: text,
      color: color || '#1C1917',
      scale: scale || 1,
      life: 0.95,
      maxLife: 0.95
    });
    if (floatTexts.length > 16) {
      floatTexts.shift();
    }
  }

  function spawnMissMarker(x) {
    missMarkers.push({
      x: Math.max(28, Math.min(WORLD_W - 28, x)),
      y: WORLD_H - 36,
      life: 1.15,
      maxLife: 1.15
    });
  }

  function showBanner(text, sub, color, duration) {
    bannerText = text;
    bannerSub = sub || '';
    bannerColor = color || '#FF6B47';
    bannerTimer = duration || 1.15;
  }

  // -----------------------------------------------------------------
  // Geometry: Distance from Point to Line Segment
  // -----------------------------------------------------------------
  function distToSegment(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var lenSq = dx * dx + dy * dy;
    if (lenSq < 0.0001) {
      return Math.hypot(px - x1, py - y1);
    }
    var t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    var projX = x1 + t * dx;
    var projY = y1 + t * dy;
    return Math.hypot(px - projX, py - projY);
  }

  // -----------------------------------------------------------------
  // Core Slice Logic (Halves Split Along Exact Cut Angle, Specials, Combos)
  // -----------------------------------------------------------------
  function triggerGameOver() {
    if (state === 'gameover') return;
    state = 'gameover';
    isPointerDown = false;
    activePointerId = null;
    lastPointerPos = null;
    lastPointerTime = 0;
    sfxGameOver();
    postToHost({ type: 'haptic', event: 'danger' });
    emitHud();
    postToHost({ type: 'gameOver', payload: getStats() });
  }

  function sliceSingleFruit(f, cutAngle) {
    if (f.isBomb) {
      lives = Math.max(0, lives - 1);
      bombHits += 1;
      swipeComboCount = 0;
      swipeComboTimer = 0;
      swipeComboAwarded = 0;
      currentCombo = 0;
      comboDisplayTimer = 0;
      shakeMag = Math.max(shakeMag, 18);
      hitstopTimer = 0.08;
      flashAlpha = 0.72;
      flashColor = '#EF4444';

      spawnJuiceParticles(f.x, f.y, '#EF4444', '#FACC15', cutAngle, 26, true);
      spawnRing(f.x, f.y, f.r * 1.35, '#EF4444');
      spawnFloatText(f.x, f.y - 12, '폭탄! -1 ♥', '#DC2626', 1.25);
      showBanner('BOOM!', '폭탄 폭발! 하트 -1', '#DC2626', 1.0);
      sfxExplosion();
      postToHost({ type: 'haptic', event: 'danger' });

      if (lives <= 0) {
        triggerGameOver();
      }
      return { isBomb: true, points: 0 };
    }

    // 1. Spawn two halves split along exact cutAngle
    var nx = -Math.sin(cutAngle);
    var ny = Math.cos(cutAngle);
    var sepSpeed = 105 + Math.random() * 55;
    var offset = f.r * 0.16;

    halves.push({
      spec: f.spec,
      r: f.r,
      side: -1,
      x: f.x - nx * offset,
      y: f.y - ny * offset,
      vx: f.vx * 0.55 - nx * sepSpeed,
      vy: Math.min(f.vy * 0.45, 45) - ny * sepSpeed - 60,
      angle: cutAngle,
      cutAngle: cutAngle,
      omega: -(4.6 + Math.random() * 3.4)
    });
    halves.push({
      spec: f.spec,
      r: f.r,
      side: 1,
      x: f.x + nx * offset,
      y: f.y + ny * offset,
      vx: f.vx * 0.55 + nx * sepSpeed,
      vy: Math.min(f.vy * 0.45, 45) + ny * sepSpeed - 60,
      angle: cutAngle,
      cutAngle: cutAngle,
      omega: 4.6 + Math.random() * 3.4
    });

    // 2. Background juice splatter stain + airborne droplets + slash flash
    spawnSplatter(f.x, f.y, f.spec.juice, f.r);
    spawnJuiceParticles(f.x, f.y, f.spec.juice, f.spec.pith, cutAngle, 14, false);
    spawnSlashFlash(f.x, f.y, cutAngle, f.r, f.special === 'golden' ? '#FEF08A' : f.special === 'ice' ? '#BAE6FD' : '#FFFFFF');

    // 3. Score calculation (2x during Golden Fever)
    var mult = feverTimer > 0 ? 2 : 1;
    var gained = f.spec.points * mult;
    score += gained;
    slicedCount += 1;

    // 4. Special Fruit Effects
    if (f.special === 'golden') {
      goldenCount += 1;
      feverTimer = FEVER_DURATION;
      feverSpawnAccum = 0.05;
      shakeMag = Math.max(shakeMag, 8);
      flashAlpha = 0.38;
      flashColor = '#F59E0B';
      spawnRing(f.x, f.y, f.r * 1.4, '#F59E0B');
      spawnFloatText(f.x, f.y - 14, 'FEVER x2! +' + gained, '#D97706', 1.3);
      showBanner('GOLDEN FEVER!', '5초간 과일 폭포수 & 2배 점수', '#D97706', 1.4);
      sfxGolden();
      postToHost({ type: 'haptic', event: 'merge' });
    } else if (f.special === 'ice') {
      iceCount += 1;
      freezeTimer = FREEZE_DURATION;
      flashAlpha = 0.35;
      flashColor = '#38BDF8';
      spawnRing(f.x, f.y, f.r * 1.4, '#38BDF8');
      spawnFloatText(f.x, f.y - 14, 'FREEZE! +' + gained, '#0284C7', 1.25);
      showBanner('ICE SLOW-MO!', '4초간 슬로우모션 발동', '#0284C7', 1.35);
      sfxIce();
      postToHost({ type: 'haptic', event: 'merge' });
    } else {
      spawnFloatText(f.x, f.y - 10, '+' + gained, mult > 1 ? '#D97706' : '#1C1917', mult > 1 ? 1.08 : 0.95);
    }

    return { isBomb: false, points: gained, special: f.special };
  }

  function processSwipeSegment(x1, y1, x2, y2, dtHint) {
    if (state !== 'playing') return;
    var dx = x2 - x1;
    var dy = y2 - y1;
    var dist = Math.hypot(dx, dy);
    if (dist < 2.5) return;

    var speed = dist / Math.max(0.004, dtHint || 0.016);
    var cutAngle = Math.atan2(dy, dx);

    // Append glowing blade point
    bladePoints.push({
      x: x2,
      y: y2,
      speed: speed,
      strokeId: bladeStrokeId,
      life: BLADE_POINT_LIFE,
      maxLife: BLADE_POINT_LIFE
    });
    if (bladePoints.length > 24) {
      bladePoints.shift();
    }

    // Fast swipe whoosh + subtle blade spark
    if (speed > 480) {
      sfxWhoosh(speed);
      if (Math.random() < 0.45) {
        particles.push({
          x: x2,
          y: y2,
          vx: -dx * 2 + (Math.random() - 0.5) * 80,
          vy: -dy * 2 + (Math.random() - 0.5) * 80,
          r: 2 + Math.random() * 2.5,
          color: feverTimer > 0 ? '#FEF08A' : freezeTimer > 0 ? '#BAE6FD' : '#FFF5F2',
          life: 0.22,
          maxLife: 0.22,
          gravityScale: 0.1
        });
      }
    }

    // Collision detection against all active fruits
    var slicedList = [];
    var remaining = [];
    for (var i = 0; i < fruits.length; i++) {
      var f = fruits[i];
      var hitRadius = f.isBomb ? f.r * 0.88 : f.r * 1.18;
      var d = distToSegment(f.x, f.y, x1, y1, x2, y2);
      if (d <= hitRadius) {
        slicedList.push(f);
      } else {
        remaining.push(f);
      }
    }

    if (slicedList.length === 0) return;

    fruits = remaining;

    var nonBombHits = 0;
    var hitBomb = false;
    var lastFruitX = x2;
    var lastFruitY = y2;
    var hadSpecial = false;

    for (var j = 0; j < slicedList.length; j++) {
      var target = slicedList[j];
      lastFruitX = target.x;
      lastFruitY = target.y;
      var res = sliceSingleFruit(target, cutAngle);
      if (res.isBomb) {
        hitBomb = true;
      } else {
        nonBombHits += 1;
        if (res.special) hadSpecial = true;
      }
      if (state === 'gameover') return;
    }

    if (nonBombHits > 0 && !hitBomb) {
      swipeComboCount += nonBombHits;
      swipeComboTimer = SWIPE_COMBO_WINDOW;
      currentCombo = swipeComboCount;
      comboDisplayTimer = 1.1;
      if (swipeComboCount > maxCombo) {
        maxCombo = swipeComboCount;
      }

      if (!hadSpecial) {
        sfxSlice(swipeComboCount);
        if (swipeComboCount < 3) {
          postToHost({ type: 'haptic', event: nonBombHits >= 2 ? 'merge' : 'drop' });
        }
      }

      // 3+ Simultaneous Single-Swipe MULTI COMBO!
      if (swipeComboCount >= 3 && swipeComboCount > swipeComboAwarded) {
        var mult = feverTimer > 0 ? 2 : 1;
        var bonusPts = swipeComboAwarded < 3
          ? swipeComboCount * 30 * mult
          : (swipeComboCount - swipeComboAwarded) * 35 * mult;
        swipeComboAwarded = swipeComboCount;
        score += bonusPts;

        // Cinematic Slow-Motion + Screen Shake + Fanfare
        comboSlowTimer = COMBO_SLOW_DURATION;
        shakeMag = Math.max(shakeMag, 9 + Math.min(10, swipeComboCount * 1.5));
        flashAlpha = Math.max(flashAlpha, 0.25);
        flashColor = '#FF6B47';

        spawnRing(lastFruitX, lastFruitY, 44, '#FF6B47');
        spawnFloatText(lastFruitX, lastFruitY - 26, swipeComboCount + 'x MULTI COMBO! +' + bonusPts, '#FF6B47', 1.35);
        showBanner(
          swipeComboCount + 'x MULTI COMBO!',
          '한 번에 ' + swipeComboCount + '개 동시 베기 +' + bonusPts + '점',
          '#FF6B47',
          1.2
        );
        sfxCombo(swipeComboCount);
        postToHost({ type: 'haptic', event: 'combo' });
      }
    }

    emitHud();
  }

  // -----------------------------------------------------------------
  // Game Lifecycle
  // -----------------------------------------------------------------
  function startGame() {
    fruits = [];
    halves = [];
    splatters = [];
    particles = [];
    rings = [];
    slashFlashes = [];
    floatTexts = [];
    missMarkers = [];
    bladePoints = [];

    score = 0;
    slicedCount = 0;
    lives = MAX_LIVES;
    maxCombo = 0;
    currentCombo = 0;
    comboDisplayTimer = 0;
    survivedSec = 0;
    waveCount = 0;
    waveTimer = 0.25;
    feverTimer = 0;
    feverSpawnAccum = 0;
    freezeTimer = 0;
    comboSlowTimer = 0;
    specialCooldown = 2.5;
    goldenCount = 0;
    iceCount = 0;
    missedCount = 0;
    bombHits = 0;

    isPointerDown = false;
    activePointerId = null;
    lastPointerPos = null;
    lastPointerTime = 0;
    swipeComboCount = 0;
    swipeComboTimer = 0;
    swipeComboAwarded = 0;

    shakeMag = 0;
    hitstopTimer = 0;
    flashAlpha = 0;
    bannerText = '';
    bannerSub = '';
    bannerTimer = 0;
    hudSyncAccum = 0;
    state = 'playing';

    emitHud();
  }

  // -----------------------------------------------------------------
  // Physics Step (60/120fps Delta-Time Normalized)
  // -----------------------------------------------------------------
  function stepPhysics(dt) {
    if (state !== 'playing') return;

    // Decay visual timers in real-time
    if (shakeMag > 0) shakeMag = Math.max(0, shakeMag - dt * 42);
    if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt * 2.2);
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);
    if (comboDisplayTimer > 0) comboDisplayTimer = Math.max(0, comboDisplayTimer - dt);

    if (swipeComboTimer > 0) {
      swipeComboTimer -= dt;
      if (swipeComboTimer <= 0) {
        swipeComboCount = 0;
        swipeComboAwarded = 0;
      }
    }

    // Update blade trail points in real time
    for (var bp = bladePoints.length - 1; bp >= 0; bp--) {
      bladePoints[bp].life -= dt;
      if (bladePoints[bp].life <= 0) {
        bladePoints.splice(bp, 1);
      }
    }

    // Hitstop freeze frame (very short tactile impact pause on bomb)
    if (hitstopTimer > 0) {
      hitstopTimer -= dt;
      return;
    }

    // Real-time timers (survival clock, fever, freeze, combo slow-mo)
    survivedSec += dt;
    if (specialCooldown > 0) specialCooldown = Math.max(0, specialCooldown - dt);
    if (comboSlowTimer > 0) comboSlowTimer = Math.max(0, comboSlowTimer - dt);
    if (freezeTimer > 0) freezeTimer = Math.max(0, freezeTimer - dt);

    if (feverTimer > 0) {
      feverTimer = Math.max(0, feverTimer - dt);
      feverSpawnAccum -= dt;
      if (feverSpawnAccum <= 0 && feverTimer > 0.2) {
        spawnFeverWaterfallBurst();
        feverSpawnAccum = 0.28;
      }
    }

    var timeScale = getTimeScale();
    var simDt = dt * timeScale;

    // Wave spawner (pauses regular bombs/waves during golden waterfall, resumes right after)
    if (feverTimer <= 0) {
      waveTimer -= simDt;
      if (waveTimer <= 0) {
        spawnWave();
        var wp = getWaveParams(score);
        waveTimer = wp.interval;
      }
    }

    // Update active fruits
    for (var i = fruits.length - 1; i >= 0; i--) {
      var f = fruits[i];
      f.x += f.vx * simDt;
      f.y += f.vy * simDt;
      f.vy += GRAVITY * simDt;
      f.angle += f.omega * simDt;
      f.pulsePhase += dt * 7;

      // Soft horizontal wall bounce so fruits stay sliceable inside board
      if (f.x - f.r < 6 && f.vx < 0) {
        f.x = 6 + f.r;
        f.vx = -f.vx * 0.72;
      } else if (f.x + f.r > WORLD_W - 6 && f.vx > 0) {
        f.x = WORLD_W - 6 - f.r;
        f.vx = -f.vx * 0.72;
      }

      if (f.y < WORLD_H - f.r * 0.25) {
        f.enteredPlay = true;
      }

      // Check bottom exit (missed fruit)
      if (f.y > WORLD_H + f.r + 22 && f.vy > 0) {
        fruits.splice(i, 1);
        if (f.enteredPlay && !f.isBomb && !f.noMissPenalty && !f.special) {
          lives = Math.max(0, lives - 1);
          missedCount += 1;
          shakeMag = Math.max(shakeMag, 8);
          flashAlpha = Math.max(flashAlpha, 0.28);
          flashColor = '#EF4444';
          spawnMissMarker(f.x);
          spawnFloatText(f.x, WORLD_H - 64, '놓침! -1 ♥', '#DC2626', 1.1);
          sfxMiss();
          postToHost({ type: 'haptic', event: 'danger' });
          emitHud();
          if (lives <= 0) {
            triggerGameOver();
            return;
          }
        }
      }
    }

    // Update sliced halves
    for (var h = halves.length - 1; h >= 0; h--) {
      var half = halves[h];
      half.x += half.vx * simDt;
      half.y += half.vy * simDt;
      half.vy += GRAVITY * 1.08 * simDt;
      half.angle += half.omega * simDt;
      if (half.y > WORLD_H + half.r + 48) {
        halves.splice(h, 1);
      }
    }

    // Update background juice splatters (slowly fade + gentle drip)
    for (var sp = splatters.length - 1; sp >= 0; sp--) {
      var stain = splatters[sp];
      stain.life -= dt;
      if (stain.life <= 0) {
        splatters.splice(sp, 1);
        continue;
      }
      for (var dr = 0; dr < stain.drips.length; dr++) {
        if (stain.drips[dr].len < 24) {
          stain.drips[dr].len += stain.drips[dr].speed * dt * 0.35;
        }
      }
    }

    // Update airborne particles
    for (var p = particles.length - 1; p >= 0; p--) {
      var pt = particles[p];
      pt.life -= dt;
      if (pt.life <= 0) {
        particles.splice(p, 1);
        continue;
      }
      pt.x += pt.vx * simDt;
      pt.y += pt.vy * simDt;
      pt.vy += GRAVITY * (pt.gravityScale || 0.9) * simDt;
    }

    // Update shockwave rings
    for (var r = rings.length - 1; r >= 0; r--) {
      var rg = rings[r];
      rg.life -= dt;
      if (rg.life <= 0) {
        rings.splice(r, 1);
        continue;
      }
      var prog = 1 - rg.life / rg.maxLife;
      rg.r = rg.maxR * (0.25 + 0.75 * prog);
    }

    // Update slash flashes
    for (var sf = slashFlashes.length - 1; sf >= 0; sf--) {
      slashFlashes[sf].life -= dt;
      if (slashFlashes[sf].life <= 0) {
        slashFlashes.splice(sf, 1);
      }
    }

    // Update floating score/combo texts
    for (var ft = floatTexts.length - 1; ft >= 0; ft--) {
      floatTexts[ft].life -= dt;
      floatTexts[ft].y -= 42 * dt;
      if (floatTexts[ft].life <= 0) {
        floatTexts.splice(ft, 1);
      }
    }

    // Update miss X markers
    for (var mm = missMarkers.length - 1; mm >= 0; mm--) {
      missMarkers[mm].life -= dt;
      if (missMarkers[mm].life <= 0) {
        missMarkers.splice(mm, 1);
      }
    }

    // Update ambient snowflakes during Freeze
    if (freezeTimer > 0) {
      for (var sn = 0; sn < snowflakes.length; sn++) {
        var flake = snowflakes[sn];
        flake.y += flake.vy * dt;
        flake.x += Math.sin(survivedSec * 2 + flake.drift) * 18 * dt;
        if (flake.y > WORLD_H + 8) {
          flake.y = -8;
          flake.x = Math.random() * WORLD_W;
        }
      }
    }

    // Periodic HUD sync (~5 Hz)
    hudSyncAccum += dt;
    if (hudSyncAccum >= 0.2) {
      hudSyncAccum = 0;
      emitHud();
    }
  }

  // -----------------------------------------------------------------
  // Canvas2D Procedural Rendering (Warm Cozy Dojo Cutting Board + Juicy Fruit)
  // -----------------------------------------------------------------
  function drawBackground() {
    // Cozy warm wooden cutting board
    var boardGrad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    boardGrad.addColorStop(0, '#F7EFE2');
    boardGrad.addColorStop(0.5, '#EFE2CE');
    boardGrad.addColorStop(1, '#E6D4B8');
    ctx.fillStyle = boardGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle horizontal wood planks & grain lines
    ctx.strokeStyle = 'rgba(180, 145, 102, 0.16)';
    ctx.lineWidth = 1.2;
    for (var y = 70; y < WORLD_H; y += 70) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_W, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(166, 130, 86, 0.08)';
    ctx.lineWidth = 1;
    for (var g = 18; g < WORLD_H; g += 26) {
      ctx.beginPath();
      ctx.moveTo(0, g);
      ctx.quadraticCurveTo(WORLD_W * 0.5, g + ((g % 52 === 18) ? 5 : -5), WORLD_W, g);
      ctx.stroke();
    }

    // Subtle warm frame border
    ctx.strokeStyle = '#DFC9A8';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, WORLD_W - 6, WORLD_H - 6);
  }

  function drawSplatters() {
    for (var i = 0; i < splatters.length; i++) {
      var st = splatters[i];
      var alpha = st.life > 4.2 ? 0.72 : Math.max(0, (st.life / 4.2) * 0.72);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = st.color;

      // Central splash blotch
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r * 0.55, 0, Math.PI * 2);
      ctx.fill();

      // Satellite splash blobs
      for (var b = 0; b < st.blobs.length; b++) {
        var bl = st.blobs[b];
        ctx.beginPath();
        ctx.arc(st.x + bl.dx, st.y + bl.dy, bl.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Gravity juice drips
      ctx.strokeStyle = st.color;
      ctx.lineCap = 'round';
      for (var d = 0; d < st.drips.length; d++) {
        var dr = st.drips[d];
        ctx.lineWidth = dr.w;
        ctx.beginPath();
        ctx.moveTo(st.x + dr.dx, st.y + dr.dy);
        ctx.lineTo(st.x + dr.dx, st.y + dr.dy + dr.len);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawFruitArtwork(spec, r, isCrossSection, pulsePhase) {
    if (spec.isBomb) {
      // Dangerous glowing aura
      var pulse = 0.5 + 0.5 * Math.sin(pulsePhase || 0);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r + 5 + pulse * 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(239, 68, 68, ' + (0.14 + pulse * 0.14) + ')';
      ctx.fill();

      // Iron bomb body
      var bGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      bGrad.addColorStop(0, '#475569');
      bGrad.addColorStop(0.55, '#1E293B');
      bGrad.addColorStop(1, '#0F172A');
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = bGrad;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#EF4444';
      ctx.stroke();

      // Red warning X on bomb
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-8, -8);
      ctx.lineTo(8, 8);
      ctx.moveTo(8, -8);
      ctx.lineTo(-8, 8);
      ctx.stroke();

      // Fuse cap & burning spark
      ctx.fillStyle = '#64748B';
      ctx.fillRect(-5, -r - 5, 10, 6);
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -r - 5);
      ctx.quadraticCurveTo(6, -r - 13, 12, -r - 12);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(13, -r - 12, 4.5 + pulse * 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FACC15';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(13, -r - 12, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();
      return;
    }

    // Special fruit glowing halo (whole only)
    if (!isCrossSection && (spec.special === 'golden' || spec.special === 'ice')) {
      var spPulse = 0.5 + 0.5 * Math.sin(pulsePhase || 0);
      ctx.beginPath();
      ctx.arc(0, 0, r + 7 + spPulse * 4, 0, Math.PI * 2);
      ctx.fillStyle = spec.special === 'golden'
        ? 'rgba(245, 158, 11, ' + (0.22 + spPulse * 0.16) + ')'
        : 'rgba(56, 189, 248, ' + (0.22 + spPulse * 0.16) + ')';
      ctx.fill();
    }

    // Outer rind
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = spec.rind;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = spec.rindAccent;
    ctx.stroke();

    if (isCrossSection) {
      // Pith ring + juicy flesh interior
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.87, 0, Math.PI * 2);
      ctx.fillStyle = spec.pith;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.fillStyle = spec.flesh;
      ctx.fill();

      // Seeds or citrus segments
      if (spec.type === 'orange') {
        ctx.strokeStyle = spec.pith;
        ctx.lineWidth = 2;
        for (var seg = 0; seg < 8; seg++) {
          var sa = (Math.PI * 2 * seg) / 8;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(sa) * r * 0.76, Math.sin(sa) * r * 0.76);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = spec.seed;
        for (var sd = 0; sd < 6; sd++) {
          var sAng = (Math.PI * 2 * sd) / 6 + 0.3;
          ctx.beginPath();
          ctx.arc(Math.cos(sAng) * r * 0.44, Math.sin(sAng) * r * 0.44, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    // Whole fruit surface details
    if (spec.type === 'watermelon') {
      ctx.strokeStyle = spec.rindAccent;
      ctx.lineWidth = 3;
      for (var w = -1; w <= 1; w++) {
        ctx.beginPath();
        ctx.moveTo(w * r * 0.42, -r * 0.82);
        ctx.quadraticCurveTo(w * r * 0.65, 0, w * r * 0.42, r * 0.82);
        ctx.stroke();
      }
    } else if (spec.type === 'golden') {
      // Radiant star emblem + golden diamond shine
      ctx.fillStyle = '#FEF9C3';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.52);
      ctx.lineTo(r * 0.16, -r * 0.16);
      ctx.lineTo(r * 0.52, 0);
      ctx.lineTo(r * 0.16, r * 0.16);
      ctx.lineTo(0, r * 0.52);
      ctx.lineTo(-r * 0.16, r * 0.16);
      ctx.lineTo(-r * 0.52, 0);
      ctx.lineTo(-r * 0.16, -r * 0.16);
      ctx.closePath();
      ctx.fill();
    } else if (spec.type === 'ice') {
      // Crystalline snowflake emblem
      ctx.strokeStyle = '#F0F9FF';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      for (var fl = 0; fl < 3; fl++) {
        var fa = (Math.PI * fl) / 3;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(fa) * r * 0.52, -Math.sin(fa) * r * 0.52);
        ctx.lineTo(Math.cos(fa) * r * 0.52, Math.sin(fa) * r * 0.52);
        ctx.stroke();
      }
    } else if (spec.type === 'strawberry') {
      ctx.fillStyle = spec.seed;
      for (var st = 0; st < 7; st++) {
        var stA = (Math.PI * 2 * st) / 7;
        ctx.beginPath();
        ctx.arc(Math.cos(stA) * r * 0.46, Math.sin(stA) * r * 0.46, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      // Little green leaf cap
      ctx.fillStyle = '#16A34A';
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.84, r * 0.45, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (spec.type === 'apple' || spec.type === 'peach') {
      // Stem + leaf
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.85);
      ctx.lineTo(2, -r * 1.16);
      ctx.stroke();
      ctx.fillStyle = '#22C55E';
      ctx.beginPath();
      ctx.ellipse(7, -r * 1.0, 7, 3.5, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Specular glossy highlight
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.34, r * 0.24, r * 0.14, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.fill();
  }

  function drawFruits() {
    // 1. Sliced halves (clipped along exact cutAngle!)
    for (var h = 0; h < halves.length; h++) {
      var half = halves[h];
      ctx.save();
      ctx.translate(half.x, half.y);
      ctx.rotate(half.angle);
      ctx.beginPath();
      if (half.side < 0) {
        ctx.rect(-half.r * 1.5, -half.r * 1.5, half.r * 3.0, half.r * 1.5);
      } else {
        ctx.rect(-half.r * 1.5, 0, half.r * 3.0, half.r * 1.5);
      }
      ctx.clip();
      drawFruitArtwork(half.spec, half.r, true, 0);

      // Glossy cut-edge sheen along y = 0
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-half.r * 0.9, 0);
      ctx.lineTo(half.r * 0.9, 0);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Whole active fruits
    for (var i = 0; i < fruits.length; i++) {
      var f = fruits[i];
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.angle);
      drawFruitArtwork(f.spec, f.r, false, f.pulsePhase);
      ctx.restore();
    }
  }

  function drawBladeTrail() {
    if (bladePoints.length < 2) return;
    var outerColor = feverTimer > 0
      ? 'rgba(245, 158, 11, 0.82)'
      : freezeTimer > 0
      ? 'rgba(56, 189, 248, 0.85)'
      : 'rgba(255, 107, 71, 0.82)';

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (var i = 1; i < bladePoints.length; i++) {
      var p0 = bladePoints[i - 1];
      var p1 = bladePoints[i];
      if (p0.strokeId !== p1.strokeId) continue;
      var lifeRatio = Math.max(0, p1.life / p1.maxLife);
      var speedBoost = Math.min(1.6, 0.65 + (p1.speed || 0) / 950);
      var outerWidth = Math.max(2, 11 * lifeRatio * speedBoost);
      var innerWidth = Math.max(1, 5.2 * lifeRatio * speedBoost);

      // Outer glowing aura
      ctx.strokeStyle = outerColor;
      ctx.globalAlpha = lifeRatio * 0.72;
      ctx.lineWidth = outerWidth;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      // Razor bright white core
      ctx.strokeStyle = '#FFFFFF';
      ctx.globalAlpha = lifeRatio * 0.95;
      ctx.lineWidth = innerWidth;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawVfxOverlays() {
    // Slash flashes
    for (var sf = 0; sf < slashFlashes.length; sf++) {
      var fl = slashFlashes[sf];
      var a = fl.life / fl.maxLife;
      ctx.save();
      ctx.translate(fl.x, fl.y);
      ctx.rotate(fl.angle);
      ctx.globalAlpha = a;
      ctx.strokeStyle = fl.color;
      ctx.lineWidth = 4 * a;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-fl.len * 0.5, 0);
      ctx.lineTo(fl.len * 0.5, 0);
      ctx.stroke();
      ctx.restore();
    }

    // Shockwave rings
    for (var r = 0; r < rings.length; r++) {
      var rg = rings[r];
      ctx.save();
      ctx.globalAlpha = Math.max(0, rg.life / rg.maxLife);
      ctx.strokeStyle = rg.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Juice / explosion particles
    for (var p = 0; p < particles.length; p++) {
      var pt = particles[p];
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Miss markers (red X at bottom)
    for (var mm = 0; mm < missMarkers.length; mm++) {
      var m = missMarkers[mm];
      ctx.save();
      ctx.globalAlpha = Math.max(0, m.life / m.maxLife);
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(m.x - 10, m.y - 10);
      ctx.lineTo(m.x + 10, m.y + 10);
      ctx.moveTo(m.x + 10, m.y - 10);
      ctx.lineTo(m.x - 10, m.y + 10);
      ctx.stroke();
      ctx.restore();
    }

    // Fever golden glow border
    if (feverTimer > 0) {
      var fp = 0.45 + 0.3 * Math.sin(survivedSec * 12);
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, ' + fp + ')';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, WORLD_W - 10, WORLD_H - 10);
      ctx.restore();
    }

    // Freeze icy vignette + snowflakes
    if (freezeTimer > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, WORLD_W - 10, WORLD_H - 10);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.8)';
      for (var sn = 0; sn < snowflakes.length; sn++) {
        var flake = snowflakes[sn];
        ctx.beginPath();
        ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating score / combo popups
    for (var ft = 0; ft < floatTexts.length; ft++) {
      var t = floatTexts[ft];
      var fa = Math.min(1, (t.life / t.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = Math.max(0, fa);
      ctx.font = '900 ' + Math.round(16 * t.scale) + 'px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    // Center dramatic banner (MULTI COMBO / GOLDEN FEVER / ICE SLOW-MO)
    if (bannerTimer > 0 && bannerText) {
      var ba = Math.min(1, bannerTimer * 2.2);
      ctx.save();
      ctx.globalAlpha = ba;
      ctx.textAlign = 'center';
      ctx.font = '900 26px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.strokeText(bannerText, WORLD_W * 0.5, 92);
      ctx.fillStyle = bannerColor;
      ctx.fillText(bannerText, WORLD_W * 0.5, 92);
      if (bannerSub) {
        ctx.font = '800 13px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeText(bannerSub, WORLD_W * 0.5, 114);
        ctx.fillStyle = '#1C1917';
        ctx.fillText(bannerSub, WORLD_W * 0.5, 114);
      }
      ctx.restore();
    }

    // Screen flash
    if (flashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = flashAlpha;
      ctx.fillStyle = flashColor;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
      ctx.restore();
    }
  }

  function render() {
    var cw = canvas.width / dpr;
    var ch = canvas.height / dpr;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#FAF8F3';
    ctx.fillRect(0, 0, cw, ch);

    var sx = shakeMag > 0.2 ? (Math.random() - 0.5) * shakeMag : 0;
    var sy = shakeMag > 0.2 ? (Math.random() - 0.5) * shakeMag : 0;

    ctx.translate(viewOffsetX + sx, viewOffsetY + sy);
    ctx.scale(viewScale, viewScale);

    drawBackground();
    drawSplatters();
    drawFruits();
    drawBladeTrail();
    drawVfxOverlays();

    ctx.restore();
  }

  // -----------------------------------------------------------------
  // Input Handling (Mobile Touch + iOS Audio Unlock + Desktop Mouse)
  // -----------------------------------------------------------------
  canvas.addEventListener('touchstart', function() {
    unlockAudio();
  }, { passive: true });

  canvas.addEventListener('pointerdown', function(e) {
    unlockAudio();
    if (state !== 'playing') return;
    if (isPointerDown && activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) {
      return;
    }
    if (canvas.setPointerCapture && e.pointerId !== undefined) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
    isPointerDown = true;
    activePointerId = e.pointerId !== undefined ? e.pointerId : null;
    bladeStrokeId += 1;
    var pos = screenToWorld(e.clientX, e.clientY);
    lastPointerPos = pos;
    lastPointerTime = performance.now();
    swipeComboCount = 0;
    swipeComboAwarded = 0;
    swipeComboTimer = SWIPE_COMBO_WINDOW;
    bladePoints.push({
      x: pos.x,
      y: pos.y,
      speed: 200,
      strokeId: bladeStrokeId,
      life: BLADE_POINT_LIFE,
      maxLife: BLADE_POINT_LIFE
    });
  });

  canvas.addEventListener('pointermove', function(e) {
    if (state !== 'playing' || !isPointerDown) return;
    if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) {
      return;
    }
    var pos = screenToWorld(e.clientX, e.clientY);
    if (!lastPointerPos) {
      lastPointerPos = pos;
      lastPointerTime = performance.now();
      return;
    }
    var moveDist = Math.hypot(pos.x - lastPointerPos.x, pos.y - lastPointerPos.y);
    if (moveDist < 2.5) {
      // Accumulate small high-polling increments instead of dropping them
      return;
    }
    var now = performance.now();
    var realDt = lastPointerTime > 0 ? Math.max(0.004, Math.min(0.05, (now - lastPointerTime) / 1000)) : 0.016;
    processSwipeSegment(lastPointerPos.x, lastPointerPos.y, pos.x, pos.y, realDt);
    lastPointerPos = pos;
    lastPointerTime = now;
  });

  function endPointerSwipe(e) {
    if (e && activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) {
      return;
    }
    isPointerDown = false;
    activePointerId = null;
    lastPointerPos = null;
    lastPointerTime = 0;
    swipeComboCount = 0;
    swipeComboAwarded = 0;
    swipeComboTimer = 0;
  }

  canvas.addEventListener('pointerup', endPointerSwipe);
  canvas.addEventListener('pointercancel', endPointerSwipe);

  // -----------------------------------------------------------------
  // Host Command Channel (WebView injectJavaScript + iframe postMessage)
  // -----------------------------------------------------------------
  function handleCommand(cmd) {
    if (!cmd || typeof cmd !== 'object') return;
    if (cmd.type === 'start') {
      if (typeof cmd.muted === 'boolean') isMuted = cmd.muted;
      startGame();
    } else if (cmd.type === 'setMuted') {
      isMuted = !!cmd.muted;
    } else if (cmd.type === 'pause') {
      if (state === 'playing') state = 'paused';
    } else if (cmd.type === 'resume') {
      if (state === 'paused') state = 'playing';
    }
  }

  window.__FRUIT_SLICE_CMD__ = handleCommand;
  window.addEventListener('message', function(e) {
    try {
      var data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      handleCommand(data);
    } catch (_) {}
  });

  // Automated test hook
  window.__FRUIT_SLICE_TEST_API__ = {
    startGame: startGame,
    stepPhysics: stepPhysics,
    render: render,
    getStats: getStats,
    getState: function() { return state; },
    getFruits: function() { return fruits; },
    getHalves: function() { return halves; },
    getSplatters: function() { return splatters; },
    getBladePoints: function() { return bladePoints; },
    getWaveParams: getWaveParams,
    getTimeScale: getTimeScale,
    getShakeMag: function() { return shakeMag; },
    setScoreForTest: function(s) { score = s; },
    spawnFruitForTest: function(type, x, y, vx, vy, opts) {
      var f = createFruitEntity(type, x, y, vx || 0, vy || 0, opts || {});
      fruits.push(f);
      return f;
    },
    beginSwipe: function(x, y) {
      unlockAudio();
      isPointerDown = true;
      activePointerId = null;
      bladeStrokeId += 1;
      lastPointerPos = { x: x, y: y };
      lastPointerTime = performance.now();
      swipeComboCount = 0;
      swipeComboAwarded = 0;
      swipeComboTimer = SWIPE_COMBO_WINDOW;
      bladePoints.push({ x: x, y: y, speed: 300, strokeId: bladeStrokeId, life: BLADE_POINT_LIFE, maxLife: BLADE_POINT_LIFE });
    },
    moveSwipe: function(x, y, dtHint) {
      if (!isPointerDown || !lastPointerPos) return;
      var moveDist = Math.hypot(x - lastPointerPos.x, y - lastPointerPos.y);
      if (moveDist < 2.5) return;
      processSwipeSegment(lastPointerPos.x, lastPointerPos.y, x, y, dtHint || 0.016);
      lastPointerPos = { x: x, y: y };
      lastPointerTime = performance.now();
    },
    endSwipe: function() { endPointerSwipe(); },
    performSwipe: function(x1, y1, x2, y2, dtHint) {
      unlockAudio();
      isPointerDown = true;
      activePointerId = null;
      bladeStrokeId += 1;
      lastPointerPos = { x: x1, y: y1 };
      lastPointerTime = performance.now();
      swipeComboCount = 0;
      swipeComboAwarded = 0;
      swipeComboTimer = SWIPE_COMBO_WINDOW;
      bladePoints.push({ x: x1, y: y1, speed: 300, strokeId: bladeStrokeId, life: BLADE_POINT_LIFE, maxLife: BLADE_POINT_LIFE });
      processSwipeSegment(x1, y1, x2, y2, dtHint || 0.016);
      endPointerSwipe();
    },
    setMuted: function(m) { isMuted = !!m; }
  };

  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  // -----------------------------------------------------------------
  // 60/120fps Main Animation Loop
  // -----------------------------------------------------------------
  var lastTime = performance.now();
  function loop(now) {
    var rawDt = (now - lastTime) / 1000;
    lastTime = now;
    var dt = Math.min(0.033, Math.max(0.004, rawDt));

    stepPhysics(dt);
    render();
    requestAnimationFrame(loop);
  }

  postToHost({ type: 'ready' });
  requestAnimationFrame(loop);
})();
`;
}

/**
 * 완전한 독립 HTML5 Canvas2D 과일 슬라이스 게임 문서 생성
 */
export function buildFruitSliceHtml(initialMuted: boolean = false): string {
  const script = buildFruitSliceScript(initialMuted);
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
<title>FamLink Fruit Slice</title>
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #FAF8F3;
    touch-action: none;
  }
  #gameCanvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    cursor: crosshair;
  }
</style>
</head>
<body>
<canvas id="gameCanvas"></canvas>
<script>${script}</script>
</body>
</html>`;
}
