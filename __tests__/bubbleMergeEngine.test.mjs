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

const configMod = loadTsModule('components/minigames/bubbleMergeConfig.ts');
const engineHtmlMod = loadTsModule('components/minigames/bubbleMergeEngineHtml.ts', {
  './bubbleMergeConfig': configMod,
});

const {
  BUBBLE_TIERS,
  calculateBubbleRewardExp,
  getBubbleGrade,
  formatElapsedTime,
} = configMod;
const { buildBubbleMergeScript, buildBubbleMergeHtml } = engineHtmlMod;

function createMockCanvasEnv(initialMuted = false) {
  const hostMessages = [];
  const audioEvents = { oscillators: 0, buffers: 0, resumed: 0 };
  const listeners = {};
  let fakeNow = 1000;

  const mockCtx = {
    save() {},
    restore() {},
    scale() {},
    translate() {},
    rotate() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    fillRect() {},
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
    height: 600,
    style: {},
    getContext() {
      return mockCtx;
    },
    addEventListener(evt, fn) {
      listeners['canvas:' + evt] = fn;
    },
    setPointerCapture() {},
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
      audioEvents.buffers += 1;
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
        frequency: { value: 1000 },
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

  const script = buildBubbleMergeScript(initialMuted);
  vm.runInNewContext(script, sandbox, { filename: 'bubbleMergeEngine.js' });

  const api = sandbox.window.__BUBBLE_TEST_API__;
  const sendCmd = (cmd) => sandbox.window.__BUBBLE_CMD__(cmd);
  const stepSeconds = (seconds, fps = 60) => {
    const dt = 1 / fps;
    const steps = Math.round(seconds * fps);
    for (let i = 0; i < steps; i++) {
      fakeNow += dt * 1000;
      api.stepPhysics(dt);
    }
  };

  return { api, sendCmd, stepSeconds, hostMessages, audioEvents, listeners };
}

test('HTML document builds cleanly with canvas and script', () => {
  const html = buildBubbleMergeHtml(false);
  assert.ok(html.includes('<canvas id="gameCanvas"></canvas>'));
  assert.ok(html.includes('window.__BUBBLE_CMD__'));
});

test('Engine boots, posts ready, and supports endless survival > 120s without 60s timeout', () => {
  const { api, hostMessages, stepSeconds } = createMockCanvasEnv(false);
  assert.ok(hostMessages.some((m) => m.type === 'ready'));

  api.startGame();
  assert.equal(api.getState(), 'playing');

  // Drop 1 bubble safely to the floor
  api.setCurrentLevel(1);
  api.setAimX(180);
  api.dropBubble();

  // Simulate 125 seconds (far beyond old 60-second limit!)
  stepSeconds(125, 60);

  assert.equal(api.getState(), 'playing', 'Game must NOT end at 60 seconds in survival mode');
  const stats = api.getStats();
  assert.ok(stats.survivedSec >= 124);
  assert.equal(stats.bubbleCount, 1);
  // Render should succeed cleanly
  api.render();
});

test('Gravity, floor landing, squash & stretch, and Web Audio SFX fire on drop/impact', () => {
  const { api, audioEvents, stepSeconds } = createMockCanvasEnv(false);
  api.startGame();
  api.setCurrentLevel(1);
  api.setAimX(180);
  api.dropBubble();

  assert.ok(audioEvents.oscillators > 0, 'Drop should synthesize Web Audio SFX');

  // Step until landing & settling on floor (~1.6s)
  stepSeconds(1.6, 60);
  const b = api.getBubbles()[0];
  assert.ok(b.y + b.r <= 486.5 && b.y + b.r >= 484, `Bubble should rest on floor (y+r=${b.y + b.r})`);

  // Step another 0.6s and verify squash spring settles back to ~1.0
  stepSeconds(0.6, 60);
  assert.ok(Math.abs(b.sx - 1) < 0.05 && Math.abs(b.sy - 1) < 0.05, 'Squash spring should recover to 1.0');
});

test('Same-level merge, chain combo multiplier, and Lv.9 super rainbow pop work', () => {
  const { api, hostMessages, stepSeconds } = createMockCanvasEnv(false);
  api.startGame();

  // Spawn two Lv.1 bubbles overlapping -> should merge into Lv.2 (10 pts, combo 1)
  api.spawnBubbleForTest(1, 180, 440);
  api.spawnBubbleForTest(1, 185, 440);
  stepSeconds(0.05, 60);

  let stats = api.getStats();
  assert.equal(stats.mergeCount, 1);
  assert.equal(stats.highestLevel, 2);
  assert.equal(stats.score, 10);
  assert.equal(stats.maxCombo, 1);

  // Within combo window, merge two Lv.2 bubbles -> Lv.3 (20 * 1.25 = 25 pts, combo 2)
  api.spawnBubbleForTest(2, 100, 440);
  api.spawnBubbleForTest(2, 106, 440);
  stepSeconds(0.05, 60);

  stats = api.getStats();
  assert.equal(stats.mergeCount, 2);
  assert.equal(stats.highestLevel, 3);
  assert.equal(stats.score, 35);
  assert.equal(stats.maxCombo, 2);
  assert.ok(hostMessages.some((m) => m.type === 'haptic' && m.event === 'combo'));

  // Max tier Lv.9 + Lv.9 -> Super Rainbow Pop clears both & awards bonus!
  const beforeCount = api.getBubbles().length;
  api.spawnBubbleForTest(9, 240, 390);
  api.spawnBubbleForTest(9, 250, 390);
  stepSeconds(0.05, 60);

  const afterCount = api.getBubbles().length;
  assert.equal(afterCount, beforeCount, 'Lv.9 + Lv.9 super pop should clear both Lv.9 bubbles');
  assert.ok(api.getStats().score > 2000, 'Super rainbow pop should award huge bonus');
});

test('1x per-game rescue item pops Lv.1~3 (or top 2 if none), cannot be reused, resets on restart', () => {
  const { api, sendCmd, hostMessages } = createMockCanvasEnv(false);
  api.startGame();

  // Empty tub: should not consume rescue item
  sendCmd({ type: 'useRescue' });
  assert.equal(api.getStats().rescueUsed, false);

  // Add small bubbles (Lv.1, Lv.2, Lv.3) + 1 large bubble (Lv.5)
  api.spawnBubbleForTest(1, 80, 450);
  api.spawnBubbleForTest(2, 140, 450);
  api.spawnBubbleForTest(3, 200, 450);
  api.spawnBubbleForTest(5, 260, 440);

  sendCmd({ type: 'useRescue' });
  assert.equal(api.getStats().rescueUsed, true);
  assert.equal(api.getBubbles().length, 1, 'Only Lv.5 bubble should remain');
  assert.equal(api.getBubbles()[0].level, 5);
  assert.ok(hostMessages.some((m) => m.type === 'rescueUsed' && m.poppedCount === 3));

  // Second rescue attempt in same game must be blocked
  api.spawnBubbleForTest(1, 100, 450);
  sendCmd({ type: 'useRescue' });
  assert.equal(api.getBubbles().length, 2, 'Rescue item must only work once per game');

  // Restart resets rescue item; if only Lv.4+ exist, pops top 2 highest bubbles
  api.startGame();
  assert.equal(api.getStats().rescueUsed, false);
  api.spawnBubbleForTest(4, 100, 180); // topmost
  api.spawnBubbleForTest(5, 180, 240); // 2nd topmost
  api.spawnBubbleForTest(6, 260, 420); // lowest
  sendCmd({ type: 'useRescue' });
  assert.equal(api.getBubbles().length, 1);
  assert.equal(api.getBubbles()[0].level, 6, 'Fallback rescue should keep lowest bubble and pop top 2');
});

test('Danger line overflow triggers gameOver after 3.0s (ignoring freshly dropped bubbles)', () => {
  const { api, hostMessages, stepSeconds } = createMockCanvasEnv(false);
  api.startGame();

  // Support stack of distinct tiers (Lv.8, Lv.7, Lv.6) so they don't merge and stay above DANGER_Y (136)
  api.spawnBubbleForTest(8, 180, 413); // r=73 -> bottom 486, top 340
  api.spawnBubbleForTest(7, 180, 278); // r=62 -> bottom 340, top 216
  api.spawnBubbleForTest(6, 180, 164); // r=52 -> bottom 216, top 112 < DANGER_Y (136)

  stepSeconds(3.2, 60);
  assert.equal(api.getState(), 'gameover');
  assert.ok(hostMessages.some((m) => m.type === 'gameOver'));
});

test('Mute toggle silences Web Audio synthesizer completely', () => {
  const { api, sendCmd, audioEvents } = createMockCanvasEnv(true);
  api.startGame();
  api.setCurrentLevel(1);
  api.dropBubble();
  assert.equal(audioEvents.oscillators, 0, 'Muted engine must not create oscillators');

  sendCmd({ type: 'setMuted', muted: false });
  api.setCurrentLevel(1);
  api.dropBubble();
  assert.ok(audioEvents.oscillators > 0, 'Unmuting must re-enable Web Audio SFX');
});

test('Reward EXP, grade, and time formatting helpers handle boundary values', () => {
  assert.equal(BUBBLE_TIERS.length, 9);
  assert.equal(calculateBubbleRewardExp(3000, 9, 5, false), 0, 'Practice mode always gives 0 EXP');
  assert.equal(calculateBubbleRewardExp(0, 1, 0, true), 15, 'Minimum reward EXP is 15');
  assert.equal(calculateBubbleRewardExp(99999, 9, 20, true), 50, 'Maximum reward EXP is capped at 50');

  assert.equal(getBubbleGrade(0, 1).grade, 'C');
  assert.equal(getBubbleGrade(500, 4).grade, 'B');
  assert.equal(getBubbleGrade(1200, 6).grade, 'A');
  assert.equal(getBubbleGrade(2500, 8).grade, 'S');

  assert.equal(formatElapsedTime(0), '00:00');
  assert.equal(formatElapsedTime(-5), '00:00');
  assert.equal(formatElapsedTime(65), '01:05');
  assert.equal(formatElapsedTime(600), '10:00');
});

test('Dense stack solver keeps all bubbles strictly inside walls and floor (zero penetration)', () => {
  const { api, stepSeconds } = createMockCanvasEnv(true);
  api.startGame();

  // Pack 8 distinct/heavy bubbles tightly to stress the 6-iteration circle solver
  api.spawnBubbleForTest(7, 80, 420);
  api.spawnBubbleForTest(8, 220, 410);
  api.spawnBubbleForTest(6, 150, 310);
  api.spawnBubbleForTest(5, 70, 300);
  api.spawnBubbleForTest(5, 290, 300);
  api.spawnBubbleForTest(4, 180, 220);
  api.spawnBubbleForTest(3, 120, 220);
  api.spawnBubbleForTest(3, 250, 220);

  let maxWallPen = 0;
  let maxFloorPen = 0;
  for (let i = 0; i < 120; i++) {
    api.stepPhysics(1 / 60);
    for (const b of api.getBubbles()) {
      maxWallPen = Math.max(maxWallPen, 18 - (b.x - b.r), (b.x + b.r) - 342);
      maxFloorPen = Math.max(maxFloorPen, (b.y + b.r) - 486);
    }
  }

  assert.ok(maxWallPen <= 0.001, `Wall penetration must be 0, got ${maxWallPen}`);
  assert.ok(maxFloorPen <= 0.001, `Floor penetration must be 0, got ${maxFloorPen}`);
  stepSeconds(0.5, 60);
});

test('Crisis rescue clears topmost overflowing bubble even when a small Lv.1 exists at bottom', () => {
  const { api, sendCmd, stepSeconds } = createMockCanvasEnv(true);
  api.startGame();

  // Lone tiny Lv.1 trapped at bottom + Lv.8/7/6 stack overflowing DANGER_Y (136)
  api.spawnBubbleForTest(1, 35, 470);
  api.spawnBubbleForTest(8, 180, 413);
  api.spawnBubbleForTest(7, 180, 278);
  api.spawnBubbleForTest(6, 180, 164);

  stepSeconds(1.5, 60);
  assert.ok(api.getStats().dangerRatio > 0.4, 'Danger should be actively counting up before rescue');

  sendCmd({ type: 'useRescue' });
  assert.equal(api.getStats().rescueUsed, true);
  assert.equal(api.getStats().dangerRatio, 0, 'Danger timer must reset immediately on rescue');

  // Player must actually survive > 3.2s after using the crisis escape item
  stepSeconds(3.2, 60);
  assert.equal(api.getState(), 'playing', 'Player must survive after using crisis rescue item');
});

test('Audio unlocks via touchstart without leaking silent unlock buffers on every drop', () => {
  const { api, audioEvents, listeners } = createMockCanvasEnv(false);
  api.startGame();

  assert.equal(typeof listeners['canvas:touchstart'], 'function', 'touchstart unlock listener must exist for iOS WKWebView');
  listeners['canvas:touchstart']();
  const buffersAfterUnlock = audioEvents.buffers;
  assert.equal(buffersAfterUnlock, 1, 'First touchstart should create exactly 1 silent unlock buffer');

  // Dropping multiple bubbles while AudioContext is running should NOT allocate extra silent unlock buffers
  for (let i = 0; i < 3; i++) {
    api.setCurrentLevel(1);
    api.dropBubble();
  }
  assert.equal(audioEvents.buffers, buffersAfterUnlock, 'Running AudioContext should not allocate silent unlock buffers on every drop');
  assert.ok(audioEvents.oscillators >= 3, 'Each drop should synthesize its drop SFX');
});
