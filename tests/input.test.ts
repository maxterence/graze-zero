import { describe, it, expect } from 'vitest';
import { computeViewportLayout, RelativeTouchTracker } from '../src/input/controller';
import { ARENA_SIZE, TUNING } from '../src/types';

describe('ViewportLayout & Mobile Touch Controls', () => {
  it('centers square arena and reserves bottom space for portrait mobile dash pad', () => {
    const layout = computeViewportLayout(390, 844);
    expect(layout.orientation).toBe('portrait');
    expect(layout.arenaSizePx).toBeLessThanOrEqual(390);
    expect(layout.arenaRect.width).toBe(layout.arenaRect.height);
    expect(layout.dashPadRect.y).toBeGreaterThanOrEqual(layout.arenaRect.y + layout.arenaRect.height);
  });

  it('centers square arena and places dash pad in right margin on landscape mobile', () => {
    const layout = computeViewportLayout(844, 390);
    expect(layout.orientation).toBe('landscape');
    expect(layout.arenaRect.width).toBe(layout.arenaRect.height);
    expect(layout.dashPadRect.x).toBeGreaterThanOrEqual(layout.arenaRect.x + layout.arenaRect.width);
  });

  it('tracks primary finger relative drag (1.25x) and triggers dash on second-finger tap without snapping on lift', () => {
    const tracker = new RelativeTouchTracker(ARENA_SIZE / 400); // 2 logical units per px
    tracker.onTouchStart(1, 100, 500, { x: 400, y: 400 });
    tracker.onTouchMove(1, 140, 500);
    expect(tracker.getTarget()).toEqual({ x: 400 + 40 * 2 * TUNING.dragSensitivity, y: 400 });

    // Second finger tap triggers dash while keeping primary drag intact
    expect(tracker.onTouchStart(2, 300, 600, { x: 500, y: 400 })).toBe('dash');
    tracker.onTouchEnd(2);
    expect(tracker.isDragging()).toBe(true);

    // Lifting and touching down elsewhere does NOT snap player and does NOT trigger double-tap dash
    tracker.onTouchEnd(1);
    const result = tracker.onTouchStart(3, 20, 700, { x: 500, y: 400 });
    expect(result).toBe('drag');
    expect(tracker.getTarget()).toEqual({ x: 500, y: 400 });
  });
});
