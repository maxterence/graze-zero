import { RunStats } from '../types';

export function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function formatScore(score: number): string {
  return Math.max(0, Math.floor(score)).toLocaleString('en-US');
}

export function formatShareText(stats: RunStats, url: string): string {
  const modeTag = stats.mode === 'daily' && stats.dateKey ? `DAILY #${stats.dateKey}` : 'ENDLESS';
  const mult = stats.maxMultiplier.toFixed(1);
  return [
    `⚡ GRAZE ZERO — ${modeTag}`,
    `SCORE ${formatScore(stats.score)} | TIME ${formatTime(stats.elapsed)}`,
    `MAX x${mult} | GRAZES ${stats.grazeCount}`,
    url,
  ].join('\n');
}

export async function shareRunResult(
  stats: RunStats,
  url: string,
): Promise<'shared' | 'copied' | 'failed'> {
  const text = formatShareText(stats, url);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: 'GRAZE ZERO',
        text,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'failed';
      }
      // Fall through to clipboard
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      // Fall through to legacy textarea copy
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) return 'copied';
    } catch {
      return 'failed';
    }
  }

  return 'failed';
}
