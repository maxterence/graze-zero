# GRAZE ZERO Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **GRAZE ZERO**, a high-challenge, instant-restart Neon Vector web arcade game (Endless + deterministic UTC Daily Challenge) with dual-platform mobile touch and desktop keyboard/mouse controls, procedural Web Audio SFX, local persistence + share cards, and zero-config static deployment to Vercel.

**Architecture:** Pure Vite + TypeScript + HTML5 Canvas 2D application with strict separation between deterministic simulation (`src/core/`), procedural Web Audio (`src/audio/`), local persistence & sharing (`src/storage/`), dual-platform input/layout (`src/input/`), and DPR-aware Neon Vector rendering (`src/render/`). The simulation runs on a fixed `1/120s` logical timestep inside a fixed `800 × 800` square arena so Daily Seed runs play identically across portrait phones, landscape tablets, and desktop monitors.

**Tech Stack:** Vite 6, TypeScript 5, HTML5 Canvas 2D, Web Audio API, Vitest (unit tests), Vercel static hosting (`dist/`).

**Spec:** `docs/superpowers/specs/2026-12-22-graze-zero-design.md`

## Global Constraints

- Zero external image or audio assets; visuals are pure Canvas 2D Neon Vector geometry and audio is pure procedural Web Audio API.
- Fixed logical square arena: `800 × 800` units scaled uniformly to fit any viewport (portrait or landscape) with a crisp neon border.
- Palette: void background `#070912`, player/safe `#00F5FF`, lethal hazards `#FF2A6D`, warning telegraphs `#FF5E7E`, graze/multiplier/dash-ready `#FFD166`.
- Unified max movement speed ceiling across keyboard, touch relative drag, and mouse steering; instant acceleration (zero floaty inertia) with swept segment collision checks.
- Phase Dash: ~`0.18s` invulnerability frames; **graze is disabled during dash invulnerability (`!isDashing`)**.
- Mobile touch: primary finger relative drag (`~1.25x` sensitivity) anywhere outside the Dash button; Dash triggered by (1) second-finger tap anywhere while dragging OR (2) dedicated Dash button (bottom-right below arena in portrait, bottom-right side margin in landscape); NO double-tap dash; `touch-action: none` to block browser scroll/zoom/pull-to-refresh.
- Instant restart transition `< 0.15s` on `Space` / `R` / 1-tap retry / arena tap after hit-stop freeze (`60ms`).
- Avoid per-bullet `shadowBlur`; use layered strokes and additive blending (`lighter`) to hold 60/120fps on mobile.
- Static Vercel deployment (`vite build` → `dist/`), no backend or database in v1.

## Review Focus

1. **Tab-background `dt` spike:** Resuming a backgrounded tab can deliver a multi-second `dt`; simulation must clamp incoming frame `dt` (`<= 0.05s`) so hazards never teleport or skip telegraphs (tested in Task 4).
2. **High-speed collision tunneling:** Fast movement or dash end frames can cross thin lasers or walls in one tick; collision checks must use swept segments (`prevPos -> pos`) rather than end-point-only checks (tested in Task 2 & Task 4).
3. **Mobile thumb lift & reposition:** Lifting the primary thumb and touching elsewhere must not snap the player to the new finger position and must never trigger an accidental dash (tested in Task 6).
4. **Unfair zero-telegraph / on-player spawns:** Hazards must never spawn already lethal or inside a minimum safety radius around the player (tested in Task 3).
5. **Blocked or corrupt `localStorage`:** Private browsing restrictions or malformed JSON in `localStorage` must never throw or break boot/game-over screens (tested in Task 5).

---

## File Structure

- `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `vercel.json`, `.gitignore`, `index.html` — Build, test, and Vercel static hosting config.
- `src/types.ts` — Shared constants, palette, tuning parameters, and all domain interfaces.
- `src/core/prng.ts` — Seedable Mulberry32 PRNG, string hashing, and UTC Daily Seed utilities.
- `src/core/math.ts` — 2D vector math, arena clamping, and swept segment collision/graze geometry for orbs, beams, seekers, and walls.
- `src/core/spawner.ts` — Deterministic wave choreography across 4 hazard families and 4 time-based escalation tiers.
- `src/core/simulation.ts` — Fixed-timestep simulation loop, unified-speed movement, dash/graze/multiplier state machine, hit-stop, particles, afterimages, and event emission.
- `src/storage/progress.ts` — Resilient `localStorage` persistence for Endless bests, Daily bests by UTC date, and mute preference.
- `src/storage/share.ts` — Challenge share text/card generator and Web Share / Clipboard wrapper.
- `src/audio/synth.ts` — Procedural Web Audio synthesizer (dash, pitch-scaled graze, laser warn/fire, death shatter) with first-gesture unlock.
- `src/input/controller.ts` — Responsive `ViewportLayout` calculator and multi-touch / keyboard / mouse input state manager.
- `src/render/renderer.ts` — DPR-scaled Canvas 2D Neon Vector renderer with reactive grid, layered glow strokes, telegraphs, particles, and screen shake.
- `src/style.css` — Minimal full-viewport dark neon layout, `touch-action: none`, HUD, title overlay, mobile dash pad, and game-over modal.
- `src/main.ts` — Application entry wiring RAF loop, simulation, renderer, input controller, audio synth, HUD updates, and instant-restart flows.

---

### Task 1: Project Scaffolding, Shared Types & Deterministic PRNG

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `vitest.config.ts`
- Create: `vercel.json`
- Create: `.gitignore`
- Create: `src/types.ts`
- Create: `src/core/prng.ts`
- Test: `tests/prng.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `src/types.ts`: `ARENA_SIZE = 800`, `FIXED_DT = 1 / 120`, `MAX_FRAME_DT = 0.05`, `PALETTE`, `TUNING`, `Vec2`, `GameMode`, `GamePhase`, `PlayerState`, `OrbHazard`, `LaserHazard`, `SeekerHazard`, `WallHazard`, `Hazard`, `Particle`, `Afterimage`, `SimEvent`, `InputState`, `RunStats`, `SavedProgress`, `DailyRecord`, `ViewportLayout`
  - `src/core/prng.ts`: `interface PRNG { next(): number; range(min: number, max: number): number; int(min: number, max: number): number; pick<T>(items: readonly T[]): T }`, `hashSeed(input: string): number`, `createPRNG(seed: number): PRNG`, `getUtcDateKey(date?: Date): string`, `getDailySeed(dateKey: string): number`

- [ ] **Step 1: Initialize project configuration files and install dev dependencies**

Create `package.json` (Vite 6, TypeScript 5, Vitest 3, `jsdom` for input/storage tests; scripts `dev`, `build`, `preview`, `test`), `tsconfig.json` (strict TS, `ES2022`, `DOM`, `bundler` moduleResolution), `vite.config.ts`, `vitest.config.ts`, `vercel.json` (`{ "buildCommand": "npm run build", "outputDirectory": "dist" }`), and `.gitignore` (`node_modules`, `dist`, `.vercel`). Run `npm install` and verify `git init`.

- [ ] **Step 2: Define shared constants and domain types in `src/types.ts`**

Export:
- `ARENA_SIZE = 800`, `FIXED_DT = 1 / 120`, `MAX_FRAME_DT = 0.05`
- `PALETTE = { bg: '#070912', grid: '#11182E', border: '#1E2D4D', player: '#00F5FF', lethal: '#FF2A6D', telegraph: '#FF5E7E', gold: '#FFD166', text: '#F0F6FF' } as const`
- `TUNING`: `playerSpeed: 420`, `dashSpeed: 1180`, `dashDuration: 0.18`, `dashCooldown: 2.4`, `grazeCooldownRefund: 0.35`, `playerCoreRadius: 6`, `playerVisualRadius: 14`, `playerGrazeRadius: 34`, `maxMultiplier: 8.0`, `multiplierGrazeStep: 0.25`, `multiplierDecayDelay: 2.5`, `multiplierDecayRate: 0.6`, `hitStopDuration: 0.06`, `dragSensitivity: 1.25`, `minSpawnClearance: 130`
- Types for `Vec2`, `GameMode` (`'endless' | 'daily'`), `GamePhase` (`'title' | 'playing' | 'hitstop' | 'gameover'`), `PlayerState`, discriminated union `Hazard` (`kind: 'orb' | 'laser' | 'seeker' | 'wall'`), `Particle`, `Afterimage`, `SimEvent`, `InputState`, `RunStats`, `SavedProgress`, `ViewportLayout`.

- [ ] **Step 3: Write the failing PRNG tests in `tests/prng.test.ts`**

```ts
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
```

- [ ] **Step 4: Run tests to verify failure**

Run: `npx vitest run tests/prng.test.ts`
Expected: FAIL because `src/core/prng.ts` does not exist yet.

- [ ] **Step 5: Implement `src/core/prng.ts`**

Implement FNV-1a 32-bit `hashSeed(input: string): number`, Mulberry32 `createPRNG(seed: number): PRNG`, `getUtcDateKey(date = new Date()): string`, and `getDailySeed(dateKey: string): number` (`hashSeed(\`graze-zero:${dateKey}\`)`).

- [ ] **Step 6: Run tests to verify pass**

Run: `npx vitest run tests/prng.test.ts`
Expected: PASS (4/4).

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json tsconfig.json vite.config.ts vitest.config.ts vercel.json .gitignore src/types.ts src/core/prng.ts tests/prng.test.ts
git commit -m "chore: scaffold Vite TypeScript project, core types, and deterministic PRNG"
```

---

### Task 2: Swept Geometry & Hazard Collision / Graze Math

**Files:**
- Create: `src/core/math.ts`
- Test: `tests/math.test.ts`

**Interfaces:**
- Consumes: `ARENA_SIZE`, `Vec2` from `src/types.ts`
- Produces:
  - `clampToArena(p: Vec2, margin: number): Vec2`
  - `normalize(v: Vec2): Vec2`
  - `distPointToSegmentSq(p: Vec2, a: Vec2, b: Vec2): number`
  - `segmentIntersectsCircle(a: Vec2, b: Vec2, center: Vec2, radius: number): boolean`
  - `segmentIntersectsBeam(a: Vec2, b: Vec2, beamA: Vec2, beamB: Vec2, beamHalfWidth: number, radius: number): boolean`
  - `segmentIntersectsClosingRing(a: Vec2, b: Vec2, center: Vec2, ringRadius: number, halfThickness: number, gapAngle: number, gapHalfAngle: number, playerRadius: number): boolean`
  - `segmentIntersectsGateWall(a: Vec2, b: Vec2, axis: 'horizontal' | 'vertical', pos: number, halfThickness: number, gapCenter: number, gapHalfWidth: number, playerRadius: number): boolean`

- [ ] **Step 1: Write the failing geometry & anti-tunneling tests in `tests/math.test.ts`**

```ts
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
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/math.test.ts`
Expected: FAIL because `src/core/math.ts` does not exist.

- [ ] **Step 3: Implement `src/core/math.ts`**

Implement segment-to-point distance squared, segment-to-segment distance squared (for `segmentIntersectsBeam`), angle-wrapping check + radial interval intersection for `segmentIntersectsClosingRing`, and axis-crossing / gap-interval check for `segmentIntersectsGateWall` (evaluating both endpoints and the exact crossing point so fast sweeps never skip a thin wall).

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run tests/math.test.ts`
Expected: PASS (5/5).

- [ ] **Step 5: Commit**

```bash
git add src/core/math.ts tests/math.test.ts
git commit -m "feat: add swept collision and graze geometry math"
```

---

### Task 3: Deterministic Wave Spawner & Difficulty Escalation

**Files:**
- Create: `src/core/spawner.ts`
- Test: `tests/spawner.test.ts`

**Interfaces:**
- Consumes: `ARENA_SIZE`, `TUNING`, `Hazard`, `Vec2` from `src/types.ts`; `PRNG` from `src/core/prng.ts`
- Produces:
  - `export class WaveSpawner { constructor(rng: PRNG); reset(rng: PRNG): void; update(dt: number, elapsed: number, playerPos: Vec2): { hazards: Hazard[]; events: Array<'laser_warn'> } }`

- [ ] **Step 1: Write the failing spawner tests in `tests/spawner.test.ts`**

```ts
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
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/spawner.test.ts`
Expected: FAIL because `src/core/spawner.ts` does not exist.

- [ ] **Step 3: Implement `WaveSpawner` in `src/core/spawner.ts`**

Implement 4 deterministic pattern families driven solely by `PRNG`:
- **Orbs** (`telegraphRemaining: 0.35s` spawn marker at edge before moving): aimed fan spread, radial burst from safe perimeter point, spiral emitter burst.
- **Lasers** (`telegraphRemaining: 0.85s` down to `0.65s` at high tier, `activeDuration: 0.35s`): crosshair through/near player or sweeping edge-to-edge pair. Emits `'laser_warn'`.
- **Seekers** (`telegraphRemaining: 0.4s`, homing duration `1.4s`, gentle turn rate): triangular darts launched from perimeter points at least `TUNING.minSpawnClearance` away from player.
- **Walls** (`telegraphRemaining: 0.65s`): either a closing ring with a generous angular gap (`>= 0.55 rad`) or a sweeping horizontal/vertical gate bar with a clear safe gap (`>= 130` units).

Escalation tiers matching spec:
- `0–15s`: warm-up (aimed orb fans + single crosshair lasers, relaxed cadence `1.65s`).
- `15–45s`: combined patterns (+ seekers + sweeping gate walls, cadence `1.25s`).
- `45–90s`: high-speed overlaps (+ closing rings + multi-laser crosshairs + spiral bursts, cadence `0.92s`).
- `90s+`: overdrive intensity (faster projectile speeds, shorter telegraphs within fair floor `>= 0.55s`, cadence `0.72s`).

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run tests/spawner.test.ts`
Expected: PASS (3/3).

- [ ] **Step 5: Commit**

```bash
git add src/core/spawner.ts tests/spawner.test.ts
git commit -m "feat: implement deterministic wave spawner with telegraphs and escalation"
```

---

### Task 4: Fixed-Timestep Simulation, Graze-Dash Loop & Speed-Capped Controls

**Files:**
- Create: `src/core/simulation.ts`
- Test: `tests/simulation.test.ts`

**Interfaces:**
- Consumes: `ARENA_SIZE`, `FIXED_DT`, `MAX_FRAME_DT`, `TUNING`, `GameMode`, `GamePhase`, `Hazard`, `InputState`, `PlayerState`, `Particle`, `Afterimage`, `RunStats`, `SimEvent` from `src/types.ts`; `createPRNG` from `src/core/prng.ts`; collision helpers from `src/core/math.ts`; `WaveSpawner` from `src/core/spawner.ts`
- Produces:
  - `export class GameSimulation` with:
    - `phase: GamePhase`, `mode: GameMode`, `seed: number`, `dateKey: string | null`, `elapsed: number`, `score: number`, `multiplier: number`, `maxMultiplier: number`, `grazeCount: number`, `shakeIntensity: number`, `player: PlayerState`, `hazards: Hazard[]`, `particles: Particle[]`, `afterimages: Afterimage[]`
    - `startRun(mode: GameMode, seed: number, dateKey?: string | null): void`
    - `stepFrame(rawDt: number, input: InputState): SimEvent[]`
    - `getRunStats(): RunStats`

- [ ] **Step 1: Write the failing simulation tests in `tests/simulation.test.ts`**

```ts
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
    expect(sim.hazards[0].pos.x).toBeLessThanOrEqual(110.5);
    expect(sim.elapsed).toBeLessThanOrEqual(0.06);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/simulation.test.ts`
Expected: FAIL because `src/core/simulation.ts` does not exist.

- [ ] **Step 3: Implement `GameSimulation` in `src/core/simulation.ts`**

Implement fixed-timestep accumulator (`Math.min(rawDt, MAX_FRAME_DT)` stepped by `FIXED_DT`), player movement (keyboard vector OR chasing `pointerTarget` at `TUNING.playerSpeed`), Phase Dash (`dashDuration = 0.18s`, `dashSpeed = 1180`, `dashCooldown = 2.4s`, spawns cyan afterimages every ~0.025s), hazard movement/lifetime updates (orb straight motion, laser telegraph→active→expire emitting `laser_fire`, seeker homing turn toward player during homing window, wall ring shrink / gate sweep), swept segment core collision & vulnerable-only graze evaluation (per-hazard dedup for orbs/seekers/walls and `0.15s` throttle for continuous active laser beams), score accumulation (`dt * 100 * multiplier` + `50 * multiplier` per graze), multiplier decay after `multiplierDecayDelay`, hit-stop timer (`0.06s`), particle pool (gold sparks on graze, cyan shatter burst on death), and screen shake decay.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run tests/simulation.test.ts`
Expected: PASS (5/5).

- [ ] **Step 5: Commit**

```bash
git add src/core/simulation.ts tests/simulation.test.ts
git commit -m "feat: implement fixed-timestep simulation with graze-dash loop and speed cap"
```

---

### Task 5: Local Persistence, Share Card & Procedural Web Audio Synth

**Files:**
- Create: `src/storage/progress.ts`
- Create: `src/storage/share.ts`
- Create: `src/audio/synth.ts`
- Test: `tests/storage.test.ts`
- Test: `tests/share.test.ts`

**Interfaces:**
- Consumes: `RunStats`, `SavedProgress`, `SimEvent` from `src/types.ts`
- Produces:
  - `src/storage/progress.ts`: `loadProgress(storage?: Pick<Storage, 'getItem'>): SavedProgress`, `recordRunResult(stats: RunStats, storage?: Pick<Storage, 'getItem' | 'setItem'>): { progress: SavedProgress; isNewBest: boolean }`, `loadMuted(storage?: Pick<Storage, 'getItem'>): boolean`, `saveMuted(muted: boolean, storage?: Pick<Storage, 'setItem'>): void`
  - `src/storage/share.ts`: `formatShareText(stats: RunStats, url: string): string`, `shareRunResult(stats: RunStats, url: string): Promise<'shared' | 'copied' | 'failed'>`
  - `src/audio/synth.ts`: `export class SoundEngine { constructor(muted?: boolean); unlock(): void; setMuted(muted: boolean): void; isMuted(): boolean; handleEvents(events: readonly SimEvent[]): void }`

- [ ] **Step 1: Write failing tests in `tests/storage.test.ts` and `tests/share.test.ts`**

`tests/storage.test.ts`:
- Saves Endless best score, best time, highest multiplier, and increments `totalRuns`; returns `isNewBest: true` only when score beats prior best.
- Saves Daily best keyed by `dateKey` (`YYYY-MM-DD`) independently from Endless best.
- Gracefully returns clean defaults when `storage.getItem` returns malformed JSON or throws `SecurityError`.
- Persists and reads mute toggle safely even if `storage.setItem` throws.

`tests/share.test.ts`:
- `formatShareText` for a Daily run includes `GRAZE ZERO`, `DAILY #2026-12-22`, formatted score, formatted survival time (`MM:SS.d`), max multiplier (`x4.5`), graze count, and the provided URL.
- `formatShareText` for an Endless run includes `ENDLESS` instead of a daily date tag.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/storage.test.ts tests/share.test.ts`
Expected: FAIL because modules do not exist.

- [ ] **Step 3: Implement `src/storage/progress.ts`, `src/storage/share.ts`, and `src/audio/synth.ts`**

- `progress.ts`: Wrap all `localStorage` access in `try/catch`; validate parsed shape before using.
- `share.ts`: Format compact neon-arcade emoji challenge text; in `shareRunResult`, try `navigator.share` on mobile/supported browsers (catching `AbortError`), falling back to `navigator.clipboard.writeText`.
- `synth.ts`: Lazy `AudioContext` created/resumed on `unlock()`. Procedural oscillators & filtered white-noise buffer for:
  - `'dash'`: band-pass noise whoosh + quick downward pitch sweep (`680Hz → 180Hz`, `0.14s`).
  - `'graze'`: crisp triangle/sine ping whose base frequency rises with `event.multiplier` (`620Hz + multiplier * 95Hz`, `0.065s`).
  - `'laser_warn'`: subtle low tension hum (`190Hz → 260Hz`, `0.18s`).
  - `'laser_fire'`: sharp sawtooth zap + short noise punch (`0.16s`).
  - `'death'`: sub-bass drop (`150Hz → 35Hz`, `0.38s`) + low-pass filtered shatter noise.

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run tests/storage.test.ts tests/share.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/storage/progress.ts src/storage/share.ts src/audio/synth.ts tests/storage.test.ts tests/share.test.ts
git commit -m "feat: add resilient local storage, share card formatter, and Web Audio synth"
```

---

### Task 6: Dual-Platform Input Controller, Neon Vector Renderer, UI Shell & Vercel Build

**Files:**
- Create: `src/input/controller.ts`
- Create: `src/render/renderer.ts`
- Create: `src/style.css`
- Create: `index.html`
- Create: `src/main.ts`
- Test: `tests/input.test.ts`

**Interfaces:**
- Consumes: All modules from Tasks 1–5
- Produces:
  - `src/input/controller.ts`: `computeViewportLayout(viewportWidth: number, viewportHeight: number): ViewportLayout`, `export class RelativeTouchTracker { ... }`, `export class InputController { attach(): void; detach(): void; setLayout(layout: ViewportLayout): void; syncAnchor(playerPos: Vec2): void; triggerDashFromButton(): void; consumeInput(playerPos: Vec2): InputState; isTouchDevice(): boolean }`
  - `src/render/renderer.ts`: `export class GameRenderer { constructor(canvas: HTMLCanvasElement); resize(layout: ViewportLayout, dpr: number): void; render(sim: GameSimulation, layout: ViewportLayout, timeSec: number): void }`
  - Complete runnable web app in `index.html`, `src/style.css`, `src/main.ts`

- [ ] **Step 1: Write failing layout & multi-touch input tests in `tests/input.test.ts`**

```ts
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
    const tracker = new RelativeTouchTracker(ARENA_SIZE / 400); // scale 2 logical units per px
    tracker.onTouchStart(1, 100, 500, { x: 400, y: 400 });
    tracker.onTouchMove(1, 140, 500); // +40px -> +40 * 2 * 1.25 = +100 logical units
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
```

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/input.test.ts`
Expected: FAIL because `src/input/controller.ts` does not exist.

- [ ] **Step 3: Implement `src/input/controller.ts`**

Export `computeViewportLayout`, `RelativeTouchTracker`, and `InputController`:
- `computeViewportLayout` computes top HUD clearance (~56px), square `arenaRect` fitted uniformly within viewport margins, and non-overlapping `dashPadRect` (bottom-right below arena in portrait, bottom-right margin in landscape).
- `RelativeTouchTracker` handles multi-touch pointer IDs cleanly: primary pointer = relative drag (`1.25x` sensitivity clamped to `[0, ARENA_SIZE]`); secondary pointer down while dragging = instant `'dash'`; lifting and re-touching starts a fresh relative anchor at current `playerPos` with zero snap and zero double-tap dash.
- `InputController` merges keyboard (`WASD` / Arrows / `Space` / `Shift` / `R`, immediately switching active mode to `'keyboard'` on keydown), touch (`PointerEvent` / `TouchEvent` with `preventDefault` and ignoring pointers starting on UI buttons), and optional desktop mouse drag/click dash.

- [ ] **Step 4: Implement `src/render/renderer.ts`**

Implement DPR-aware Canvas 2D Neon Vector rendering:
- Fill full viewport `#070912`; transform into square `arenaRect` (`scale = arenaSizePx / 800`) plus directional screen shake offset.
- Draw subtle reactive neon grid inside the arena (grid lines pulse faintly on graze/dash) + crisp glowing arena frame.
- Draw telegraphs first (`#FF5E7E` dashed/pulsing warning lines, spawn reticles, ring/wall previews with alpha ramp), then active hazards (`#FF2A6D` layered outer translucent stroke + bright core using `lighter` compositing—no `shadowBlur` on bullets).
- Draw cyan dash afterimages, player graze ring (subtle faint circle, flashes `#FFD166` on graze), sharp cyan player diamond pointing along heading + bright white-cyan tiny core hitbox dot (flashing white/hollow during invulnerable dash), gold graze sparks, and shatter particles.

- [ ] **Step 5: Implement `index.html`, `src/style.css`, and `src/main.ts`**

- `index.html`: Mobile viewport meta (`width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover`), dark theme-color `#070912`, title `GRAZE ZERO`.
- `src/style.css`: `html, body { overscroll-behavior: none; touch-action: none; user-select: none; -webkit-user-select: none; background: #070912; }`, crisp geometric monospace/sans HUD (`Time`, `Score`, `Multiplier`, `Dash Charge Bar`, `Mode`, `Mute`), minimal Start overlay (Mode selector `ENDLESS` / `DAILY #YYYY-MM-DD`, brief 1-line control hint per device, `PLAY` button), dedicated mobile `DASH` button positioned dynamically from `ViewportLayout.dashPadRect`, and translucent Game Over overlay (Score, Time, Max Multiplier, Graze Count, `NEW BEST` badge, 1-tap `RETRY`, `SHARE` button with copied toast, and mode switch).
- `src/main.ts`: Wire `requestAnimationFrame` loop, `GameSimulation`, `GameRenderer`, `InputController`, `SoundEngine`, `progress.ts`, and `share.ts`. Ensure `Space` / `R` / tapping the arena on Game Over restarts in `< 0.15s` (with a tiny 180ms post-death input guard so frantic dashing at the exact moment of death doesn't accidentally dismiss the score before you glance at it, while still feeling instant when you tap/press again).

- [ ] **Step 6: Run full test suite & production build**

Run: `npx vitest run` and `npm run build`
Expected: All Vitest suites PASS and `vite build` produces clean static bundle in `dist/` with zero TypeScript errors (`npx tsc --noEmit`).

- [ ] **Step 7: Commit**

```bash
git add src/input/controller.ts src/render/renderer.ts src/style.css index.html src/main.ts tests/input.test.ts
git commit -m "feat: add dual-platform input, Neon Vector renderer, HUD, and app shell"
```
