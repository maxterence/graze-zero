import { describe, it, expect } from 'vitest';
import { GameSimulation } from '../src/core/simulation';
import { FIXED_DT, TUNING, InputState } from '../src/types';

const idleInput = (): InputState => ({
  moveDir: { x: 0, y: 0 },
  pointerTarget: null,
  dashPressed: false,
  mode: 'keyboard',
});

describe('GameSimulation', () => {
  it('enforces the same max movement speed ceiling for keyboard and pointer virtual target', () => {
    const simKey = new GameSimulation();
    simKey.startRun('endless', 100);
    const simPtr = new GameSimulation();
    simPtr.startRun('endless', 100);

    for (let i = 0; i < 30; i++) {
      simKey.stepFrame(FIXED_DT, { ...idleInput(), moveDir: { x: 1, y: 0 } });
      simPtr.stepFrame(FIXED_DT, { ...idleInput(), pointerTarget: { x: 800, y: 400 }, mode: 'pointer' });
    }
    const maxDist = TUNING.playerSpeed * (30 * FIXED_DT) + 1e-3;
    expect(simKey.player.pos.x - 400).toBeLessThanOrEqual(maxDist);
    expect(simPtr.player.pos.x - 400).toBeLessThanOrEqual(maxDist);
    expect(Math.abs(simKey.player.pos.x - simPtr.player.pos.x)).toBeLessThan(1);
  });

  it('awards graze multiplier and dash cooldown refund once per hazard when vulnerable', () => {
    const sim = new GameSimulation();
    sim.startRun('endless', 1);
    sim.player.dashCooldownRemaining = 2.0;
    // Place an active orb passing through the graze ring (20u away, outside 6u core, inside 34u graze)
    sim.hazards.push({
      id: 9001,
      kind: 'orb',
      pos: { x: 420, y: 400 },
      vel: { x: 0, y: 0 },
      radius: 6,
      telegraphRemaining: 0,
      age: 0,
      grazed: false,
    });

    const events1 = sim.stepFrame(FIXED_DT, idleInput());
    expect(events1.some((e) => e.type === 'graze')).toBe(true);
    expect(sim.grazeCount).toBe(1);
    expect(sim.multiplier).toBeCloseTo(1 + TUNING.multiplierGrazeStep, 5);
    expect(sim.player.dashCooldownRemaining).toBeLessThan(2.0 - TUNING.grazeCooldownRefund + 0.02);

    // Second tick on same orb does not re-trigger graze
    const events2 = sim.stepFrame(FIXED_DT, idleInput());
    expect(events2.some((e) => e.type === 'graze')).toBe(false);
    expect(sim.grazeCount).toBe(1);
  });

  it('grants dash invulnerability through lethal hazards AND disables graze while dashing', () => {
    const sim = new GameSimulation();
    sim.startRun('endless', 2);
    sim.hazards.push({
      id: 9002,
      kind: 'orb',
      pos: { x: 412, y: 400 },
      vel: { x: 0, y: 0 },
      radius: 10,
      telegraphRemaining: 0,
      age: 0,
      grazed: false,
    });

    const events = sim.stepFrame(FIXED_DT, { ...idleInput(), moveDir: { x: 1, y: 0 }, dashPressed: true });
    expect(events.some((e) => e.type === 'dash')).toBe(true);
    expect(sim.phase).toBe('playing');
    expect(sim.player.dashRemaining).toBeGreaterThan(0);
    expect(sim.grazeCount).toBe(0);
    expect(sim.multiplier).toBe(1);
  });

  it('triggers 60ms hit-stop then transitions to gameover on lethal hit, and resets cleanly', () => {
    const sim = new GameSimulation();
    sim.startRun('endless', 3);
    sim.hazards.push({
      id: 9003,
      kind: 'orb',
      pos: { x: 400, y: 400 },
      vel: { x: 0, y: 0 },
      radius: 8,
      telegraphRemaining: 0,
      age: 0,
      grazed: false,
    });

    const hitEvents = sim.stepFrame(FIXED_DT, idleInput());
    expect(hitEvents.some((e) => e.type === 'death')).toBe(true);
    expect(sim.phase).toBe('hitstop');

    // Advance past 60ms hitstop
    sim.stepFrame(0.05, idleInput());
    sim.stepFrame(0.02, idleInput());
    expect(sim.phase).toBe('gameover');

    // Instant reset
    sim.startRun('daily', 555, '2026-12-22');
    expect(sim.phase).toBe('playing');
    expect(sim.hazards).toHaveLength(0);
    expect(sim.elapsed).toBe(0);
    expect(sim.score).toBe(0);
    expect(sim.grazeCount).toBe(0);
  });

  it('clamps huge tab-background dt spikes so hazards cannot teleport', () => {
    const sim = new GameSimulation();
    sim.startRun('endless', 4);
    sim.hazards.push({
      id: 9004,
      kind: 'orb',
      pos: { x: 100, y: 100 },
      vel: { x: 200, y: 0 },
      radius: 6,
      telegraphRemaining: 0,
      age: 0,
      grazed: false,
    });

    sim.stepFrame(5.0, idleInput());
    // Clamped to MAX_FRAME_DT (0.05s) -> orb moves at most 10 units
    const orb = sim.hazards[0];
    expect(orb.kind).toBe('orb');
    if (orb.kind === 'orb') {
      expect(orb.pos.x).toBeLessThanOrEqual(110.5);
    }
    expect(sim.elapsed).toBeLessThanOrEqual(0.06);
  });

  it('catches swept crossing of an active thin laser beam without tunneling', () => {
    const sim = new GameSimulation();
    sim.startRun('endless', 5);
    sim.player.pos = { x: 398, y: 400 };
    sim.player.prevPos = { x: 398, y: 400 };
    sim.hazards.push({
      id: 9005,
      kind: 'laser',
      a: { x: 400, y: 0 },
      b: { x: 400, y: 800 },
      halfWidth: 2,
      telegraphRemaining: 0,
      telegraphTotal: 0.7,
      activeRemaining: 0.3,
      activeTotal: 0.3,
      fired: true,
      grazeCooldown: 0,
    });

    const events = sim.stepFrame(FIXED_DT, { ...idleInput(), moveDir: { x: 1, y: 0 } });
    expect(events.some((e) => e.type === 'death')).toBe(true);
    expect(sim.phase).toBe('hitstop');
  });

  it('preserves dashPressed across sub-FIXED_DT high-refresh frames (240Hz)', () => {
    const sim = new GameSimulation();
    sim.startRun('endless', 6);
    const halfStep = FIXED_DT * 0.5; // 240Hz frame (< FIXED_DT)

    const e1 = sim.stepFrame(halfStep, { ...idleInput(), moveDir: { x: 1, y: 0 }, dashPressed: true });
    expect(e1).toHaveLength(0); // accumulator not yet >= FIXED_DT

    const e2 = sim.stepFrame(halfStep, { ...idleInput(), moveDir: { x: 1, y: 0 }, dashPressed: false });
    expect(e2.some((e) => e.type === 'dash')).toBe(true);
    expect(sim.player.dashRemaining).toBeGreaterThan(0);
  });

  it('remains invulnerable and disables graze on the final partial dash tick', () => {
    const sim = new GameSimulation();
    sim.startRun('endless', 7);
    // Start dash on tick 1
    sim.stepFrame(FIXED_DT, { ...idleInput(), moveDir: { x: 1, y: 0 }, dashPressed: true });
    // Advance 20 more ticks (total 21 ticks = 0.175s; 0.005s remaining < FIXED_DT)
    for (let i = 0; i < 20; i++) {
      sim.stepFrame(FIXED_DT, idleInput());
    }
    expect(sim.player.dashRemaining).toBeGreaterThan(0);
    expect(sim.player.dashRemaining).toBeLessThan(FIXED_DT);

    // Place a lethal orb directly in front of the player on the final dash tick
    sim.hazards = [
      {
        id: 9010,
        kind: 'orb',
        pos: { x: sim.player.pos.x + 5, y: sim.player.pos.y },
        vel: { x: 0, y: 0 },
        radius: 10,
        telegraphRemaining: 0,
        age: 0,
        grazed: false,
      },
    ];

    const finalEvents = sim.stepFrame(FIXED_DT, idleInput());
    expect(finalEvents.some((e) => e.type === 'death')).toBe(false);
    expect(sim.phase).toBe('playing');
    expect(sim.grazeCount).toBe(0);
  });

  it('forces a stationary AFK player to move within 3.5s across 20 different seeds', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const sim = new GameSimulation();
      sim.startRun('endless', seed);
      let died = false;
      for (let i = 0; i < 70; i++) {
        sim.stepFrame(0.05, idleInput());
        if (sim.phase === 'hitstop' || sim.phase === 'gameover') {
          died = true;
          break;
        }
      }
      expect(died, `AFK player survived 3.5s on seed ${seed}`).toBe(true);
    }
  });
});
