import { describe, it, expect } from 'vitest';
import { createPRNG, getDailySeed, getUtcDateKey, hashSeed } from '../src/core/prng';

describe('PRNG & Daily Seed', () => {
  it('produces identical sequences for identical seeds', () => {
    const a = createPRNG(123456);
    const b = createPRNG(123456);
    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());
    expect(seqA).toEqual(seqB);
    expect(seqA.every((n) => n >= 0 && n < 1)).toBe(true);
  });

  it('produces distinct seeds for adjacent UTC dates', () => {
    expect(getDailySeed('2026-12-22')).not.toBe(getDailySeed('2026-12-23'));
    expect(hashSeed('graze-zero:2026-12-22')).toBe(getDailySeed('2026-12-22'));
  });

  it('formats UTC date keys independent of local timezone offset', () => {
    expect(getUtcDateKey(new Date('2026-12-22T01:30:00Z'))).toBe('2026-12-22');
    expect(getUtcDateKey(new Date('2026-12-21T23:59:59Z'))).toBe('2026-12-21');
  });

  it('keeps range() and int() within bounds', () => {
    const rng = createPRNG(42);
    for (let i = 0; i < 100; i++) {
      const r = rng.range(-10, 10);
      expect(r).toBeGreaterThanOrEqual(-10);
      expect(r).toBeLessThan(10);
      const n = rng.int(1, 4);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(4);
    }
  });
});
