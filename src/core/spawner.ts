import {
  ARENA_SIZE,
  Hazard,
  LaserHazard,
  OrbHazard,
  SeekerHazard,
  TUNING,
  Vec2,
  WallHazard,
} from '../types';
import { PRNG } from './prng';

type PatternKind =
  | 'orbFan'
  | 'orbRadial'
  | 'orbSpiral'
  | 'laserSingle'
  | 'laserCross'
  | 'seekerPack'
  | 'gateWall'
  | 'closingRing';

export class WaveSpawner {
  private rng: PRNG;
  private cooldown = 0.35;
  private nextId = 1;
  private spiralAngle = 0;

  constructor(rng: PRNG) {
    this.rng = rng;
  }

  reset(rng: PRNG): void {
    this.rng = rng;
    this.cooldown = 0.35;
    this.nextId = 1;
    this.spiralAngle = 0;
  }

  update(
    dt: number,
    elapsed: number,
    playerPos: Vec2,
  ): { hazards: Hazard[]; events: Array<'laser_warn'> } {
    const hazards: Hazard[] = [];
    const events: Array<'laser_warn'> = [];

    this.cooldown -= dt;
    while (this.cooldown <= 0) {
      const tier = this.getTier(elapsed);
      const pattern = this.pickPattern(tier);
      this.spawnPattern(pattern, tier, elapsed, playerPos, hazards, events);
      this.cooldown += this.getCadence(tier, elapsed);
    }

    return { hazards, events };
  }

  private getTier(elapsed: number): 0 | 1 | 2 | 3 {
    if (elapsed < 15) return 0;
    if (elapsed < 45) return 1;
    if (elapsed < 90) return 2;
    return 3;
  }

  private getCadence(tier: 0 | 1 | 2 | 3, elapsed: number): number {
    const jitter = this.rng.range(-0.07, 0.08);
    if (tier === 0) return Math.max(0.95, 1.35 - elapsed * 0.025 + jitter);
    if (tier === 1) return Math.max(0.82, 1.1 - (elapsed - 15) * 0.008 + jitter);
    if (tier === 2) return Math.max(0.66, 0.85 - (elapsed - 45) * 0.003 + jitter);
    return Math.max(0.5, 0.64 - Math.min(0.12, (elapsed - 90) * 0.001) + jitter);
  }

  private pickPattern(tier: 0 | 1 | 2 | 3): PatternKind {
    if (tier === 0) {
      return this.rng.pick(['orbFan', 'orbFan', 'orbRadial', 'laserSingle', 'seekerPack'] as const);
    }
    if (tier === 1) {
      return this.rng.pick([
        'orbFan',
        'orbRadial',
        'laserSingle',
        'laserCross',
        'seekerPack',
        'gateWall',
      ] as const);
    }
    if (tier === 2) {
      return this.rng.pick([
        'orbFan',
        'orbRadial',
        'orbSpiral',
        'laserCross',
        'seekerPack',
        'gateWall',
        'closingRing',
      ] as const);
    }
    return this.rng.pick([
      'orbRadial',
      'orbSpiral',
      'laserCross',
      'seekerPack',
      'gateWall',
      'closingRing',
    ] as const);
  }

  private sampleSafePerimeterPoint(playerPos: Vec2): Vec2 {
    const margin = 16;
    let best: Vec2 = { x: ARENA_SIZE - margin, y: ARENA_SIZE - margin };
    let bestDist = -1;

    for (let attempt = 0; attempt < 16; attempt++) {
      const edge = this.rng.int(0, 3);
      const t = this.rng.range(margin, ARENA_SIZE - margin);
      let candidate: Vec2;
      if (edge === 0) candidate = { x: t, y: margin };
      else if (edge === 1) candidate = { x: ARENA_SIZE - margin, y: t };
      else if (edge === 2) candidate = { x: t, y: ARENA_SIZE - margin };
      else candidate = { x: margin, y: t };

      const dist = Math.hypot(candidate.x - playerPos.x, candidate.y - playerPos.y);
      if (dist >= TUNING.minSpawnClearance + 40) {
        return candidate;
      }
      if (dist > bestDist) {
        bestDist = dist;
        best = candidate;
      }
    }

    // Fallback: pick farthest arena corner guaranteed >= minSpawnClearance
    const corners: Vec2[] = [
      { x: margin, y: margin },
      { x: ARENA_SIZE - margin, y: margin },
      { x: ARENA_SIZE - margin, y: ARENA_SIZE - margin },
      { x: margin, y: ARENA_SIZE - margin },
    ];
    for (const c of corners) {
      const dist = Math.hypot(c.x - playerPos.x, c.y - playerPos.y);
      if (dist > bestDist) {
        bestDist = dist;
        best = c;
      }
    }
    return best;
  }

  private makeLineThrough(origin: Vec2, angle: number): { a: Vec2; b: Vec2 } {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const span = ARENA_SIZE * 1.5;
    return {
      a: { x: origin.x - cos * span, y: origin.y - sin * span },
      b: { x: origin.x + cos * span, y: origin.y + sin * span },
    };
  }

  private spawnPattern(
    pattern: PatternKind,
    tier: 0 | 1 | 2 | 3,
    elapsed: number,
    playerPos: Vec2,
    out: Hazard[],
    events: Array<'laser_warn'>,
  ): void {
    const speedScale = 1 + Math.min(0.65, elapsed * 0.0045);

    switch (pattern) {
      case 'orbFan': {
        const origin = this.sampleSafePerimeterPoint(playerPos);
        const aim = Math.atan2(playerPos.y - origin.y, playerPos.x - origin.x);
        // Always odd count so the center projectile aims directly at the player
        const count = tier === 0 ? 5 : tier === 1 ? 7 : tier === 2 ? 9 : 11;
        const spread = 0.76;
        const speed = 285 * speedScale;
        for (let i = 0; i < count; i++) {
          const offset = -spread / 2 + (spread * i) / (count - 1);
          const ang = aim + offset;
          out.push(this.createOrb(origin, Math.cos(ang) * speed, Math.sin(ang) * speed, 7, 0.32));
        }
        break;
      }

      case 'orbRadial': {
        const origin = this.sampleSafePerimeterPoint(playerPos);
        const count = tier === 0 ? 8 : tier === 1 ? 10 : tier === 2 ? 12 : 14;
        // Anchor one spoke directly on the player so standing still is never safe
        const baseAngle = Math.atan2(playerPos.y - origin.y, playerPos.x - origin.x);
        const speed = 255 * speedScale;
        for (let i = 0; i < count; i++) {
          const ang = baseAngle + (Math.PI * 2 * i) / count;
          out.push(this.createOrb(origin, Math.cos(ang) * speed, Math.sin(ang) * speed, 6.5, 0.34));
        }
        break;
      }

      case 'orbSpiral': {
        const origin = this.sampleSafePerimeterPoint(playerPos);
        const arms = tier >= 3 ? 6 : 5;
        const waves = 2;
        for (let w = 0; w < waves; w++) {
          const speed = (225 + w * 65) * speedScale;
          for (let i = 0; i < arms; i++) {
            const ang = this.spiralAngle + w * 0.28 + (Math.PI * 2 * i) / arms;
            out.push(this.createOrb(origin, Math.cos(ang) * speed, Math.sin(ang) * speed, 6, 0.36 + w * 0.14));
          }
        }
        this.spiralAngle += 0.55;
        break;
      }

      case 'laserSingle': {
        const angle = this.rng.range(0, Math.PI);
        const telegraph = Math.max(0.62, 0.82 - tier * 0.06);
        out.push(this.createLaser(playerPos, angle, 11, telegraph, 0.34));
        events.push('laser_warn');
        break;
      }

      case 'laserCross': {
        const baseAngle = this.rng.range(0, Math.PI / 2);
        const telegraph = Math.max(0.6, 0.82 - tier * 0.06);
        const beams = tier >= 3 ? 3 : 2;
        for (let i = 0; i < beams; i++) {
          const ang = baseAngle + (Math.PI * i) / beams;
          out.push(this.createLaser(playerPos, ang, 11, telegraph, 0.34));
        }
        events.push('laser_warn');
        break;
      }

      case 'seekerPack': {
        const count = tier === 0 ? 2 : tier === 1 ? 3 : tier === 2 ? 4 : 5;
        const speed = 265 * speedScale;
        for (let i = 0; i < count; i++) {
          const origin = this.sampleSafePerimeterPoint(playerPos);
          const ang = Math.atan2(playerPos.y - origin.y, playerPos.x - origin.x);
          const seeker: SeekerHazard = {
            id: this.nextId++,
            kind: 'seeker',
            pos: { ...origin },
            vel: { x: Math.cos(ang) * speed, y: Math.sin(ang) * speed },
            speed,
            radius: 8,
            telegraphRemaining: 0.38,
            homingRemaining: 1.35,
            turnRate: 2.1 + tier * 0.2,
            age: 0,
            grazed: false,
          };
          out.push(seeker);
        }
        break;
      }

      case 'gateWall': {
        const axis: 'horizontal' | 'vertical' = this.rng.next() < 0.5 ? 'horizontal' : 'vertical';
        // Always spawn from the edge farthest from the player along that axis
        const playerCoord = axis === 'horizontal' ? playerPos.y : playerPos.x;
        const fromStart = playerCoord > ARENA_SIZE / 2;
        const startPos = fromStart ? 8 : ARENA_SIZE - 8;
        const speed = (fromStart ? 1 : -1) * (205 + tier * 24) * Math.min(1.35, speedScale);
        const gapHalfWidth = Math.max(66, 84 - tier * 5);
        const gapCenter = this.rng.range(gapHalfWidth + 40, ARENA_SIZE - gapHalfWidth - 40);
        const wall: WallHazard = {
          id: this.nextId++,
          kind: 'wall',
          variant: 'gate',
          telegraphRemaining: 0.62,
          telegraphTotal: 0.62,
          center: { x: ARENA_SIZE / 2, y: ARENA_SIZE / 2 },
          radius: 0,
          shrinkSpeed: 0,
          gapAngle: 0,
          gapHalfAngle: 0,
          axis,
          pos: startPos,
          speed,
          gapCenter,
          gapHalfWidth,
          halfThickness: 6,
          age: 0,
          grazed: false,
        };
        out.push(wall);
        break;
      }

      case 'closingRing': {
        const center = {
          x: ARENA_SIZE / 2 + this.rng.range(-65, 65),
          y: ARENA_SIZE / 2 + this.rng.range(-65, 65),
        };
        const gapAngle = this.rng.range(-Math.PI, Math.PI);
        const gapHalfAngle = Math.max(0.46, 0.58 - tier * 0.03);
        const ring: WallHazard = {
          id: this.nextId++,
          kind: 'wall',
          variant: 'ring',
          telegraphRemaining: 0.65,
          telegraphTotal: 0.65,
          center,
          radius: 490,
          shrinkSpeed: (155 + tier * 22) * Math.min(1.3, speedScale),
          gapAngle,
          gapHalfAngle,
          axis: 'horizontal',
          pos: 0,
          speed: 0,
          gapCenter: 0,
          gapHalfWidth: 0,
          halfThickness: 6,
          age: 0,
          grazed: false,
        };
        out.push(ring);
        break;
      }
    }
  }

  private createOrb(origin: Vec2, vx: number, vy: number, radius: number, telegraph: number): OrbHazard {
    return {
      id: this.nextId++,
      kind: 'orb',
      pos: { ...origin },
      vel: { x: vx, y: vy },
      radius,
      telegraphRemaining: telegraph,
      age: 0,
      grazed: false,
    };
  }

  private createLaser(
    through: Vec2,
    angle: number,
    halfWidth: number,
    telegraph: number,
    active: number,
  ): LaserHazard {
    const { a, b } = this.makeLineThrough(through, angle);
    return {
      id: this.nextId++,
      kind: 'laser',
      a,
      b,
      halfWidth,
      telegraphRemaining: telegraph,
      telegraphTotal: telegraph,
      activeRemaining: active,
      activeTotal: active,
      fired: false,
      grazeCooldown: 0,
    };
  }
}
