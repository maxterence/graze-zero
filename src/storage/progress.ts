import { DailyRecord, RunStats, SavedProgress } from '../types';

const PROGRESS_KEY = 'graze_zero_progress_v1';
const MUTE_KEY = 'graze_zero_muted_v1';

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'getItem' | 'setItem'>;

function defaultProgress(): SavedProgress {
  return {
    endlessBestScore: 0,
    endlessBestTime: 0,
    highestMultiplier: 1,
    totalRuns: 0,
    daily: {},
  };
}

function getBrowserStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function sanitizeNumber(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
}

function sanitizeDaily(raw: unknown): Record<string, DailyRecord> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, DailyRecord> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const rec = v as Record<string, unknown>;
    result[k] = {
      bestScore: sanitizeNumber(rec.bestScore, 0),
      bestTime: sanitizeNumber(rec.bestTime, 0),
      maxMultiplier: Math.max(1, sanitizeNumber(rec.maxMultiplier, 1)),
      grazeCount: sanitizeNumber(rec.grazeCount, 0),
      runs: sanitizeNumber(rec.runs, 0),
    };
  }
  return result;
}

export function loadProgress(storage?: ReadableStorage | null): SavedProgress {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return defaultProgress();
  try {
    const raw = store.getItem(PROGRESS_KEY);
    if (!raw) return defaultProgress();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return defaultProgress();
    return {
      endlessBestScore: sanitizeNumber(parsed.endlessBestScore, 0),
      endlessBestTime: sanitizeNumber(parsed.endlessBestTime, 0),
      highestMultiplier: Math.max(1, sanitizeNumber(parsed.highestMultiplier, 1)),
      totalRuns: sanitizeNumber(parsed.totalRuns, 0),
      daily: sanitizeDaily(parsed.daily),
    };
  } catch {
    return defaultProgress();
  }
}

export function recordRunResult(
  stats: RunStats,
  storage?: WritableStorage | null,
): { progress: SavedProgress; isNewBest: boolean } {
  const store = storage === undefined ? getBrowserStorage() : storage;
  const progress = loadProgress(store);
  progress.totalRuns += 1;
  progress.highestMultiplier = Math.max(progress.highestMultiplier, stats.maxMultiplier);

  let isNewBest = false;

  if (stats.mode === 'daily' && stats.dateKey) {
    const prev = progress.daily[stats.dateKey];
    if (!prev || stats.score > prev.bestScore) {
      isNewBest = true;
    }
    progress.daily[stats.dateKey] = {
      bestScore: Math.max(prev?.bestScore ?? 0, stats.score),
      bestTime: Math.max(prev?.bestTime ?? 0, stats.elapsed),
      maxMultiplier: Math.max(prev?.maxMultiplier ?? 1, stats.maxMultiplier),
      grazeCount: Math.max(prev?.grazeCount ?? 0, stats.grazeCount),
      runs: (prev?.runs ?? 0) + 1,
    };
  } else {
    if (stats.score > progress.endlessBestScore) {
      isNewBest = true;
      progress.endlessBestScore = stats.score;
    }
    if (stats.elapsed > progress.endlessBestTime) {
      progress.endlessBestTime = stats.elapsed;
    }
  }

  if (store) {
    try {
      store.setItem(PROGRESS_KEY, JSON.stringify(progress));
    } catch {
      // Ignore quota / private browsing errors gracefully
    }
  }

  return { progress, isNewBest };
}

export function loadMuted(storage?: ReadableStorage | null): boolean {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return false;
  try {
    return store.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMuted(muted: boolean, storage?: Pick<Storage, 'setItem'> | null): void {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return;
  try {
    store.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors gracefully
  }
}
