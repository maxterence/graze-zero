import { describe, it, expect } from 'vitest';
import { createPRNG } from '../src/core/prng';
import { WaveSpawner } from '../src/core/spawner';
import { TUNING } from '../src/types';

describe('WaveSpawner', () => {
  it('generates identical hazard sequences for identical seed and player positions', () => {
    const run = () => {
      const spawner = new WaveSpawner(createPRNG(9999));
      const all = [];
      for (let i = 0; i < 600; i++) {
        all.push(...spawner.update(0.05, i * 0.05, { x: 400, y: 400 }).hazards);
      }
      return all;
    };
    const first = run();
    const second = run();
    expect(first.length).toBeGreaterThan(15);
    expect(first).toEqual(second);
  });

  it('never spawns an immediately lethal hazard or spawns directly on top of the player', () => {
    const spawner = new WaveSpawner(createPRNG(777));
    const player = { x: 60, y: 60 }; // corner camping edge case
    for (let i = 0; i < 1200; i++) {
      const { hazards } = spawner.update(0.05, i * 0.05, player);
      for (const h of hazards) {
        expect(h.telegraphRemaining).toBeGreaterThan(0);
        if (h.kind === 'orb' || h.kind === 'seeker') {
          const dist = Math.hypot(h.pos.x - player.x, h.pos.y - player.y);
          expect(dist).toBeGreaterThanOrEqual(TUNING.minSpawnClearance - 1e-6);
        }
      }
    }
  });

  it('introduces all 4 hazard families and increases spawn pressure across escalation tiers', () => {
    const spawner = new WaveSpawner(createPRNG(2026));
    const earlyKinds = new Set<string>();
    const allKinds = new Set<string>();
    let earlyCount = 0;
    let lateCount = 0;

    for (let i = 0; i < 2000; i++) {
      const t = i * 0.05; // 0s to 100s
      const { hazards } = spawner.update(0.05, t, { x: 400, y: 400 });
      for (const h of hazards) {
        allKinds.add(h.kind);
        if (t < 15) {
          earlyKinds.add(h.kind);
          earlyCount++;
        } else if (t >= 75 && t < 90) {
          lateCount++;
        }
      }
    }

    expect(earlyKinds.size).toBeGreaterThanOrEqual(1);
    expect(allKinds).toEqual(new Set(['orb', 'laser', 'seeker', 'wall']));
    expect(lateCount).toBeGreaterThan(earlyCount);
  });
});
