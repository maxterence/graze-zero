import { ARENA_SIZE, Vec2 } from '../types';

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

export function clampToArena(p: Vec2, margin: number): Vec2 {
  return {
    x: clamp(p.x, margin, ARENA_SIZE - margin),
    y: clamp(p.y, margin, ARENA_SIZE - margin),
  };
}

export function normalize(v: Vec2): Vec2 {
  const len = Math.hypot(v.x, v.y);
  if (len <= 1e-8) return { x: 0, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function distPointToSegmentSq(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-10) {
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    return dx * dx + dy * dy;
  }
  const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq, 0, 1);
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const dx = p.x - cx;
  const dy = p.y - cy;
  return dx * dx + dy * dy;
}

function cross2D(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

function segmentsCross(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): boolean {
  const rX = a2.x - a1.x;
  const rY = a2.y - a1.y;
  const sX = b2.x - b1.x;
  const sY = b2.y - b1.y;
  const denom = cross2D(rX, rY, sX, sY);
  if (Math.abs(denom) <= 1e-10) return false;
  const qpX = b1.x - a1.x;
  const qpY = b1.y - a1.y;
  const t = cross2D(qpX, qpY, sX, sY) / denom;
  const u = cross2D(qpX, qpY, rX, rY) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

export function distSegmentToSegmentSq(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): number {
  if (segmentsCross(a1, a2, b1, b2)) return 0;
  return Math.min(
    distPointToSegmentSq(a1, b1, b2),
    distPointToSegmentSq(a2, b1, b2),
    distPointToSegmentSq(b1, a1, a2),
    distPointToSegmentSq(b2, a1, a2),
  );
}

export function segmentIntersectsCircle(a: Vec2, b: Vec2, center: Vec2, radius: number): boolean {
  return distPointToSegmentSq(center, a, b) <= radius * radius;
}

export function segmentIntersectsBeam(
  a: Vec2,
  b: Vec2,
  beamA: Vec2,
  beamB: Vec2,
  beamHalfWidth: number,
  radius: number,
): boolean {
  const threshold = beamHalfWidth + radius;
  return distSegmentToSegmentSq(a, b, beamA, beamB) <= threshold * threshold;
}

export function segmentIntersectsClosingRing(
  a: Vec2,
  b: Vec2,
  center: Vec2,
  ringRadius: number,
  halfThickness: number,
  gapAngle: number,
  gapHalfAngle: number,
  playerRadius: number,
): boolean {
  if (ringRadius <= 0) return false;
  const band = halfThickness + playerRadius;

  // Check gap cap endpoints first (rounded end-caps of the solid arc)
  const cap1Angle = gapAngle - gapHalfAngle;
  const cap2Angle = gapAngle + gapHalfAngle;
  const cap1: Vec2 = {
    x: center.x + Math.cos(cap1Angle) * ringRadius,
    y: center.y + Math.sin(cap1Angle) * ringRadius,
  };
  const cap2: Vec2 = {
    x: center.x + Math.cos(cap2Angle) * ringRadius,
    y: center.y + Math.sin(cap2Angle) * ringRadius,
  };
  if (segmentIntersectsCircle(a, b, cap1, band) || segmentIntersectsCircle(a, b, cap2, band)) {
    return true;
  }

  // Collect candidate t values along segment a -> b: endpoints, closest point to center, and exact ringRadius crossings
  const ts: number[] = [0, 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fx = a.x - center.x;
  const fy = a.y - center.y;
  const segLenSq = dx * dx + dy * dy;

  if (segLenSq > 1e-10) {
    const tClosest = clamp(-(fx * dx + fy * dy) / segLenSq, 0, 1);
    ts.push(tClosest);

    // Solve |a + t*d - center|^2 = ringRadius^2
    const c = fx * fx + fy * fy - ringRadius * ringRadius;
    const bCoef = 2 * (fx * dx + fy * dy);
    const disc = bCoef * bCoef - 4 * segLenSq * c;
    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      const t1 = (-bCoef - sqrtDisc) / (2 * segLenSq);
      const t2 = (-bCoef + sqrtDisc) / (2 * segLenSq);
      if (t1 > 0 && t1 < 1) ts.push(t1);
      if (t2 > 0 && t2 < 1) ts.push(t2);
    }
  }

  for (const t of ts) {
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const dist = Math.hypot(px - center.x, py - center.y);
    if (Math.abs(dist - ringRadius) <= band) {
      const ang = Math.atan2(py - center.y, px - center.x);
      if (Math.abs(angleDiff(ang, gapAngle)) >= gapHalfAngle) {
        return true;
      }
    }
  }

  return false;
}

export function segmentIntersectsGateWall(
  a: Vec2,
  b: Vec2,
  axis: 'horizontal' | 'vertical',
  pos: number,
  halfThickness: number,
  gapCenter: number,
  gapHalfWidth: number,
  playerRadius: number,
): boolean {
  const leftEnd = gapCenter - gapHalfWidth;
  const rightStart = gapCenter + gapHalfWidth;

  if (axis === 'horizontal') {
    if (leftEnd > 0) {
      if (segmentIntersectsBeam(a, b, { x: 0, y: pos }, { x: leftEnd, y: pos }, halfThickness, playerRadius)) {
        return true;
      }
    }
    if (rightStart < ARENA_SIZE) {
      if (
        segmentIntersectsBeam(a, b, { x: rightStart, y: pos }, { x: ARENA_SIZE, y: pos }, halfThickness, playerRadius)
      ) {
        return true;
      }
    }
    return false;
  }

  // vertical wall at x = pos
  if (leftEnd > 0) {
    if (segmentIntersectsBeam(a, b, { x: pos, y: 0 }, { x: pos, y: leftEnd }, halfThickness, playerRadius)) {
      return true;
    }
  }
  if (rightStart < ARENA_SIZE) {
    if (
      segmentIntersectsBeam(a, b, { x: pos, y: rightStart }, { x: pos, y: ARENA_SIZE }, halfThickness, playerRadius)
    ) {
      return true;
    }
  }
  return false;
}
