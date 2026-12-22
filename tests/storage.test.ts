import { describe, it, expect } from 'vitest';
import { loadMuted, loadProgress, recordRunResult, saveMuted } from '../src/storage/progress';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

describe('Progress & Mute Storage', () => {
  it('saves Endless bests and returns isNewBest accurately', () => {
    const store = new MemoryStorage();

    const first = recordRunResult(
      { mode: 'endless', dateKey: null, score: 4200, elapsed: 24.5, maxMultiplier: 3.5, grazeCount: 12 },
      store,
    );
    expect(first.isNewBest).toBe(true);
    expect(first.progress.endlessBestScore).toBe(4200);
    expect(first.progress.endlessBestTime).toBe(24.5);
    expect(first.progress.highestMultiplier).toBe(3.5);
    expect(first.progress.totalRuns).toBe(1);

    const second = recordRunResult(
      { mode: 'endless', dateKey: null, score: 3100, elapsed: 30.0, maxMultiplier: 4.0, grazeCount: 8 },
      store,
    );
    expect(second.isNewBest).toBe(false);
    expect(second.progress.endlessBestScore).toBe(4200);
    expect(second.progress.endlessBestTime).toBe(30.0);
    expect(second.progress.highestMultiplier).toBe(4.0);
    expect(second.progress.totalRuns).toBe(2);
  });

  it('tracks Daily bests per UTC date independently from Endless best', () => {
    const store = new MemoryStorage();

    const d1 = recordRunResult(
      { mode: 'daily', dateKey: '2026-12-22', score: 9800, elapsed: 41.2, maxMultiplier: 5.25, grazeCount: 24 },
      store,
    );
    expect(d1.isNewBest).toBe(true);
    expect(d1.progress.endlessBestScore).toBe(0);
    expect(d1.progress.daily['2026-12-22'].bestScore).toBe(9800);
    expect(d1.progress.daily['2026-12-22'].runs).toBe(1);

    const d2 = recordRunResult(
      { mode: 'daily', dateKey: '2026-12-23', score: 2500, elapsed: 15.0, maxMultiplier: 2.0, grazeCount: 5 },
      store,
    );
    expect(d2.isNewBest).toBe(true);
    expect(d2.progress.daily['2026-12-22'].bestScore).toBe(9800);
    expect(d2.progress.daily['2026-12-23'].bestScore).toBe(2500);
  });

  it('gracefully handles corrupt JSON and blocked localStorage without throwing', () => {
    const corrupt = { getItem: () => '{not-valid-json' };
    expect(loadProgress(corrupt)).toEqual({
      endlessBestScore: 0,
      endlessBestTime: 0,
      highestMultiplier: 1,
      totalRuns: 0,
      daily: {},
    });

    const throwing = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(() => loadProgress(throwing)).not.toThrow();
    expect(() =>
      recordRunResult(
        { mode: 'endless', dateKey: null, score: 500, elapsed: 5, maxMultiplier: 1, grazeCount: 0 },
        throwing,
      ),
    ).not.toThrow();
    expect(loadMuted(throwing)).toBe(false);
    expect(() => saveMuted(true, throwing)).not.toThrow();
  });

  it('persists mute toggle cleanly', () => {
    const store = new MemoryStorage();
    expect(loadMuted(store)).toBe(false);
    saveMuted(true, store);
    expect(loadMuted(store)).toBe(true);
    saveMuted(false, store);
    expect(loadMuted(store)).toBe(false);
  });
});
