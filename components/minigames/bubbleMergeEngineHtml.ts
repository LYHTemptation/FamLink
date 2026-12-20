/**
 * FamLink 버블 머지 60fps Canvas2D 물리 엔진 + 실시간 Web Audio 신디사이저 HTML 런타임
 * iOS/Android(WebView)와 Web(iframe) 모두에서 단일 소스코드로 동일하게 60/120fps 실행됩니다.
 */
import { BUBBLE_TIERS } from './bubbleMergeConfig';

/**
 * 순수 JS 엔진 본문 생성 (단위 테스트에서도 Node VM으로 직접 실행·검증 가능)
 */
export function buildBubbleMergeScript(initialMuted: boolean = false): string {
  const tiersJson = JSON.stringify(BUBBLE_TIERS);

  return `
(function() {
  'use strict';

  var TIERS = ${tiersJson};
  var WORLD_W = 360;
  var WORLD_H = 540;
  var WALL_L = 18;
  var WALL_R = 342;
  var TUB_TOP = 88;
  var DANGER_Y = 136;
  var FLOOR_Y = 486;
  var DROP_Y = 48;

  var GRAVITY = 1520;
  var SUBSTEPS = 4;
  var SOLVER_ITERS = 6;
  var RESTITUTION = 0.22;
  var AIR_DAMP = 0.996;
  var FLOOR_FRICTION = 0.86;
  var COMBO_WINDOW = 1.65;
  var DANGER_LIMIT = 3.0;
  var DROP_COOLDOWN = 0.34;

  var canvas = document.getElementById('gameCanvas');
  var ctx = canvas.getContext('2d');

  // Bridge to React Native WebView or Web parent iframe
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
  var lastBounceSoundTime = 0;
  var lastDangerBeepTime = 0;
  var PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0];

  function unlockAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) {
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(function() {});
      }
      if (!audioUnlocked || audioCtx.state !== 'running') {
        // Silent 1-sample unlock for iOS WKWebView / Safari (only when needed)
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
        audioCtx.resume().catch(function() {});
      }
      var t0 = audioCtx.currentTime + (delaySec || 0);
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freqStart, t0);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(gainPeak || 0.12, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    } catch (_) {}
  }

  function playPopNoise(gainPeak, freq) {
    if (isMuted || !audioCtx) return;
    try {
      var len = Math.floor(audioCtx.sampleRate * 0.045);
      var buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
      }
      var src = audioCtx.createBufferSource();
      src.buffer = buf;
      var filter = audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = freq || 1100;
      filter.Q.value = 1.8;
      var gain = audioCtx.createGain();
      gain.gain.value = gainPeak || 0.09;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(audioCtx.destination);
      src.start();
    } catch (_) {}
  }

  function sfxDrop() {
    playTone(340, 195, 0.085, 'sine', 0.11, 0);
  }

  function sfxBounce(intensity) {
    var now = performance.now();
    if (now - lastBounceSoundTime < 65) return;
    lastBounceSoundTime = now;
    var vol = Math.min(0.08, Math.max(0.015, intensity * 0.07));
    playTone(170 + intensity * 70, 95, 0.055, 'sine', vol, 0);
  }

  function sfxMerge(newLevel, combo) {
    var noteIdx = Math.min(PENTATONIC.length - 1, Math.max(0, (newLevel - 2) + Math.min(3, combo - 1)));
    var base = PENTATONIC[noteIdx];
    playPopNoise(0.08, 900 + newLevel * 120);
    playTone(base * 0.85, base, 0.11, 'triangle', 0.14, 0);
    playTone(base * 1.25, base * 1.26, 0.14, 'sine', 0.10, 0.045);
    if (newLevel >= 5 || combo >= 2) {
      playTone(base * 1.5, base * 1.52, 0.2, 'sine', 0.11, 0.095);
    }
    if (newLevel >= 7 || combo >= 4) {
      playTone(base * 2.0, base * 2.02, 0.26, 'triangle', 0.09, 0.145);
    }
  }

  function sfxRescue() {
    playPopNoise(0.12, 1500);
    playTone(440, 880, 0.16, 'sine', 0.13, 0);
    playTone(587.33, 1174.66, 0.18, 'triangle', 0.12, 0.07);
    playTone(880, 1760, 0.24, 'sine', 0.11, 0.14);
  }

  function sfxDangerPulse() {
    var now = performance.now();
    if (now - lastDangerBeepTime < 650) return;
    lastDangerBeepTime = now;
    playTone(320, 260, 0.11, 'triangle', 0.06, 0);
  }

  function sfxGameOver() {
    playTone(392, 330, 0.16, 'triangle', 0.11, 0);
    playTone(330, 261.6, 0.22, 'triangle', 0.11, 0.14);
    playTone(261.6, 196, 0.34, 'sine', 0.11, 0.30);
  }

  // -----------------------------------------------------------------
  // Game State
  // -----------------------------------------------------------------
  var state = 'idle'; // 'idle' | 'playing' | 'paused' | 'gameover'
  var bubbles = [];
  var particles = [];
  var rings = [];
  var floatTexts = [];
  var ambientBubbles = [];
  var nextBubbleId = 1;

  var score = 0;
  var mergeCount = 0;
  var highestLevel = 1;
  var combo = 0;
  var maxCombo = 0;
  var comboTimer = 0;
  var elapsedSec = 0;
  var rescueUsed = false;
  var dangerTimer = 0;
  var hitstopTimer = 0;
  var shakeMag = 0;
  var hudSyncAccum = 0;

  var currentLevel = 1;
  var nextLevel = 2;
  var aimX = WORLD_W / 2;
  var targetAimX = WORLD_W / 2;
  var dropCooldown = 0;
  var dropperPopScale = 1;
  var isPointerDown = false;
  var bannerText = '';
  var bannerTimer = 0;
  var bannerColor = '#FF6B47';

  // Ambient cozy background circles
  for (var a = 0; a < 10; a++) {
    ambientBubbles.push({
      x: Math.random() * WORLD_W,
      y: Math.random() * WORLD_H,
      r: 10 + Math.random() * 26,
      speed: 8 + Math.random() * 14,
      alpha: 0.04 + Math.random() * 0.05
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

    var padX = 8;
    var padY = 6;
    viewScale = Math.max(0.1, Math.min((w - padX * 2) / WORLD_W, (h - padY * 2) / WORLD_H));
    viewOffsetX = (w - WORLD_W * viewScale) * 0.5;
    viewOffsetY = (h - WORLD_H * viewScale) * 0.5;
  }

  function screenToWorldX(clientX) {
    var rectLeft = 0;
    if (canvas && typeof canvas.getBoundingClientRect === 'function') {
      try { rectLeft = canvas.getBoundingClientRect().left || 0; } catch (_) {}
    }
    return ((clientX - rectLeft) - viewOffsetX) / viewScale;
  }

  function clampAimX(x, level) {
    var r = TIERS[level - 1].radius;
    return Math.max(WALL_L + r + 2, Math.min(WALL_R - r - 2, x));
  }

  function pickDropLevel() {
    // Classic Suika pool: Lv.1~4 (weighted towards Lv.1~3, Lv.4 unlocks after a few merges)
    var r = Math.random();
    if (mergeCount < 4) {
      if (r < 0.55) return 1;
      if (r < 0.90) return 2;
      return 3;
    }
    if (r < 0.38) return 1;
    if (r < 0.72) return 2;
    if (r < 0.92) return 3;
    return 4;
  }

  function getStats() {
    var cleanliness = Math.min(100, Math.round(mergeCount * 3.5 + (highestLevel - 1) * 9));
    return {
      score: Math.round(score),
      mergeCount: mergeCount,
      highestLevel: highestLevel,
      maxCombo: maxCombo,
      currentCombo: combo,
      survivedSec: Math.floor(elapsedSec),
      cleanliness: cleanliness,
      rescueUsed: rescueUsed,
      dangerRatio: Math.min(1, dangerTimer / DANGER_LIMIT),
      nextLevel: nextLevel,
      bubbleCount: bubbles.length
    };
  }

  function emitHud() {
    postToHost({ type: 'hud', payload: getStats() });
  }

  function createBubble(level, x, y, vx, vy, isMerged) {
    var tier = TIERS[level - 1];
    return {
      id: nextBubbleId++,
      level: level,
      r: tier.radius,
      x: x,
      y: y,
      vx: vx || 0,
      vy: vy || 0,
      angle: (Math.random() - 0.5) * 0.25,
      omega: 0,
      sx: isMerged ? 1.24 : 0.92,
      sy: isMerged ? 0.78 : 1.09,
      svx: 0,
      svy: 0,
      squashAngle: 0,
      popScale: isMerged ? 0.58 : 1.0,
      popVel: isMerged ? 4.8 : 0,
      age: 0,
      blinkTimer: 1.5 + Math.random() * 3.5,
      isBlinking: false,
      merging: false
    };
  }

  function applySquash(b, nx, ny, strength) {
    var amt = Math.min(0.28, strength);
    if (amt < 0.025) return;
    b.squashAngle = Math.atan2(ny, nx);
    // Compress along collision normal (local X after rotating by squashAngle), stretch perpendicular (local Y)
    b.sx = Math.max(0.72, b.sx - amt * 0.85);
    b.sy = Math.min(1.32, b.sy + amt * 0.85);
  }

  function spawnParticles(x, y, color, highlight, count, power) {
    for (var i = 0; i < count; i++) {
      var ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      var spd = (90 + Math.random() * 210) * (power || 1);
      var isStar = i % 3 === 0;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 55,
        r: isStar ? (4 + Math.random() * 4.5) : (2.5 + Math.random() * 4.5),
        color: i % 4 === 0 ? '#FFFFFF' : (i % 2 === 0 ? color : highlight),
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        star: isStar,
        rot: Math.random() * Math.PI * 2,
        rotSpd: (Math.random() - 0.5) * 10
      });
    }
    if (particles.length > 180) {
      particles.splice(0, particles.length - 180);
    }
  }

  function spawnRing(x, y, r, color) {
    rings.push({
      x: x,
      y: y,
      r: r * 0.6,
      maxR: r * 2.15,
      color: color,
      life: 0.36,
      maxLife: 0.36
    });
  }

  function spawnFloatText(x, y, text, color, scale) {
    floatTexts.push({
      x: Math.max(WALL_L + 36, Math.min(WALL_R - 36, x)),
      y: Math.max(TUB_TOP + 20, y),
      text: text,
      color: color || '#1C1917',
      scale: scale || 1,
      life: 0.95,
      maxLife: 0.95
    });
    if (floatTexts.length > 14) {
      floatTexts.shift();
    }
  }

  function startGame() {
    bubbles = [];
    particles = [];
    rings = [];
    floatTexts = [];
    score = 0;
    mergeCount = 0;
    highestLevel = 1;
    combo = 0;
    maxCombo = 0;
    comboTimer = 0;
    elapsedSec = 0;
    rescueUsed = false;
    dangerTimer = 0;
    hitstopTimer = 0;
    shakeMag = 0;
    dropCooldown = 0.08;
    currentLevel = 1;
    nextLevel = 2;
    aimX = WORLD_W / 2;
    targetAimX = WORLD_W / 2;
    dropperPopScale = 0.6;
    bannerText = '';
    bannerTimer = 0;
    state = 'playing';
    emitHud();
  }

  function dropBubble() {
    if (state !== 'playing' || dropCooldown > 0) return;
    unlockAudio();
    var clampedX = clampAimX(aimX, currentLevel);
    var b = createBubble(currentLevel, clampedX, DROP_Y, (Math.random() - 0.5) * 12, 95, false);
    bubbles.push(b);

    dropCooldown = DROP_COOLDOWN;
    currentLevel = nextLevel;
    nextLevel = pickDropLevel();
    targetAimX = clampAimX(targetAimX, currentLevel);
    dropperPopScale = 0.45;

    sfxDrop();
    postToHost({ type: 'haptic', event: 'drop' });
    emitHud();
  }

  function useRescueItem() {
    if (state !== 'playing' || rescueUsed || bubbles.length === 0) return;
    unlockAudio();
    rescueUsed = true;

    // Pop all small bubbles (Lv.1~3); if none exist, pop top 2 highest bubbles.
    // Also guarantee real crisis escape: if any bubble is currently overflowing DANGER_Y
    // and wasn't already selected, include the topmost overflowing bubble so rescue truly saves the player!
    var targets = [];
    var targetMap = {};
    for (var i = 0; i < bubbles.length; i++) {
      if (bubbles[i].level <= 3) {
        targets.push(bubbles[i]);
        targetMap[bubbles[i].id] = true;
      }
    }
    if (targets.length === 0) {
      var sorted = bubbles.slice().sort(function(a, b) {
        return (a.y - a.r) - (b.y - b.r);
      });
      targets = sorted.slice(0, Math.min(2, sorted.length));
      for (var sIdx = 0; sIdx < targets.length; sIdx++) {
        targetMap[targets[sIdx].id] = true;
      }
    } else {
      var topmostOverflow = null;
      for (var ov = 0; ov < bubbles.length; ov++) {
        var cand = bubbles[ov];
        if (!targetMap[cand.id] && (cand.y - cand.r) < DANGER_Y) {
          if (!topmostOverflow || (cand.y - cand.r) < (topmostOverflow.y - topmostOverflow.r)) {
            topmostOverflow = cand;
          }
        }
      }
      if (topmostOverflow) {
        targets.push(topmostOverflow);
        targetMap[topmostOverflow.id] = true;
      }
    }

    var targetIds = {};
    var bonusScore = 0;
    for (var t = 0; t < targets.length; t++) {
      var tb = targets[t];
      targetIds[tb.id] = true;
      var tier = TIERS[tb.level - 1];
      bonusScore += tier.points;
      spawnParticles(tb.x, tb.y, tier.color, '#FEF08A', 12, 1.15);
      spawnRing(tb.x, tb.y, tb.r * 1.1, '#FF6B47');
    }

    bubbles = bubbles.filter(function(b) { return !targetIds[b.id]; });

    // Gentle upward settle impulse on remaining bubbles
    for (var k = 0; k < bubbles.length; k++) {
      bubbles[k].vy -= 75;
      applySquash(bubbles[k], 0, 1, 0.16);
    }

    score += bonusScore;
    dangerTimer = 0;
    shakeMag = 7;
    bannerText = '매직 팝! ' + targets.length + '개 버블 정리 완료!';
    bannerColor = '#7C3AED';
    bannerTimer = 1.6;

    sfxRescue();
    postToHost({ type: 'haptic', event: 'bigMerge', tier: 7 });
    postToHost({ type: 'rescueUsed', poppedCount: targets.length, bonusScore: bonusScore });
    emitHud();
  }

  function handleMergePair(b1, b2) {
    var m1 = b1.r * b1.r;
    var m2 = b2.r * b2.r;
    var mx = (b1.x * m1 + b2.x * m2) / (m1 + m2);
    var my = (b1.y * m1 + b2.y * m2) / (m1 + m2);
    var mvx = (b1.vx + b2.vx) * 0.35;
    var mvy = Math.min((b1.vy + b2.vy) * 0.35, -95);

    // Chain Combo update
    if (comboTimer > 0) {
      combo += 1;
    } else {
      combo = 1;
    }
    comboTimer = COMBO_WINDOW;
    if (combo > maxCombo) maxCombo = combo;
    mergeCount += 1;

    var comboMult = 1 + (combo - 1) * 0.25;

    // Max Tier (Lv.9 + Lv.9) -> Super Rainbow Pop!
    if (b1.level >= 9) {
      var superPts = Math.round(2400 * comboMult);
      score += superPts;
      spawnParticles(mx, my, '#EC4899', '#FEF08A', 36, 1.55);
      spawnRing(mx, my, 92, '#EC4899');
      spawnRing(mx, my, 64, '#F59E0B');
      spawnFloatText(mx, my - 12, '무지개 대폭발! +' + superPts, '#EC4899', 1.35);
      bannerText = '대왕 무지개 슈퍼 팝! +' + superPts;
      bannerColor = '#EC4899';
      bannerTimer = 1.8;
      shakeMag = 10;
      hitstopTimer = 0.045;
      sfxMerge(9, combo + 2);
      postToHost({ type: 'haptic', event: 'record', tier: 9 });
      emitHud();
      return null;
    }

    var nextLv = b1.level + 1;
    var nextTier = TIERS[nextLv - 1];
    if (nextLv > highestLevel) highestLevel = nextLv;

    var earned = Math.round(nextTier.points * comboMult);
    score += earned;

    // Clamp merged bubble inside container walls
    var clampedX = Math.max(WALL_L + nextTier.radius, Math.min(WALL_R - nextTier.radius, mx));
    var clampedY = Math.min(FLOOR_Y - nextTier.radius, my);
    var merged = createBubble(nextLv, clampedX, clampedY, mvx, mvy, true);

    // Gentle radial shockwave to neighbors (classic Suika cascade feel)
    for (var i = 0; i < bubbles.length; i++) {
      var other = bubbles[i];
      if (other.id === b1.id || other.id === b2.id || other.merging) continue;
      var dx = other.x - clampedX;
      var dy = other.y - clampedY;
      var dist = Math.hypot(dx, dy);
      var range = nextTier.radius + other.r + 48;
      if (dist > 0.1 && dist < range) {
        var push = (1 - dist / range) * (70 + nextLv * 14);
        other.vx += (dx / dist) * push;
        other.vy += (dy / dist) * push - 20;
        applySquash(other, dx / dist, dy / dist, 0.12);
      }
    }

    // Particles, Rings, Float Text, Shake & Hitstop
    var pCount = nextLv >= 6 ? 24 : (nextLv >= 4 ? 16 : 10);
    spawnParticles(clampedX, clampedY, nextTier.color, nextTier.highlight, pCount, nextLv >= 6 ? 1.25 : 0.95);
    spawnRing(clampedX, clampedY, nextTier.radius, nextTier.color);

    if (combo >= 2) {
      spawnFloatText(clampedX, clampedY - 22, combo + ' COMBO! +' + earned, '#FF6B47', Math.min(1.38, 1.05 + combo * 0.07));
      postToHost({ type: 'haptic', event: 'combo', tier: nextLv });
    } else {
      spawnFloatText(clampedX, clampedY - 12, '+' + earned, nextTier.stroke, nextLv >= 5 ? 1.15 : 0.95);
      postToHost({ type: 'haptic', event: nextLv >= 5 ? 'bigMerge' : 'merge', tier: nextLv });
    }

    if (nextLv >= 7) {
      bannerText = nextTier.name + ' 완성! +' + earned;
      bannerColor = nextTier.stroke;
      bannerTimer = 1.6;
    }

    if (nextLv >= 5 || combo >= 3) {
      shakeMag = Math.max(shakeMag, nextLv >= 7 ? 7.5 : 4.2);
      hitstopTimer = Math.max(hitstopTimer, 0.028);
    }

    sfxMerge(nextLv, combo);
    emitHud();
    return merged;
  }

  // -----------------------------------------------------------------
  // Physics Step (Sub-stepped, Area-Mass, Rotational, Squash & Stretch)
  // -----------------------------------------------------------------
  function stepPhysics(dt) {
    if (state !== 'playing') return;

    elapsedSec += dt;

    if (dropCooldown > 0) {
      dropCooldown = Math.max(0, dropCooldown - dt);
    }
    if (comboTimer > 0) {
      comboTimer = Math.max(0, comboTimer - dt);
      if (comboTimer === 0) {
        combo = 0;
      }
    }
    if (bannerTimer > 0) {
      bannerTimer = Math.max(0, bannerTimer - dt);
    }
    if (shakeMag > 0.05) {
      shakeMag *= Math.pow(0.001, dt);
    } else {
      shakeMag = 0;
    }

    // Smooth aim interpolation & dropper pop-in
    aimX += (targetAimX - aimX) * Math.min(1, dt * 24);
    dropperPopScale += (1 - dropperPopScale) * Math.min(1, dt * 16);

    if (hitstopTimer > 0) {
      hitstopTimer = Math.max(0, hitstopTimer - dt);
      updateVisualFx(dt);
      return;
    }

    var subDt = dt / SUBSTEPS;
    var newlyMerged = [];
    var hadMerge = false;

    for (var s = 0; s < SUBSTEPS; s++) {
      // 1. Integrate velocities & wall/floor constraints
      for (var i = 0; i < bubbles.length; i++) {
        var b = bubbles[i];
        if (b.merging) continue;

        b.age += subDt;
        b.vy += GRAVITY * subDt;
        var damp = Math.pow(AIR_DAMP, subDt * 60);
        b.vx *= damp;
        b.vy *= damp;
        b.omega *= Math.pow(0.95, subDt * 60);

        b.x += b.vx * subDt;
        b.y += b.vy * subDt;
        b.angle += b.omega * subDt;

        // Left / Right Walls
        if (b.x - b.r < WALL_L) {
          var impactL = Math.abs(b.vx);
          b.x = WALL_L + b.r;
          b.vx = Math.abs(b.vx) * RESTITUTION;
          if (impactL > 110) {
            applySquash(b, 1, 0, impactL / 1000);
            sfxBounce(impactL / 700);
          }
        } else if (b.x + b.r > WALL_R) {
          var impactR = Math.abs(b.vx);
          b.x = WALL_R - b.r;
          b.vx = -Math.abs(b.vx) * RESTITUTION;
          if (impactR > 110) {
            applySquash(b, -1, 0, impactR / 1000);
            sfxBounce(impactR / 700);
          }
        }

        // Floor
        if (b.y + b.r > FLOOR_Y) {
          var impactF = Math.abs(b.vy);
          b.y = FLOOR_Y - b.r;
          if (b.vy > 0) {
            b.vy = -b.vy * RESTITUTION;
            if (Math.abs(b.vy) < 18) b.vy = 0;
          }
          b.vx *= Math.pow(FLOOR_FRICTION, subDt * 60);
          b.omega = b.vx / Math.max(12, b.r);
          if (impactF > 130) {
            applySquash(b, 0, 1, impactF / 900);
            sfxBounce(impactF / 650);
          }
        }
      }

      // 2. Circle-Circle Collision + Merge Detection
      for (var iter = 0; iter < SOLVER_ITERS; iter++) {
        var len = bubbles.length;
        for (var i2 = 0; i2 < len; i2++) {
          var b1 = bubbles[i2];
          if (b1.merging) continue;

          for (var j2 = i2 + 1; j2 < len; j2++) {
            var b2 = bubbles[j2];
            if (b2.merging) continue;

            var dx = b2.x - b1.x;
            var dy = b2.y - b1.y;
            var minDist = b1.r + b2.r;
            var distSq = dx * dx + dy * dy;

            if (distSq < (minDist + 1.2) * (minDist + 1.2)) {
              // Same-level merge check (only once per substep)
              if (b1.level === b2.level && iter === 0) {
                b1.merging = true;
                b2.merging = true;
                hadMerge = true;
                var created = handleMergePair(b1, b2);
                if (created) newlyMerged.push(created);
                break;
              }

              if (distSq < minDist * minDist) {
                var dist = Math.sqrt(distSq);
                if (dist < 0.0001) {
                  dx = (Math.random() - 0.5) * 0.5;
                  dy = -1;
                  dist = Math.hypot(dx, dy);
                }
                var nx = dx / dist;
                var ny = dy / dist;
                var overlap = (minDist - dist) * 0.85;

                // Area-proportional mass (m = r^2)
                var m1 = b1.r * b1.r;
                var m2 = b2.r * b2.r;
                var invTotal = 1 / (m1 + m2);
                var w1 = m2 * invTotal;
                var w2 = m1 * invTotal;

                b1.x -= nx * overlap * w1;
                b1.y -= ny * overlap * w1;
                b2.x += nx * overlap * w2;
                b2.y += ny * overlap * w2;

                // Velocity impulse on first solver iteration
                if (iter === 0) {
                  var rvx = b2.vx - b1.vx;
                  var rvy = b2.vy - b1.vy;
                  var vn = rvx * nx + rvy * ny;

                  if (vn < 0) {
                    var jImp = -(1 + RESTITUTION) * vn;
                    b1.vx -= jImp * w1 * nx;
                    b1.vy -= jImp * w1 * ny;
                    b2.vx += jImp * w2 * nx;
                    b2.vy += jImp * w2 * ny;

                    // Tangential friction -> realistic Suika rolling
                    var tx = -ny;
                    var ty = nx;
                    var vt = rvx * tx + rvy * ty;
                    var friction = 0.16;
                    var jt = -vt * friction;
                    b1.vx -= jt * w1 * tx;
                    b1.vy -= jt * w1 * ty;
                    b2.vx += jt * w2 * tx;
                    b2.vy += jt * w2 * ty;
                    b1.omega += (jt * 0.6) / Math.max(12, b1.r);
                    b2.omega -= (jt * 0.6) / Math.max(12, b2.r);

                    var impactSpd = -vn;
                    if (impactSpd > 140) {
                      applySquash(b1, nx, ny, impactSpd / 1100);
                      applySquash(b2, -nx, -ny, impactSpd / 1100);
                      sfxBounce(impactSpd / 750);
                    }
                  }
                }
              }
            }
          }
        }

        // Enforce wall & floor positional constraints inside every solver iteration
        // so stacked bubbles can never be squeezed outside the bathtub bounds
        for (var cIdx = 0; cIdx < len; cIdx++) {
          var cb = bubbles[cIdx];
          if (cb.merging) continue;
          if (cb.x - cb.r < WALL_L) cb.x = WALL_L + cb.r;
          else if (cb.x + cb.r > WALL_R) cb.x = WALL_R - cb.r;
          if (cb.y + cb.r > FLOOR_Y) cb.y = FLOOR_Y - cb.r;
        }
      }

      if (hadMerge) {
        bubbles = bubbles.filter(function(b) { return !b.merging; }).concat(newlyMerged);
        newlyMerged = [];
        hadMerge = false;
      }
    }

    // 3. Update Squash & Stretch Springs + Pop-in + Blink + Micro-sleep
    for (var k = 0; k < bubbles.length; k++) {
      var bb = bubbles[k];
      // Harmonic spring back to (1, 1)
      var stiff = 230;
      var dampS = 14;
      var ax = (1 - bb.sx) * stiff - bb.svx * dampS;
      var ay = (1 - bb.sy) * stiff - bb.svy * dampS;
      bb.svx += ax * dt;
      bb.svy += ay * dt;
      bb.sx = Math.max(0.68, Math.min(1.38, bb.sx + bb.svx * dt));
      bb.sy = Math.max(0.68, Math.min(1.38, bb.sy + bb.svy * dt));

      // Spawn pop-in spring
      if (Math.abs(1 - bb.popScale) > 0.002 || Math.abs(bb.popVel) > 0.01) {
        var pa = (1 - bb.popScale) * 260 - bb.popVel * 16;
        bb.popVel += pa * dt;
        bb.popScale += bb.popVel * dt;
      } else {
        bb.popScale = 1;
        bb.popVel = 0;
      }

      // Cute occasional eye blink
      bb.blinkTimer -= dt;
      if (bb.blinkTimer <= 0) {
        if (bb.isBlinking) {
          bb.isBlinking = false;
          bb.blinkTimer = 2.2 + Math.random() * 4.0;
        } else {
          bb.isBlinking = true;
          bb.blinkTimer = 0.13;
        }
      }

      // Micro-sleep to stop resting stack jitter at any stack height
      if (bb.age > 0.35 && Math.abs(bb.vx) < 3.5 && Math.abs(bb.vy) < 3.5) {
        bb.vx *= 0.72;
        bb.vy *= 0.72;
      }
    }

    // 4. Danger Line Overflow Check (Endless Survival - NO 60s timer!)
    var isOverflowing = false;
    for (var d = 0; d < bubbles.length; d++) {
      var db = bubbles[d];
      if (db.age > 0.85 && (db.y - db.r) < DANGER_Y) {
        isOverflowing = true;
        break;
      }
    }

    if (isOverflowing) {
      dangerTimer += dt;
      if (dangerTimer > 0.3) {
        sfxDangerPulse();
      }
      if (dangerTimer >= DANGER_LIMIT) {
        state = 'gameover';
        sfxGameOver();
        postToHost({ type: 'haptic', event: 'danger' });
        postToHost({ type: 'gameOver', payload: getStats() });
        return;
      }
    } else {
      dangerTimer = Math.max(0, dangerTimer - dt * 1.8);
    }

    // Periodic lightweight HUD sync (every 200ms) for elapsed survival time & danger ratio
    hudSyncAccum += dt;
    if (hudSyncAccum >= 0.2) {
      hudSyncAccum = 0;
      emitHud();
    }

    updateVisualFx(dt);
  }

  function updateVisualFx(dt) {
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.vy += 420 * dt;
      p.vx *= 0.97;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.rotSpd * dt;
    }

    for (var r = rings.length - 1; r >= 0; r--) {
      var rg = rings[r];
      rg.life -= dt;
      if (rg.life <= 0) {
        rings.splice(r, 1);
        continue;
      }
      var prog = 1 - rg.life / rg.maxLife;
      rg.r = rg.r + (rg.maxR - rg.r) * Math.min(1, dt * 11);
      rg.alpha = 1 - prog;
    }

    for (var f = floatTexts.length - 1; f >= 0; f--) {
      var ft = floatTexts[f];
      ft.life -= dt;
      if (ft.life <= 0) {
        floatTexts.splice(f, 1);
        continue;
      }
      ft.y -= 44 * dt;
    }

    for (var a = 0; a < ambientBubbles.length; a++) {
      var ab = ambientBubbles[a];
      ab.y -= ab.speed * dt;
      if (ab.y + ab.r < 0) {
        ab.y = WORLD_H + ab.r;
        ab.x = Math.random() * WORLD_W;
      }
    }
  }

  // -----------------------------------------------------------------
  // Raycast Predicted Landing Y for Razor-Sharp Aim Guide
  // -----------------------------------------------------------------
  function computeDropLandingY(x, radius) {
    var landY = FLOOR_Y - radius;
    for (var i = 0; i < bubbles.length; i++) {
      var b = bubbles[i];
      var dx = x - b.x;
      var sumR = radius + b.r;
      if (Math.abs(dx) < sumR) {
        var dy = Math.sqrt(Math.max(0, sumR * sumR - dx * dx));
        var candidateY = b.y - dy;
        if (candidateY < landY && candidateY > DROP_Y) {
          landY = candidateY;
        }
      }
    }
    return landY;
  }

  // -----------------------------------------------------------------
  // Canvas2D Expressive Bubble Renderer (Glossy + Rotating Cute Face)
  // -----------------------------------------------------------------
  function drawBubble(x, y, radius, tier, angle, sx, sy, squashAngle, popScale, isBlinking, isWorried, alpha) {
    var r = radius * (popScale || 1);
    if (r < 2) return;

    ctx.save();
    if (alpha !== undefined && alpha < 1) ctx.globalAlpha = alpha;
    ctx.translate(x, y);

    // Apply collision-aligned jelly squash & stretch
    if (sx !== 1 || sy !== 1) {
      ctx.rotate(squashAngle || 0);
      ctx.scale(sx, sy);
      ctx.rotate(-(squashAngle || 0));
    }

    // Soft drop shadow
    ctx.beginPath();
    ctx.arc(0, r * 0.08, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(28, 25, 23, 0.08)';
    ctx.fill();

    // Main glossy sphere gradient
    var grad = ctx.createRadialGradient(-r * 0.32, -r * 0.34, r * 0.08, 0, 0, r);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.28, tier.highlight);
    grad.addColorStop(0.68, tier.color);
    grad.addColorStop(1, tier.stroke);

    ctx.beginPath();
    ctx.arc(0, 0, r - 0.8, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = r >= 40 ? 2.4 : 1.8;
    ctx.strokeStyle = tier.stroke;
    ctx.stroke();

    // Rim light on bottom-right
    ctx.beginPath();
    ctx.arc(0, 0, r - 3, Math.PI * 0.12, Math.PI * 0.44);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = Math.max(1.5, r * 0.06);
    ctx.lineCap = 'round';
    ctx.stroke();

    // Rotating face & crown
    ctx.save();
    ctx.rotate(angle || 0);

    // Lv.7~9 Mini Golden Crown
    if (tier.level >= 7) {
      var cw = r * 0.46;
      var ch = r * 0.25;
      var cy = -r * 0.56;
      ctx.beginPath();
      ctx.moveTo(-cw * 0.5, cy);
      ctx.lineTo(-cw * 0.38, cy - ch);
      ctx.lineTo(-cw * 0.12, cy - ch * 0.45);
      ctx.lineTo(0, cy - ch * 1.18);
      ctx.lineTo(cw * 0.12, cy - ch * 0.45);
      ctx.lineTo(cw * 0.38, cy - ch);
      ctx.lineTo(cw * 0.5, cy);
      ctx.closePath();
      ctx.fillStyle = tier.level === 9 ? '#FEF08A' : '#FDE047';
      ctx.fill();
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    // Cute Rosy Cheeks
    var cheekX = r * 0.42;
    var cheekY = r * 0.12;
    ctx.fillStyle = 'rgba(255, 107, 71, 0.34)';
    ctx.beginPath();
    ctx.ellipse(-cheekX, cheekY, r * 0.12, r * 0.075, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cheekX, cheekY, r * 0.12, r * 0.075, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    var eyeX = r * 0.26;
    var eyeY = -r * 0.04;
    var eyeR = Math.max(1.8, r * 0.092);
    ctx.strokeStyle = '#1C1917';
    ctx.fillStyle = '#1C1917';
    ctx.lineWidth = Math.max(1.5, r * 0.065);
    ctx.lineCap = 'round';

    if (isBlinking) {
      ctx.beginPath();
      ctx.moveTo(-eyeX - eyeR, eyeY);
      ctx.lineTo(-eyeX + eyeR, eyeY);
      ctx.moveTo(eyeX - eyeR, eyeY);
      ctx.lineTo(eyeX + eyeR, eyeY);
      ctx.stroke();
    } else if (tier.level === 3 || tier.level === 4) {
      // Happy crescent eyes ^ ^
      ctx.beginPath();
      ctx.arc(-eyeX, eyeY + eyeR * 0.4, eyeR * 1.15, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(eyeX, eyeY + eyeR * 0.4, eyeR * 1.15, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    } else {
      // Sparkling round eyes
      var er = isWorried ? eyeR * 1.25 : eyeR;
      ctx.beginPath();
      ctx.arc(-eyeX, eyeY, er, 0, Math.PI * 2);
      ctx.arc(eyeX, eyeY, er, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-eyeX - er * 0.3, eyeY - er * 0.3, er * 0.38, 0, Math.PI * 2);
      ctx.arc(eyeX - er * 0.3, eyeY - er * 0.3, er * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mouth
    ctx.beginPath();
    if (isWorried) {
      ctx.arc(0, r * 0.22, r * 0.09, 0, Math.PI * 2);
      ctx.fillStyle = '#1C1917';
      ctx.fill();
    } else if (tier.level >= 7) {
      // Big joyful open smile
      ctx.arc(0, r * 0.14, r * 0.16, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.closePath();
      ctx.fillStyle = '#FF6B47';
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.arc(0, r * 0.12, r * 0.12, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }

    ctx.restore();

    // Fixed top-left glass specular highlight (light source stays fixed!)
    ctx.save();
    ctx.translate(-r * 0.30, -r * 0.40);
    ctx.rotate(-0.48);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.24, r * 0.11, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(-r * 0.48, -r * 0.18, Math.max(1.2, r * 0.055), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fill();

    ctx.restore();
  }

  function drawStar(x, y, r, rot, color, alpha) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (var i = 0; i < 4; i++) {
      var a = (Math.PI / 2) * i;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(a + Math.PI / 4) * r * 0.38, Math.sin(a + Math.PI / 4) * r * 0.38);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // -----------------------------------------------------------------
  // Main Render Frame
  // -----------------------------------------------------------------
  function render() {
    var cw = canvas.width / dpr;
    var ch = canvas.height / dpr;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Warm Cozy Living background (#FAF8F3)
    var bgGrad = ctx.createLinearGradient(0, 0, 0, ch);
    bgGrad.addColorStop(0, '#FAF8F3');
    bgGrad.addColorStop(1, '#F3ECE0');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cw, ch);

    // Apply world viewport transform + micro screen shake
    var sx = shakeMag > 0 ? (Math.random() - 0.5) * shakeMag * 1.4 : 0;
    var sy = shakeMag > 0 ? (Math.random() - 0.5) * shakeMag * 1.4 : 0;
    ctx.translate(viewOffsetX + sx, viewOffsetY + sy);
    ctx.scale(viewScale, viewScale);

    // Ambient floating background bokeh
    for (var a = 0; a < ambientBubbles.length; a++) {
      var ab = ambientBubbles[a];
      ctx.beginPath();
      ctx.arc(ab.x, ab.y, ab.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 107, 71, ' + ab.alpha + ')';
      ctx.fill();
    }

    // Bathtub Glass Container
    drawRoundedRect(WALL_L - 4, TUB_TOP, (WALL_R - WALL_L) + 8, (FLOOR_Y - TUB_TOP) + 6, 20);
    var tubGrad = ctx.createLinearGradient(0, TUB_TOP, 0, FLOOR_Y);
    tubGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
    tubGrad.addColorStop(0.75, 'rgba(255, 253, 249, 0.90)');
    tubGrad.addColorStop(1, 'rgba(255, 245, 242, 0.96)');
    ctx.fillStyle = tubGrad;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = dangerTimer > 0.2 ? 'rgba(239, 68, 68, 0.75)' : '#E8DDD0';
    ctx.stroke();

    // Subtle warm water wave at floor
    ctx.save();
    drawRoundedRect(WALL_L, TUB_TOP + 2, WALL_R - WALL_L, FLOOR_Y - TUB_TOP, 18);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 107, 71, 0.06)';
    ctx.fillRect(WALL_L, FLOOR_Y - 26, WALL_R - WALL_L, 28);

    // Danger Red Vignette when overflowing
    if (dangerTimer > 0.15) {
      var pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.012);
      var vigAlpha = Math.min(0.28, (dangerTimer / DANGER_LIMIT) * 0.25) * (0.65 + 0.35 * pulse);
      var dGrad = ctx.createLinearGradient(0, TUB_TOP, 0, DANGER_Y + 60);
      dGrad.addColorStop(0, 'rgba(239, 68, 68, ' + vigAlpha + ')');
      dGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = dGrad;
      ctx.fillRect(WALL_L, TUB_TOP, WALL_R - WALL_L, 110);
    }
    ctx.restore();

    // Danger Line
    var dangerActive = dangerTimer > 0.15;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([7, 6]);
    ctx.moveTo(WALL_L + 4, DANGER_Y);
    ctx.lineTo(WALL_R - 4, DANGER_Y);
    ctx.lineWidth = dangerActive ? 2.4 : 1.5;
    ctx.strokeStyle = dangerActive ? '#EF4444' : 'rgba(239, 68, 68, 0.32)';
    ctx.stroke();
    ctx.setLineDash([]);

    if (dangerActive) {
      var rem = Math.max(0, DANGER_LIMIT - dangerTimer).toFixed(1);
      drawRoundedRect(WORLD_W / 2 - 48, DANGER_Y - 12, 96, 22, 11);
      ctx.fillStyle = '#EF4444';
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 11px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('위험! ' + rem + '초', WORLD_W / 2, DANGER_Y - 1);
    }
    ctx.restore();

    // Aim Guide & Held Dropper Bubble
    if (state === 'playing' && dropCooldown <= 0) {
      var dropTier = TIERS[currentLevel - 1];
      var clampedAim = clampAimX(aimX, currentLevel);
      var landY = computeDropLandingY(clampedAim, dropTier.radius);

      // Dashed vertical laser guide (only when there is vertical space below held bubble)
      ctx.save();
      if (landY - dropTier.radius > DROP_Y + dropTier.radius + 4) {
        ctx.beginPath();
        ctx.setLineDash([5, 5]);
        ctx.moveTo(clampedAim, DROP_Y + dropTier.radius);
        ctx.lineTo(clampedAim, landY - dropTier.radius);
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255, 107, 71, 0.42)';
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Ghost landing target ring
      ctx.beginPath();
      ctx.arc(clampedAim, landY, dropTier.radius * 0.92, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 107, 71, 0.28)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      // Held Bubble
      drawBubble(clampedAim, DROP_Y, dropTier.radius, dropTier, 0, 1, 1, 0, dropperPopScale, false, false, 1);
    }

    // Active Physics Bubbles
    for (var i = 0; i < bubbles.length; i++) {
      var b = bubbles[i];
      var tier = TIERS[b.level - 1];
      var worried = dangerTimer > 0.2 && (b.y - b.r < DANGER_Y + 35);
      drawBubble(b.x, b.y, b.r, tier, b.angle, b.sx, b.sy, b.squashAngle, b.popScale, b.isBlinking, worried, 1);
    }

    // Shockwave Rings
    for (var r = 0; r < rings.length; r++) {
      var rg = rings[r];
      ctx.save();
      ctx.globalAlpha = Math.max(0, (rg.life / rg.maxLife) * 0.75);
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.lineWidth = 3.5 * (rg.life / rg.maxLife);
      ctx.strokeStyle = rg.color;
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (var p = 0; p < particles.length; p++) {
      var pt = particles[p];
      var pa = Math.max(0, pt.life / pt.maxLife);
      if (pt.star) {
        drawStar(pt.x, pt.y, pt.r, pt.rot, pt.color, pa);
      } else {
        ctx.save();
        ctx.globalAlpha = pa;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fillStyle = pt.color;
        ctx.fill();
        ctx.restore();
      }
    }

    // Floating Combo / Score Popups
    for (var f = 0; f < floatTexts.length; f++) {
      var ft = floatTexts[f];
      var progress = 1 - ft.life / ft.maxLife;
      var pop = progress < 0.18 ? (0.7 + (progress / 0.18) * 0.45) : (1.15 - (progress - 0.18) * 0.2);
      ctx.save();
      ctx.globalAlpha = Math.min(1, ft.life / 0.35);
      ctx.translate(ft.x, ft.y);
      ctx.scale(ft.scale * pop, ft.scale * pop);
      ctx.font = '900 15px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }

    // Celebratory Banner (Rescue / Lv.7+ / Super Pop)
    if (bannerTimer > 0 && bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, bannerTimer / 0.35);
      drawRoundedRect(WORLD_W / 2 - 125, TUB_TOP + 12, 250, 32, 16);
      ctx.fillStyle = bannerColor;
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 13px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bannerText, WORLD_W / 2, TUB_TOP + 28);
      ctx.restore();
    }

    // Bottom 9-Tier Evolution Roadmap Strip
    var stripY = 514;
    var startX = 32;
    var stepX = (WORLD_W - 64) / 8;
    for (var t = 0; t < TIERS.length; t++) {
      var tr = TIERS[t];
      var cx = startX + t * stepX;
      var unlocked = tr.level <= highestLevel;
      var miniR = 8 + t * 0.65;
      if (t < TIERS.length - 1) {
        ctx.beginPath();
        ctx.moveTo(cx + miniR + 2, stripY);
        ctx.lineTo(cx + stepX - miniR - 3, stripY);
        ctx.strokeStyle = unlocked ? 'rgba(255, 107, 71, 0.45)' : '#E5DDD0';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.save();
      ctx.globalAlpha = unlocked ? 1 : 0.35;
      ctx.beginPath();
      ctx.arc(cx, stripY, miniR, 0, Math.PI * 2);
      ctx.fillStyle = tr.color;
      ctx.fill();
      ctx.lineWidth = tr.level === highestLevel ? 2.2 : 1.2;
      ctx.strokeStyle = tr.level === highestLevel ? '#FF6B47' : tr.stroke;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  // -----------------------------------------------------------------
  // Pointer / Touch / Keyboard Controls
  // -----------------------------------------------------------------
  function handlePointerDown(clientX) {
    unlockAudio();
    if (state !== 'playing') return;
    isPointerDown = true;
    targetAimX = clampAimX(screenToWorldX(clientX), currentLevel);
  }

  function handlePointerMove(clientX) {
    if (state !== 'playing') return;
    targetAimX = clampAimX(screenToWorldX(clientX), currentLevel);
  }

  function handlePointerUp() {
    if (!isPointerDown || state !== 'playing') return;
    isPointerDown = false;
    dropBubble();
  }

  canvas.addEventListener('touchstart', function() {
    unlockAudio();
  }, { passive: true });

  canvas.addEventListener('pointerdown', function(e) {
    if (e.preventDefault) e.preventDefault();
    if (canvas.setPointerCapture && e.pointerId !== undefined) {
      try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    }
    handlePointerDown(e.clientX);
  }, { passive: false });

  canvas.addEventListener('pointermove', function(e) {
    if (e.preventDefault) e.preventDefault();
    if (isPointerDown || e.pointerType === 'mouse') {
      handlePointerMove(e.clientX);
    }
  }, { passive: false });

  canvas.addEventListener('pointerup', function(e) {
    if (e.preventDefault) e.preventDefault();
    handlePointerUp();
  }, { passive: false });

  canvas.addEventListener('pointercancel', function() {
    isPointerDown = false;
  });

  window.addEventListener('keydown', function(e) {
    if (state !== 'playing') return;
    if (e.key === 'ArrowLeft' || e.key === 'a') {
      targetAimX = clampAimX(targetAimX - 22, currentLevel);
    } else if (e.key === 'ArrowRight' || e.key === 'd') {
      targetAimX = clampAimX(targetAimX + 22, currentLevel);
    } else if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter') {
      if (e.preventDefault) e.preventDefault();
      dropBubble();
    }
  });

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
    } else if (cmd.type === 'useRescue') {
      useRescueItem();
    } else if (cmd.type === 'pause') {
      if (state === 'playing') state = 'paused';
    } else if (cmd.type === 'resume') {
      if (state === 'paused') state = 'playing';
    }
  }

  window.__BUBBLE_CMD__ = handleCommand;
  window.addEventListener('message', function(e) {
    try {
      var data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      handleCommand(data);
    } catch (_) {}
  });

  // Expose minimal debug/test hook for automated verification
  window.__BUBBLE_TEST_API__ = {
    startGame: startGame,
    dropBubble: dropBubble,
    useRescueItem: useRescueItem,
    stepPhysics: stepPhysics,
    render: render,
    getStats: getStats,
    getState: function() { return state; },
    getBubbles: function() { return bubbles; },
    setAimX: function(x) { aimX = x; targetAimX = x; },
    setCurrentLevel: function(lv) { currentLevel = lv; dropCooldown = 0; },
    spawnBubbleForTest: function(lv, x, y) {
      var b = createBubble(lv, x, y, 0, 0, false);
      b.age = 2.0;
      bubbles.push(b);
      return b;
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
 * 완전한 독립 HTML5 Canvas2D 게임 문서 생성
 */
export function buildBubbleMergeHtml(initialMuted: boolean = false): string {
  const script = buildBubbleMergeScript(initialMuted);
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
<title>FamLink Bubble Merge</title>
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
    cursor: pointer;
  }
</style>
</head>
<body>
<canvas id="gameCanvas"></canvas>
<script>${script}</script>
</body>
</html>`;
}
