import { describe, it, expect } from 'vitest';
import { formatShareText, formatTime } from '../src/storage/share';

describe('Share Card Formatter', () => {
  it('formats survival time as MM:SS.d', () => {
    expect(formatTime(0)).toBe('00:00.0');
    expect(formatTime(42.84)).toBe('00:42.8');
    expect(formatTime(125.36)).toBe('02:05.3');
  });

  it('formats Daily challenge share text with date, score, time, multiplier, graze count, and URL', () => {
    const text = formatShareText(
      {
        mode: 'daily',
        dateKey: '2026-12-22',
        score: 18420,
        elapsed: 58.6,
        maxMultiplier: 6.5,
        grazeCount: 31,
      },
      'https://graze-zero.vercel.app',
    );

    expect(text).toContain('GRAZE ZERO');
    expect(text).toContain('DAILY #2026-12-22');
    expect(text).toContain('18,420');
    expect(text).toContain('00:58.6');
    expect(text).toContain('x6.5');
    expect(text).toContain('31');
    expect(text).toContain('https://graze-zero.vercel.app');
  });

  it('formats Endless challenge share text with ENDLESS label', () => {
    const text = formatShareText(
      {
        mode: 'endless',
        dateKey: null,
        score: 9100,
        elapsed: 33.2,
        maxMultiplier: 4.0,
        grazeCount: 14,
      },
      'https://graze-zero.vercel.app',
    );

    expect(text).toContain('ENDLESS');
    expect(text).not.toContain('DAILY #');
    expect(text).toContain('9,100');
  });
});
