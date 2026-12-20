import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

function loadTsModule(relPath, mocks = {}) {
  const fullPath = path.resolve(process.cwd(), relPath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (mocks[specifier]) return mocks[specifier];
    return require(specifier);
  };
  vm.runInNewContext(transpiled, { exports: mod.exports, module: mod, require: localRequire });
  return mod.exports;
}

const configMod = loadTsModule('components/minigames/fruitSliceConfig.ts');
const engineHtmlMod = loadTsModule('components/minigames/fruitSliceEngineHtml.ts', {
  './fruitSliceConfig': configMod,
});

const {
  NORMAL_FRUITS,
  calculateFruitSliceRewardExp,
  getFruitSliceGrade,
  formatSliceTime,
} = configMod;
const { buildFruitSliceScript, buildFruitSliceHtml } = engineHtmlMod;

function createMockCanvasEnv(initialMuted = false) {
  const hostMessages = [];
  const audioEvents = { oscillators: 0, unlockBuffers: 0, sfxBuffers: 0, resumed: 0 };
  const listeners = {};
  let fakeNow = 1000;

  const drawnLines = [];
  let lastMoveTo = null;
  const mockCtx = {
    save() {},
    restore() {},
    scale() {},
    translate() {},
    rotate() {},
    beginPath() {},
    closePath() {},
    moveTo(x, y) {
      lastMoveTo = { x, y };
    },
    lineTo(x, y) {
      if (lastMoveTo) {
        drawnLines.push({ x1: lastMoveTo.x, y1: lastMoveTo.y, x2: x, y2: y });
      }
      lastMoveTo = { x, y };
    },
    quadraticCurveTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    fill() {},
    stroke() {},
    fillRect() {},
    strokeRect() {},
    clip() {},
    setLineDash() {},
    strokeText() {},
    fillText() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
  };

  const mockCanvas = {
    width: 390,
    height: 620,
    style: {},
    getContext() {
      return mockCtx;
    },
    addEventListener(evt, fn) {
      listeners['canvas:' + evt] = fn;
    },
    setPointerCapture() {},
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 390, height: 620 };
    },
  };

  class MockAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.destination = {};
    }
    resume() {
      audioEvents.resumed += 1;
      return Promise.resolve();
    }
    createOscillator() {
      audioEvents.oscillators += 1;
      return {
        type: 'sine',
        frequency: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
        start() {},
        stop() {},
      };
    }
    createGain() {
      return {
        gain: {
          value: 0,
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    }
    createBuffer(ch, len) {
      if (len === 1) {
        audioEvents.unlockBuffers += 1;
      } else {
        audioEvents.sfxBuffers += 1;
      }
      return {
        getChannelData() {
          return new Float32Array(len);
        },
      };
    }
    createBufferSource() {
      return {
        buffer: null,
        connect() {},
        start() {},
      };
    }
    createBiquadFilter() {
      return {
        type: 'bandpass',
        frequency: {
          value: 1000,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        Q: { value: 1 },
        connect() {},
      };
    }
  }

  const sandbox = {
    Math,
    JSON,
    Number,
    String,
    Array,
    Object,
    Float32Array,
    performance: {
      now: () => fakeNow,
    },
    requestAnimationFrame: () => 1,
    document: {
      getElementById: (id) => (id === 'gameCanvas' ? mockCanvas : null),
    },
    window: {
      innerWidth: 390,
      innerHeight: 620,
      devicePixelRatio: 2,
      AudioContext: MockAudioContext,
      ReactNativeWebView: {
        postMessage(str) {
          hostMessages.push(JSON.parse(str));
        },
      },
      addEventListener(evt, fn) {
        listeners['window:' + evt] = fn;
      },
    },
  };
  sandbox.window.window = sandbox.window;

  const script = buildFruitSliceScript(initialMuted);
  vm.runInNewContext(script, sandbox, { filename: 'fruitSliceEngine.js' });

  const api = sandbox.window.__FRUIT_SLICE_TEST_API__;
  const sendCmd = (cmd) => sandbox.window.__FRUIT_SLICE_CMD__(cmd);
  const stepSeconds = (seconds, fps = 60) => {
    const dt = 1 / fps;
    const steps = Math.round(seconds * fps);
    for (let i = 0; i < steps; i++) {
      fakeNow += dt * 1000;
      api.stepPhysics(dt);
    }
  };

  const advanceNow = (ms) => {
    fakeNow += ms;
  };

  return { api, sendCmd, stepSeconds, advanceNow, hostMessages, audioEvents, listeners, drawnLines };
}

test('HTML document builds cleanly with canvas and command bridge', () => {
  const html = buildFruitSliceHtml(false);
  assert.ok(html.includes('<canvas id="gameCanvas"></canvas>'));
  assert.ok(html.includes('window.__FRUIT_SLICE_CMD__'));
});

test('Engine boots, posts ready, and supports endless 3-heart survival > 90s without 60s timer', () => {
  const { api, hostMessages, stepSeconds } = createMockCanvasEnv(false);
  assert.ok(hostMessages.some((m) => m.type === 'ready'));

  api.startGame();
  assert.equal(api.getState(), 'playing');
  assert.equal(api.getStats().lives, 3);

  // Continuously slice spawned non-bomb fruits every 0.1s so player survives past 90 seconds
  for (let tick = 0; tick < 950; tick++) {
    stepSeconds(0.1, 30);
    const active = api.getFruits().slice();
    const bombs = active.filter((f) => f.isBomb);
    const isSafeFromAllBombs = (x, y) =>
      bombs.every((b) => Math.hypot(b.x - x, b.y - y) > b.r + 14);
    for (const f of active) {
      if (!f.isBomb && f.y < 510) {
        if (isSafeFromAllBombs(f.x, f.y)) {
          api.performSwipe(f.x - 3, f.y - 2, f.x + 3, f.y + 2);
        } else {
          // Try 8 points around the fruit's outer rim to find one safely clear of ALL bombs
          for (let k = 0; k < 8; k++) {
            const ang = (Math.PI * 2 * k) / 8;
            const sx = f.x + Math.cos(ang) * f.r * 0.9;
            const sy = f.y + Math.sin(ang) * f.r * 0.9;
            if (isSafeFromAllBombs(sx, sy)) {
              api.performSwipe(sx - 2, sy - 2, sx + 2, sy + 2);
              break;
            }
          }
        }
      }
    }
  }

  assert.equal(api.getState(), 'playing', 'Game must NOT end at 30s or 60s in survival mode');
  assert.ok(api.getStats().survivedSec >= 90);
  api.render();
});

test('Blade collision splits fruit along exact cut angle, spawns rotating halves and fading juice splatter', () => {
  const { api, stepSeconds } = createMockCanvasEnv(false);
  api.startGame();

  // Spawn a watermelon right in the middle
  api.spawnFruitForTest('watermelon', 180, 260, 0, 0);

  // Swipe far away -> should NOT slice
  api.performSwipe(10, 10, 60, 40);
  assert.equal(api.getFruits().length, 1);

  // Diagonal 45-degree swipe straight through the watermelon
  const x1 = 120;
  const y1 = 200;
  const x2 = 240;
  const y2 = 320;
  const expectedAngle = Math.atan2(y2 - y1, x2 - x1);
  api.performSwipe(x1, y1, x2, y2);

  assert.equal(api.getFruits().length, 0, 'Watermelon should be sliced');
  assert.equal(api.getStats().score, 20);
  assert.equal(api.getStats().slicedCount, 1);

  // Verify 2 halves split along exact cutAngle with opposite spins & perpendicular separation
  const halves = api.getHalves();
  assert.equal(halves.length, 2);
  assert.ok(Math.abs(halves[0].cutAngle - expectedAngle) < 0.001);
  assert.ok(Math.abs(halves[1].cutAngle - expectedAngle) < 0.001);
  assert.ok(halves[0].omega * halves[1].omega < 0, 'Halves must spin in opposite directions');
  assert.notEqual(halves[0].side, halves[1].side);

  // Verify persistent juice splatter created and fades out after ~5.8s
  assert.equal(api.getSplatters().length, 1);
  const initialSplatterLife = api.getSplatters()[0].life;
  assert.ok(api.getBladePoints().length >= 2, 'Blade trail points should be recorded');

  // Step 6.2s while keeping game alive (clear waves without creating extra splatters)
  for (let i = 0; i < 31; i++) {
    stepSeconds(0.2, 30);
    api.getFruits().length = 0;
  }
  assert.ok(initialSplatterLife > 5.0);
  assert.equal(api.getSplatters().length, 0, 'Juice splatter must gradually fade away');
});

test('Single-swipe 3+ simultaneous slice triggers MULTI COMBO, slow-motion, screen shake, and combo haptic', () => {
  const { api, hostMessages, stepSeconds } = createMockCanvasEnv(false);
  api.startGame();

  // Line up 4 fruits horizontally
  api.spawnFruitForTest('apple', 80, 260, 0, 0);
  api.spawnFruitForTest('orange', 150, 260, 0, 0);
  api.spawnFruitForTest('kiwi', 220, 260, 0, 0);
  api.spawnFruitForTest('strawberry', 290, 260, 0, 0);

  // Slice all 4 in a single swipe
  api.beginSwipe(40, 260);
  api.moveSwipe(180, 260);
  api.moveSwipe(330, 260);
  api.endSwipe();

  const stats = api.getStats();
  assert.equal(stats.slicedCount, 4);
  assert.equal(stats.maxCombo, 4);
  // Base points (15+15+20+25 = 75) + 4x multi-combo bonus (>= 120)
  assert.ok(stats.score >= 195, `Expected multi-combo bonus score >= 195, got ${stats.score}`);
  assert.ok(api.getTimeScale() < 0.5, '3+ multi-combo must trigger brief slow-motion');
  assert.ok(api.getShakeMag() > 8, '3+ multi-combo must trigger screen shake');
  assert.ok(hostMessages.some((m) => m.type === 'haptic' && m.event === 'combo'));

  // Slow-motion recovers after ~0.4s
  stepSeconds(0.5, 60);
  assert.equal(api.getTimeScale(), 1.0);
});

test('3-Heart survival deducts hearts on missed normal fruits and bomb hits, ending at 0 hearts', () => {
  const { api, hostMessages, stepSeconds } = createMockCanvasEnv(false);
  api.startGame();

  // 1. Missing a bomb must NOT deduct a heart
  api.spawnFruitForTest('bomb', 180, 520, 0, 260);
  stepSeconds(0.5, 60);
  assert.equal(api.getStats().lives, 3, 'Missing a bomb must not lose a heart');

  // 2. Missing a regular fruit deducts 1 heart (3 -> 2)
  api.spawnFruitForTest('apple', 180, 520, 0, 260);
  stepSeconds(0.5, 60);
  assert.equal(api.getStats().lives, 2);
  assert.equal(api.getStats().missedCount, 1);

  // 3. Slicing a bomb deducts 1 heart (2 -> 1) + heavy shake + danger haptic
  api.spawnFruitForTest('bomb', 180, 280, 0, 0);
  api.performSwipe(130, 280, 230, 280);
  assert.equal(api.getStats().lives, 1);
  assert.equal(api.getStats().bombHits, 1);
  assert.ok(api.getShakeMag() >= 15);
  assert.ok(hostMessages.some((m) => m.type === 'haptic' && m.event === 'danger'));

  // 4. Slicing another bomb deducts last heart (1 -> 0) -> Game Over!
  api.spawnFruitForTest('bomb', 180, 280, 0, 0);
  api.performSwipe(130, 280, 230, 280);
  assert.equal(api.getStats().lives, 0);
  assert.equal(api.getState(), 'gameover');
  assert.ok(hostMessages.some((m) => m.type === 'gameOver'));
});

test('Golden fruit activates 5s Fever (2x score + fruit waterfall with zero bombs and no miss penalty)', () => {
  const { api, stepSeconds } = createMockCanvasEnv(false);
  api.startGame();

  api.spawnFruitForTest('golden', 180, 260, 0, 0);
  api.performSwipe(120, 260, 240, 260);

  let stats = api.getStats();
  assert.equal(stats.goldenCount, 1);
  assert.equal(stats.feverRemaining, 5.0);
  const scoreAfterGolden = stats.score;

  // Slice a regular 20pt watermelon during fever -> must award 40pts (2x)
  api.spawnFruitForTest('watermelon', 180, 260, 0, 0);
  api.performSwipe(120, 260, 240, 260);
  assert.equal(api.getStats().score, scoreAfterGolden + 40, 'Fever must double fruit score');

  // Step 1.5s during fever -> waterfall spawns bonus fruits with ZERO bombs
  stepSeconds(1.5, 60);
  const feverFruits = api.getFruits();
  assert.ok(feverFruits.length >= 2, 'Fever waterfall should spawn multiple bonus fruits');
  assert.ok(feverFruits.every((f) => !f.isBomb), 'Fever waterfall must never spawn bombs');
  assert.ok(feverFruits.every((f) => f.noMissPenalty), 'Fever bonus fruits must not penalize lives');

  // Letting fever waterfall fruits fall off screen must NOT cost lives
  stepSeconds(4.2, 60);
  assert.equal(api.getStats().feverRemaining, 0);
  assert.equal(api.getStats().lives, 3, 'Missing fever waterfall fruits must not deduct hearts');
});

test('Ice fruit activates 4s Freeze slow-motion (0.45x timeScale) and expires cleanly', () => {
  const { api, stepSeconds } = createMockCanvasEnv(false);
  api.startGame();

  api.spawnFruitForTest('ice', 180, 260, 0, 0);
  api.performSwipe(120, 260, 240, 260);

  assert.equal(api.getStats().iceCount, 1);
  assert.equal(api.getStats().freezeRemaining, 4.0);
  assert.equal(api.getTimeScale(), 0.45);

  stepSeconds(2.0, 60);
  assert.ok(api.getStats().freezeRemaining > 1.8 && api.getStats().freezeRemaining < 2.2);
  assert.equal(api.getTimeScale(), 0.45);

  stepSeconds(2.2, 60);
  assert.equal(api.getStats().freezeRemaining, 0);
  assert.equal(api.getTimeScale(), 1.0);
});

test('Wave speed accelerates smoothly as score increases', () => {
  const { api } = createMockCanvasEnv(false);
  const low = api.getWaveParams(0);
  const mid = api.getWaveParams(540);
  const high = api.getWaveParams(1440);

  assert.ok(mid.waveLevel > low.waveLevel);
  assert.ok(high.waveLevel > mid.waveLevel);
  assert.ok(mid.interval < low.interval, 'Spawn interval must get faster at higher scores');
  assert.ok(high.interval <= mid.interval);
  assert.ok(high.maxBatch > low.maxBatch, 'Batch size must grow at higher scores');
  assert.ok(high.bombChance > low.bombChance && high.bombChance <= 0.24);
});

test('iOS touchstart unlocks Web Audio once without leaking silent buffers; mute silences SFX', () => {
  const { api, sendCmd, audioEvents, listeners } = createMockCanvasEnv(false);
  api.startGame();

  assert.equal(typeof listeners['canvas:touchstart'], 'function', 'touchstart unlock listener required for iOS WKWebView');
  listeners['canvas:touchstart']();
  assert.equal(audioEvents.unlockBuffers, 1, 'First touchstart should create exactly 1 silent unlock buffer');

  // Multiple swipes & slices while AudioContext is running must NOT allocate more silent unlock buffers
  for (let i = 0; i < 3; i++) {
    api.spawnFruitForTest('apple', 180, 260, 0, 0);
    api.performSwipe(100, 260, 260, 260);
  }
  assert.equal(audioEvents.unlockBuffers, 1, 'Running AudioContext must not leak silent unlock buffers');
  assert.ok(audioEvents.oscillators >= 3, 'Slices should synthesize Web Audio SFX');

  // Mute silences all oscillators and SFX buffers
  const oscBeforeMute = audioEvents.oscillators;
  const sfxBufBeforeMute = audioEvents.sfxBuffers;
  sendCmd({ type: 'setMuted', muted: true });
  api.spawnFruitForTest('watermelon', 180, 260, 0, 0);
  api.performSwipe(100, 260, 260, 260);
  assert.equal(audioEvents.oscillators, oscBeforeMute, 'Muted engine must not create oscillators');
  assert.equal(audioEvents.sfxBuffers, sfxBufBeforeMute, 'Muted engine must not create SFX buffers');
});

test('Reward EXP, grade, and time formatting helpers handle boundary values', () => {
  assert.equal(NORMAL_FRUITS.length, 6);
  assert.equal(calculateFruitSliceRewardExp(2000, 6, 80, false), 0, 'Practice mode always gives 0 EXP');
  assert.equal(calculateFruitSliceRewardExp(0, 0, 0, true), 15, 'Minimum reward EXP is 15');
  assert.equal(calculateFruitSliceRewardExp(99999, 12, 300, true), 50, 'Maximum reward EXP is capped at 50');

  assert.equal(getFruitSliceGrade(0, 0).grade, 'C');
  assert.equal(getFruitSliceGrade(300, 2).grade, 'B');
  assert.equal(getFruitSliceGrade(700, 3).grade, 'A');
  assert.equal(getFruitSliceGrade(1300, 5).grade, 'S');
  assert.equal(getFruitSliceGrade(400, 6).grade, 'S');

  assert.equal(formatSliceTime(0), '00:00');
  assert.equal(formatSliceTime(-10), '00:00');
  assert.equal(formatSliceTime(75), '01:15');
});

test('High-polling pointermove accumulates sub-2.5px increments and slices fruit cleanly', () => {
  const { api, listeners, advanceNow } = createMockCanvasEnv(false);
  api.startGame();

  // Place watermelon near center of world (180, 260)
  // With viewport 390x620 and world 360x560, viewScale = min(378/360, 608/560) = 1.05,
  // viewOffsetX = (390 - 378)/2 = 6, viewOffsetY = (620 - 588)/2 = 16
  api.spawnFruitForTest('watermelon', 180, 260, 0, 0);

  const toClient = (wx, wy) => ({ clientX: 6 + wx * 1.05, clientY: 16 + wy * 1.05, pointerId: 1 });
  listeners['canvas:pointerdown'](toClient(120, 260));

  // Simulate 125Hz mouse moving 1.5 world px per 8ms event (below 2.5px threshold per event!)
  for (let x = 121.5; x <= 240; x += 1.5) {
    advanceNow(8);
    listeners['canvas:pointermove'](toClient(x, 260));
  }
  listeners['canvas:pointerup'](toClient(240, 260));

  assert.equal(api.getFruits().length, 0, 'Fruit must be sliced even when each pointermove is < 2.5px');
  assert.equal(api.getStats().slicedCount, 1);
  assert.ok(api.getBladePoints().length >= 5, 'Blade trail points must be accumulated across high-polling moves');
});

test('Separate swipes within 160ms do not bridge a phantom blade trail between disconnected strokes', () => {
  const { api, drawnLines } = createMockCanvasEnv(false);
  api.startGame();

  // Swipe 1 at top-left, then immediately Swipe 2 at bottom-right (within BLADE_POINT_LIFE = 0.16s)
  api.performSwipe(30, 60, 80, 90);
  api.performSwipe(280, 460, 330, 490);

  const points = api.getBladePoints();
  assert.ok(points.length >= 4);
  const strokeIds = new Set(points.map((p) => p.strokeId));
  assert.equal(strokeIds.size, 2, 'Distinct swipes must carry distinct strokeIds');

  drawnLines.length = 0;
  api.render();

  // No drawn segment should jump from (80, 90) to (280, 460)
  const phantomBridge = drawnLines.find(
    (l) => Math.hypot(l.x1 - 80, l.y1 - 90) < 1 && Math.hypot(l.x2 - 280, l.y2 - 460) < 1
  );
  assert.equal(phantomBridge, undefined, 'drawBladeTrail must NOT connect separate strokes');
});

test('Secondary multi-touch pointer does not teleport swipe into a bomb or cancel primary stroke', () => {
  const { api, listeners, advanceNow } = createMockCanvasEnv(false);
  api.startGame();

  // Bomb in the center between left swipe and right accidental touch
  api.spawnFruitForTest('bomb', 180, 260, 0, 0);
  // Fruit on the left side
  api.spawnFruitForTest('apple', 70, 260, 0, 0);

  const toClient = (wx, wy, pointerId) => ({ clientX: 6 + wx * 1.05, clientY: 16 + wy * 1.05, pointerId });

  // Finger 1 starts swiping on the left
  listeners['canvas:pointerdown'](toClient(40, 220, 1));
  // Finger 2 accidentally touches on the far right (across the bomb!) and lifts
  advanceNow(10);
  listeners['canvas:pointerdown'](toClient(320, 260, 2));
  advanceNow(10);
  listeners['canvas:pointerup'](toClient(320, 260, 2));
  // Finger 1 continues swiping down through the apple on the left
  advanceNow(16);
  listeners['canvas:pointermove'](toClient(70, 260, 1));
  advanceNow(16);
  listeners['canvas:pointermove'](toClient(90, 300, 1));
  listeners['canvas:pointerup'](toClient(90, 300, 1));

  assert.equal(api.getStats().bombHits, 0, 'Secondary touch must NOT teleport primary swipe through bomb');
  assert.equal(api.getStats().lives, 3);
  assert.equal(api.getStats().slicedCount, 1, 'Primary finger swipe must remain active and slice the apple');
});
