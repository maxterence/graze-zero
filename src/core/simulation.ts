import {
  ARENA_SIZE,
  Afterimage,
  FIXED_DT,
  GameMode,
  GamePhase,
  Hazard,
  InputState,
  MAX_FRAME_DT,
  PALETTE,
  Particle,
  PlayerState,
  RunStats,
  SimEvent,
  TUNING,
  Vec2,
} from '../types';
import {
  angleDiff,
  clampToArena,
  normalize,
  segmentIntersectsBeam,
  segmentIntersectsCircle,
  segmentIntersectsClosingRing,
  segmentIntersectsGateWall,
} from './math';
import { createPRNG, PRNG } from './prng';
import { WaveSpawner } from './spawner';

export class GameSimulation {
  phase: GamePhase = 'title';
  mode: GameMode = 'endless';
  seed = 1;
  dateKey: string | null = null;

  elapsed = 0;
  score = 0;
  multiplier = 1.0;
  maxMultiplier = 1.0;
  grazeCount = 0;
  shakeIntensity = 0;
  gridPulse = 0;

  player: PlayerState = this.createInitialPlayer();
  hazards: Hazard[] = [];
  particles: Particle[] = [];
  afterimages: Afterimage[] = [];

  private rng: PRNG = createPRNG(1);
  private visualRng: PRNG = createPRNG(1337);
  private spawner: WaveSpawner = new WaveSpawner(this.rng);
  private accumulator = 0;
  private pendingDash = false;
  private hitStopRemaining = 0;
  private multiplierDecayTimer = 0;
  private afterimageTimer = 0;

  private createInitialPlayer(): PlayerState {
    return {
      pos: { x: ARENA_SIZE / 2, y: ARENA_SIZE / 2 },
      prevPos: { x: ARENA_SIZE / 2, y: ARENA_SIZE / 2 },
      heading: -Math.PI / 2,
      lastMoveDir: { x: 0, y: -1 },
      dashRemaining: 0,
      dashCooldownRemaining: 0,
      dashDir: { x: 0, y: -1 },
      grazeFlash: 0,
    };
  }

  startRun(mode: GameMode, seed: number, dateKey: string | null = null): void {
    this.mode = mode;
    this.seed = seed >>> 0;
    this.dateKey = mode === 'daily' ? dateKey : null;
    this.phase = 'playing';

    this.elapsed = 0;
    this.score = 0;
    this.multiplier = 1.0;
    this.maxMultiplier = 1.0;
    this.grazeCount = 0;
    this.shakeIntensity = 0;
    this.gridPulse = 0;
    this.accumulator = 0;
    this.pendingDash = false;
    this.hitStopRemaining = 0;
    this.multiplierDecayTimer = 0;
    this.afterimageTimer = 0;

    this.player = this.createInitialPlayer();
    this.hazards = [];
    this.particles = [];
    this.afterimages = [];

    this.rng = createPRNG(this.seed);
    this.visualRng = createPRNG(this.seed ^ 0x9e3779b9);
    this.spawner.reset(this.rng);
  }

  stepFrame(rawDt: number, input: InputState): SimEvent[] {
    const dt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DT);
    const events: SimEvent[] = [];

    if (this.phase === 'title') {
      this.updateVisualFX(dt);
      return events;
    }

    if (this.phase === 'hitstop') {
      this.hitStopRemaining -= dt;
      if (this.hitStopRemaining <= 0) {
        this.phase = 'gameover';
      }
      return events;
    }

    if (this.phase === 'gameover') {
      this.updateVisualFX(dt);
      return events;
    }

    if (input.dashPressed) {
      this.pendingDash = true;
    }

    this.accumulator += dt;

    while (this.accumulator + 1e-9 >= FIXED_DT) {
      this.accumulator = Math.max(0, this.accumulator - FIXED_DT);
      const dashNow = this.pendingDash;
      this.pendingDash = false;
      this.stepFixed(FIXED_DT, { ...input, dashPressed: dashNow }, events);
      if (this.phase !== 'playing') {
        this.accumulator = 0;
        this.pendingDash = false;
        break;
      }
    }

    return events;
  }

  getRunStats(): RunStats {
    return {
      mode: this.mode,
      dateKey: this.dateKey,
      score: Math.floor(this.score),
      elapsed: this.elapsed,
      maxMultiplier: Number(this.maxMultiplier.toFixed(2)),
      grazeCount: this.grazeCount,
    };
  }

  private stepFixed(dt: number, input: InputState, events: SimEvent[]): void {
    this.elapsed += dt;
    this.updateVisualFX(dt);

    // 1. Cooldowns & multiplier decay
    if (this.player.dashCooldownRemaining > 0) {
      this.player.dashCooldownRemaining = Math.max(0, this.player.dashCooldownRemaining - dt);
    }
    if (this.player.grazeFlash > 0) {
      this.player.grazeFlash = Math.max(0, this.player.grazeFlash - dt);
    }
    if (this.multiplierDecayTimer > 0) {
      this.multiplierDecayTimer -= dt;
    } else if (this.multiplier > 1.0) {
      this.multiplier = Math.max(1.0, this.multiplier - TUNING.multiplierDecayRate * dt);
    }

    // 2. Determine intent direction & trigger Phase Dash if requested
    const desiredDir = this.computeIntentDirection(input);
    if (desiredDir.x !== 0 || desiredDir.y !== 0) {
      this.player.lastMoveDir = desiredDir;
    }

    if (input.dashPressed && this.player.dashRemaining <= 0 && this.player.dashCooldownRemaining <= 0) {
      this.player.dashRemaining = TUNING.dashDuration;
      this.player.dashCooldownRemaining = TUNING.dashCooldown;
      const d =
        desiredDir.x !== 0 || desiredDir.y !== 0
          ? desiredDir
          : this.player.lastMoveDir;
      this.player.dashDir = normalize(d);
      if (this.player.dashDir.x === 0 && this.player.dashDir.y === 0) {
        this.player.dashDir = { x: 0, y: -1 };
      }
      this.player.heading = Math.atan2(this.player.dashDir.y, this.player.dashDir.x);
      this.afterimageTimer = 0;
      this.gridPulse = Math.min(1, this.gridPulse + 0.35);
      this.shakeIntensity = Math.max(this.shakeIntensity, 4);
      events.push({ type: 'dash' });
    }

    // 3. Move player with unified speed cap
    this.player.prevPos = { ...this.player.pos };
    const margin = TUNING.playerVisualRadius;
    const isDashingThisTick = this.player.dashRemaining > 0;

    if (isDashingThisTick) {
      this.player.dashRemaining = Math.max(0, this.player.dashRemaining - dt);
      const nextPos = {
        x: this.player.pos.x + this.player.dashDir.x * TUNING.dashSpeed * dt,
        y: this.player.pos.y + this.player.dashDir.y * TUNING.dashSpeed * dt,
      };
      this.player.pos = clampToArena(nextPos, margin);

      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.afterimageTimer = 0.025;
        this.afterimages.push({
          pos: { ...this.player.pos },
          heading: this.player.heading,
          life: 0.2,
          maxLife: 0.2,
        });
      }
    } else if (input.mode === 'pointer' && input.pointerTarget !== null) {
      const target = clampToArena(input.pointerTarget, margin);
      const dx = target.x - this.player.pos.x;
      const dy = target.y - this.player.pos.y;
      const dist = Math.hypot(dx, dy);
      const maxStep = TUNING.playerSpeed * dt;
      if (dist > 1e-4) {
        if (dist <= maxStep) {
          this.player.pos = target;
        } else {
          this.player.pos = clampToArena(
            {
              x: this.player.pos.x + (dx / dist) * maxStep,
              y: this.player.pos.y + (dy / dist) * maxStep,
            },
            margin,
          );
        }
        this.player.heading = Math.atan2(dy, dx);
      }
    } else if (desiredDir.x !== 0 || desiredDir.y !== 0) {
      const maxStep = TUNING.playerSpeed * dt;
      this.player.pos = clampToArena(
        {
          x: this.player.pos.x + desiredDir.x * maxStep,
          y: this.player.pos.y + desiredDir.y * maxStep,
        },
        margin,
      );
      this.player.heading = Math.atan2(desiredDir.y, desiredDir.x);
    }

    // 4. Spawn new deterministic waves
    const spawned = this.spawner.update(dt, this.elapsed, this.player.pos);
    if (spawned.hazards.length > 0) {
      this.hazards.push(...spawned.hazards);
    }
    for (const ev of spawned.events) {
      events.push({ type: ev });
    }

    // 5. Update hazards
    this.updateHazards(dt, events);

    // 6. Evaluate swept collision & vulnerable-only graze
    if (!isDashingThisTick) {
      for (const h of this.hazards) {
        if (h.telegraphRemaining > 0) continue;
        if (this.intersectsHazard(this.player.prevPos, this.player.pos, h, TUNING.playerCoreRadius)) {
          this.triggerDeath(events);
          return;
        }
      }

      for (const h of this.hazards) {
        if (h.telegraphRemaining > 0) continue;
        if (this.canGrazeHazard(h) && this.intersectsHazard(this.player.prevPos, this.player.pos, h, TUNING.playerGrazeRadius)) {
          this.markHazardGrazed(h);
          this.triggerGraze(events);
        }
      }
    }

    // 7. Accumulate survival score
    this.score += dt * 100 * this.multiplier;
  }

  private computeIntentDirection(input: InputState): Vec2 {
    if (input.mode === 'pointer' && input.pointerTarget !== null) {
      const dx = input.pointerTarget.x - this.player.pos.x;
      const dy = input.pointerTarget.y - this.player.pos.y;
      if (Math.hypot(dx, dy) > 2) {
        return normalize({ x: dx, y: dy });
      }
      return { x: 0, y: 0 };
    }
    return normalize(input.moveDir);
  }

  private updateHazards(dt: number, events: SimEvent[]): void {
    const alive: Hazard[] = [];
    const pad = 64;

    for (const h of this.hazards) {
      if (h.telegraphRemaining > 0) {
        h.telegraphRemaining = Math.max(0, h.telegraphRemaining - dt);
        if (h.kind === 'laser' && h.telegraphRemaining <= 0 && !h.fired) {
          h.fired = true;
          this.shakeIntensity = Math.max(this.shakeIntensity, 8);
          events.push({ type: 'laser_fire' });
        }
        alive.push(h);
        continue;
      }

      switch (h.kind) {
        case 'orb': {
          h.age += dt;
          h.pos.x += h.vel.x * dt;
          h.pos.y += h.vel.y * dt;
          if (
            h.pos.x >= -pad &&
            h.pos.x <= ARENA_SIZE + pad &&
            h.pos.y >= -pad &&
            h.pos.y <= ARENA_SIZE + pad &&
            h.age < 12
          ) {
            alive.push(h);
          }
          break;
        }

        case 'laser': {
          h.activeRemaining -= dt;
          if (h.grazeCooldown > 0) {
            h.grazeCooldown = Math.max(0, h.grazeCooldown - dt);
          }
          if (h.activeRemaining > 0) {
            alive.push(h);
          }
          break;
        }

        case 'seeker': {
          h.age += dt;
          if (h.homingRemaining > 0) {
            h.homingRemaining -= dt;
            const curAng = Math.atan2(h.vel.y, h.vel.x);
            const targetAng = Math.atan2(this.player.pos.y - h.pos.y, this.player.pos.x - h.pos.x);
            const diff = angleDiff(targetAng, curAng);
            const maxTurn = h.turnRate * dt;
            const nextAng = curAng + Math.max(-maxTurn, Math.min(maxTurn, diff));
            h.vel.x = Math.cos(nextAng) * h.speed;
            h.vel.y = Math.sin(nextAng) * h.speed;
          }
          h.pos.x += h.vel.x * dt;
          h.pos.y += h.vel.y * dt;
          if (
            h.pos.x >= -pad &&
            h.pos.x <= ARENA_SIZE + pad &&
            h.pos.y >= -pad &&
            h.pos.y <= ARENA_SIZE + pad &&
            h.age < 9
          ) {
            alive.push(h);
          }
          break;
        }

        case 'wall': {
          h.age += dt;
          if (h.variant === 'ring') {
            h.radius -= h.shrinkSpeed * dt;
            if (h.radius > 16) {
              alive.push(h);
            }
          } else {
            h.pos += h.speed * dt;
            if (h.pos >= -20 && h.pos <= ARENA_SIZE + 20) {
              alive.push(h);
            }
          }
          break;
        }
      }
    }

    this.hazards = alive;
  }

  private intersectsHazard(a: Vec2, b: Vec2, h: Hazard, playerRadius: number): boolean {
    switch (h.kind) {
      case 'orb':
      case 'seeker':
        return segmentIntersectsCircle(a, b, h.pos, h.radius + playerRadius);
      case 'laser':
        return segmentIntersectsBeam(a, b, h.a, h.b, h.halfWidth, playerRadius);
      case 'wall':
        if (h.variant === 'ring') {
          return segmentIntersectsClosingRing(
            a,
            b,
            h.center,
            h.radius,
            h.halfThickness,
            h.gapAngle,
            h.gapHalfAngle,
            playerRadius,
          );
        }
        return segmentIntersectsGateWall(
          a,
          b,
          h.axis,
          h.pos,
          h.halfThickness,
          h.gapCenter,
          h.gapHalfWidth,
          playerRadius,
        );
    }
  }

  private canGrazeHazard(h: Hazard): boolean {
    if (h.kind === 'laser') return h.grazeCooldown <= 0;
    return !h.grazed;
  }

  private markHazardGrazed(h: Hazard): void {
    if (h.kind === 'laser') {
      h.grazeCooldown = TUNING.laserGrazeThrottle;
    } else {
      h.grazed = true;
    }
  }

  private triggerGraze(events: SimEvent[]): void {
    this.grazeCount += 1;
    this.multiplier = Math.min(
      TUNING.maxMultiplier,
      Number((this.multiplier + TUNING.multiplierGrazeStep).toFixed(4)),
    );
    if (this.multiplier > this.maxMultiplier) {
      this.maxMultiplier = this.multiplier;
    }
    this.multiplierDecayTimer = TUNING.multiplierDecayDelay;
    this.player.dashCooldownRemaining = Math.max(
      0,
      this.player.dashCooldownRemaining - TUNING.grazeCooldownRefund,
    );
    this.player.grazeFlash = 0.16;
    this.gridPulse = Math.min(1, this.gridPulse + 0.35);
    this.score += 50 * this.multiplier;

    for (let i = 0; i < 6; i++) {
      const ang = this.visualRng.range(0, Math.PI * 2);
      const spd = this.visualRng.range(110, 280);
      this.particles.push({
        pos: { ...this.player.pos },
        vel: { x: Math.cos(ang) * spd, y: Math.sin(ang) * spd },
        life: 0.28,
        maxLife: 0.28,
        size: this.visualRng.range(2.2, 4.2),
        color: PALETTE.gold,
      });
    }

    events.push({ type: 'graze', multiplier: this.multiplier });
  }

  private triggerDeath(events: SimEvent[]): void {
    this.phase = 'hitstop';
    this.hitStopRemaining = TUNING.hitStopDuration;
    this.shakeIntensity = 18;
    this.gridPulse = 1;

    for (let i = 0; i < 32; i++) {
      const ang = this.visualRng.range(0, Math.PI * 2);
      const spd = this.visualRng.range(80, 480);
      const life = this.visualRng.range(0.35, 0.75);
      this.particles.push({
        pos: { ...this.player.pos },
        vel: { x: Math.cos(ang) * spd, y: Math.sin(ang) * spd },
        life,
        maxLife: life,
        size: this.visualRng.range(2.5, 6),
        color: i % 4 === 0 ? PALETTE.text : PALETTE.player,
      });
    }

    events.push({ type: 'death' });
  }

  private updateVisualFX(dt: number): void {
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - 42 * dt);
    }
    if (this.gridPulse > 0) {
      this.gridPulse = Math.max(0, this.gridPulse - 2.2 * dt);
    }

    let pWrite = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life > 0) {
        p.pos.x += p.vel.x * dt;
        p.pos.y += p.vel.y * dt;
        p.vel.x *= Math.pow(0.08, dt);
        p.vel.y *= Math.pow(0.08, dt);
        this.particles[pWrite++] = p;
      }
    }
    this.particles.length = pWrite;

    let aWrite = 0;
    for (let i = 0; i < this.afterimages.length; i++) {
      const a = this.afterimages[i];
      a.life -= dt;
      if (a.life > 0) {
        this.afterimages[aWrite++] = a;
      }
    }
    this.afterimages.length = aWrite;
  }
}
