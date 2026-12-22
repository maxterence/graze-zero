import { describe, it, expect } from 'vitest';
import {
  clampToArena,
  segmentIntersectsCircle,
  segmentIntersectsBeam,
  segmentIntersectsClosingRing,
  segmentIntersectsGateWall,
} from '../src/core/math';

describe('Swept Collision Math', () => {
  it('detects swept segment crossing a small bullet (prevents tunneling)', () => {
    expect(segmentIntersectsCircle({ x: 0, y: 100 }, { x: 200, y: 100 }, { x: 100, y: 100 }, 10)).toBe(true);
    expect(segmentIntersectsCircle({ x: 0, y: 100 }, { x: 200, y: 100 }, { x: 100, y: 120 }, 10)).toBe(false);
  });

  it('detects swept segment crossing a rotated laser beam', () => {
    const beamA = { x: 400, y: 0 };
    const beamB = { x: 400, y: 800 };
    expect(segmentIntersectsBeam({ x: 350, y: 400 }, { x: 450, y: 400 }, beamA, beamB, 8, 6)).toBe(true);
    expect(segmentIntersectsBeam({ x: 300, y: 400 }, { x: 350, y: 400 }, beamA, beamB, 8, 6)).toBe(false);
  });

  it('allows passing through the safe angular gap of a closing ring and hits solid arc', () => {
    const center = { x: 400, y: 400 };
    // Gap centered at angle 0 (+X direction), half-angle 0.4 rad
    expect(
      segmentIntersectsClosingRing({ x: 580, y: 400 }, { x: 620, y: 400 }, center, 200, 6, 0, 0.4, 6),
    ).toBe(false);
    // Opposite side (-X, angle PI) is solid
    expect(
      segmentIntersectsClosingRing({ x: 220, y: 400 }, { x: 180, y: 400 }, center, 200, 6, 0, 0.4, 6),
    ).toBe(true);
  });

  it('allows passing through a sweeping gate wall gap and catches tunneling through solid wall', () => {
    // Horizontal wall at y=400, gap centered at x=300 with halfWidth=60
    expect(segmentIntersectsGateWall({ x: 300, y: 380 }, { x: 300, y: 420 }, 'horizontal', 400, 6, 300, 60, 6)).toBe(false);
    expect(segmentIntersectsGateWall({ x: 600, y: 380 }, { x: 600, y: 420 }, 'horizontal', 400, 6, 300, 60, 6)).toBe(true);
  });

  it('clamps coordinates inside arena bounds with margin', () => {
    expect(clampToArena({ x: -20, y: 900 }, 14)).toEqual({ x: 14, y: 786 });
  });
});
