import './style.css';
import { SoundEngine } from './audio/synth';
import { getDailySeed, getUtcDateKey } from './core/prng';
import { GameSimulation } from './core/simulation';
import { computeViewportLayout, InputController } from './input/controller';
import { GameRenderer } from './render/renderer';
import { loadMuted, loadProgress, recordRunResult, saveMuted } from './storage/progress';
import { formatScore, formatTime, shareRunResult } from './storage/share';
import { GameMode, RunStats, TUNING, ViewportLayout } from './types';

function mustGetEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

const canvas = mustGetEl<HTMLCanvasElement>('game-canvas');
const hudTime = mustGetEl<HTMLSpanElement>('hud-time');
const hudScore = mustGetEl<HTMLSpanElement>('hud-score');
const hudMult = mustGetEl<HTMLSpanElement>('hud-mult');
const hudDashFill = mustGetEl<HTMLDivElement>('hud-dash-fill');
const hudMode = mustGetEl<HTMLSpanElement>('hud-mode');
const btnMute = mustGetEl<HTMLButtonElement>('btn-mute');
const muteIcon = mustGetEl<HTMLSpanElement>('mute-icon');
const dashPad = mustGetEl<HTMLButtonElement>('dash-pad');
const dashPadSub = mustGetEl<HTMLSpanElement>('dash-pad-sub');

const titleOverlay = mustGetEl<HTMLElement>('title-overlay');
const modeEndlessBtn = mustGetEl<HTMLButtonElement>('mode-endless');
const modeDailyBtn = mustGetEl<HTMLButtonElement>('mode-daily');
const dailyBtnLabel = mustGetEl<HTMLSpanElement>('daily-btn-label');
const bestEndlessEl = mustGetEl<HTMLSpanElement>('best-endless');
const bestDailyEl = mustGetEl<HTMLSpanElement>('best-daily');
const btnPlay = mustGetEl<HTMLButtonElement>('btn-play');
const controlsHint = mustGetEl<HTMLParagraphElement>('controls-hint');

const gameoverOverlay = mustGetEl<HTMLElement>('gameover-overlay');
const goMode = mustGetEl<HTMLSpanElement>('go-mode');
const goNewBest = mustGetEl<HTMLSpanElement>('go-new-best');
const goScore = mustGetEl<HTMLDivElement>('go-score');
const goTime = mustGetEl<HTMLSpanElement>('go-time');
const goMult = mustGetEl<HTMLSpanElement>('go-mult');
const goGrazes = mustGetEl<HTMLSpanElement>('go-grazes');
const btnRetry = mustGetEl<HTMLButtonElement>('btn-retry');
const btnShare = mustGetEl<HTMLButtonElement>('btn-share');
const btnSwitchMode = mustGetEl<HTMLButtonElement>('btn-switch-mode');

const sim = new GameSimulation();
const renderer = new GameRenderer(canvas);
const sound = new SoundEngine(loadMuted());

let selectedMode: GameMode = 'endless';
let layout: ViewportLayout = computeViewportLayout(window.innerWidth, window.innerHeight);
let lastStats: RunStats | null = null;
let gameOverAtMs = 0;
let prevPhase = sim.phase;

const input = new InputController(layout, {
  onFirstGesture: () => {
    sound.unlock();
    syncControlsHint();
    syncDashPadVisibility();
  },
  onQuickAction: () => {
    if (sim.phase === 'title') {
      startSelectedRun();
    } else if (sim.phase === 'gameover' && performance.now() - gameOverAtMs >= 180) {
      startSelectedRun();
    }
  },
  onRestartKey: () => {
    if (sim.phase === 'playing' || sim.phase === 'gameover') {
      startSelectedRun();
    }
  },
  getPlayerPos: () => sim.player.pos,
  isPlaying: () => sim.phase === 'playing',
});

function syncMuteUi(): void {
  const muted = sound.isMuted();
  muteIcon.textContent = muted ? '🔇' : '🔊';
  btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
}

function syncControlsHint(): void {
  if (input.isTouchDevice()) {
    controlsHint.textContent = 'Drag anywhere to dodge · 2nd finger tap or DASH pad to Phase Dash';
  } else {
    controlsHint.textContent = 'WASD / Arrows or Mouse to move · Space / Shift / Click to Phase Dash';
  }
}

function syncDashPadVisibility(): void {
  const show = sim.phase === 'playing' && input.isTouchDevice();
  dashPad.classList.toggle('hidden', !show);
  if (show) {
    const r = layout.dashPadRect;
    dashPad.style.left = `${r.x}px`;
    dashPad.style.top = `${r.y}px`;
    dashPad.style.width = `${r.width}px`;
    dashPad.style.height = `${r.height}px`;
  }
}

function syncTitleBests(): void {
  const today = getUtcDateKey();
  const progress = loadProgress();
  dailyBtnLabel.textContent = `DAILY #${today.slice(5)}`;
  bestEndlessEl.textContent = `BEST ${formatScore(progress.endlessBestScore)}`;
  const dailyRec = progress.daily[today];
  bestDailyEl.textContent = `BEST ${formatScore(dailyRec?.bestScore ?? 0)}`;
}

function selectMode(mode: GameMode): void {
  selectedMode = mode;
  modeEndlessBtn.classList.toggle('active', mode === 'endless');
  modeDailyBtn.classList.toggle('active', mode === 'daily');
  modeEndlessBtn.setAttribute('aria-selected', mode === 'endless' ? 'true' : 'false');
  modeDailyBtn.setAttribute('aria-selected', mode === 'daily' ? 'true' : 'false');
  const today = getUtcDateKey();
  hudMode.textContent = mode === 'daily' ? `DAILY #${today.slice(5)}` : 'ENDLESS';
}

function startSelectedRun(): void {
  sound.unlock();
  const today = getUtcDateKey();
  const seed =
    selectedMode === 'daily'
      ? getDailySeed(today)
      : (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;

  input.resetPointers();
  sim.startRun(selectedMode, seed, selectedMode === 'daily' ? today : null);
  prevPhase = 'playing';

  titleOverlay.classList.add('hidden');
  gameoverOverlay.classList.add('hidden');
  hudMode.textContent = selectedMode === 'daily' ? `DAILY #${today.slice(5)}` : 'ENDLESS';
  btnShare.textContent = 'SHARE';
  syncDashPadVisibility();
}

function showGameOver(): void {
  gameOverAtMs = performance.now();
  const stats = sim.getRunStats();
  lastStats = stats;
  const { isNewBest } = recordRunResult(stats);
  syncTitleBests();

  goMode.textContent =
    stats.mode === 'daily' && stats.dateKey ? `DAILY #${stats.dateKey}` : 'ENDLESS';
  goNewBest.classList.toggle('hidden', !isNewBest);
  goScore.textContent = formatScore(stats.score);
  goTime.textContent = formatTime(stats.elapsed);
  goMult.textContent = `x${stats.maxMultiplier.toFixed(1)}`;
  goGrazes.textContent = String(stats.grazeCount);
  btnSwitchMode.textContent = stats.mode === 'daily' ? 'SWITCH TO ENDLESS' : 'TRY DAILY CHALLENGE';

  syncDashPadVisibility();
  gameoverOverlay.classList.remove('hidden');
}

function updateHud(): void {
  hudTime.textContent = formatTime(sim.elapsed);
  hudScore.textContent = formatScore(sim.score);
  hudMult.textContent = `x${sim.multiplier.toFixed(1)}`;
  hudMult.classList.toggle('hot', sim.multiplier >= 2.0);

  const charge = 1 - sim.player.dashCooldownRemaining / TUNING.dashCooldown;
  const ready = sim.player.dashCooldownRemaining <= 0;
  hudDashFill.style.transform = `scaleX(${Math.max(0, Math.min(1, charge)).toFixed(3)})`;
  hudDashFill.classList.toggle('ready', ready);

  if (!dashPad.classList.contains('hidden')) {
    dashPad.classList.toggle('cooling', !ready);
    dashPadSub.textContent = ready ? 'READY' : `${sim.player.dashCooldownRemaining.toFixed(1)}s`;
  }
}

function readSafeAreaInsets(): { top: number; right: number; bottom: number; left: number } {
  const styles = getComputedStyle(document.documentElement);
  const parsePx = (v: string) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };
  return {
    top: parsePx(styles.getPropertyValue('--sat')),
    right: parsePx(styles.getPropertyValue('--sar')),
    bottom: parsePx(styles.getPropertyValue('--sab')),
    left: parsePx(styles.getPropertyValue('--sal')),
  };
}

function handleResize(): void {
  layout = computeViewportLayout(window.innerWidth, window.innerHeight, readSafeAreaInsets());
  input.setLayout(layout);
  renderer.resize(layout, window.devicePixelRatio || 1);
  syncDashPadVisibility();
}

// Wire UI button events
btnMute.addEventListener('click', () => {
  sound.unlock();
  const next = !sound.isMuted();
  sound.setMuted(next);
  saveMuted(next);
  syncMuteUi();
});

modeEndlessBtn.addEventListener('click', () => {
  sound.unlock();
  selectMode('endless');
});

modeDailyBtn.addEventListener('click', () => {
  sound.unlock();
  selectMode('daily');
});

btnPlay.addEventListener('click', () => {
  startSelectedRun();
});

btnRetry.addEventListener('click', () => {
  startSelectedRun();
});

btnSwitchMode.addEventListener('click', () => {
  selectMode(selectedMode === 'daily' ? 'endless' : 'daily');
  startSelectedRun();
});

btnShare.addEventListener('click', async () => {
  if (!lastStats) return;
  const stats = lastStats;
  const url = `${window.location.origin}${window.location.pathname}`;
  const res = await shareRunResult(stats, url);
  if (lastStats !== stats) return;
  if (res === 'copied') {
    btnShare.textContent = 'COPIED!';
  } else if (res === 'shared') {
    btnShare.textContent = 'SHARED!';
  }
});

dashPad.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  input.triggerDashFromButton();
});

window.addEventListener('resize', handleResize);
input.attach();

// Initialize state & first paint
syncMuteUi();
syncTitleBests();
selectMode('endless');
syncControlsHint();
handleResize();

let lastFrameMs = performance.now();
let wasDashing = false;
function frame(nowMs: number): void {
  const dt = (nowMs - lastFrameMs) / 1000;
  lastFrameMs = nowMs;

  const events = sim.stepFrame(dt, input.consumeInput());
  sound.handleEvents(events);

  const isDashing = sim.player.dashRemaining > 0;
  if (wasDashing && !isDashing) {
    input.syncAnchor(sim.player.pos);
  }
  wasDashing = isDashing;

  if (prevPhase !== 'gameover' && sim.phase === 'gameover') {
    showGameOver();
  }
  prevPhase = sim.phase;

  updateHud();
  renderer.render(sim, layout, nowMs / 1000);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
