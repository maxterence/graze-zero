# GRAZE ZERO — Design Document

**Date:** 2026-12-22
**Status:** Approved

## 1. Intent & Why

Build a high-challenge, instant-restart web arcade game (**GRAZE ZERO**) that works seamlessly on both mobile touchscreens and desktop browsers, deployed as a zero-config static site on Vercel.

The core emotional hook is the **"one more run" precision reflex loop**: 30–120 second runs where survival depends on sharp spatial reading, aggressive near-misses ("grazing") to fuel an invulnerable dash, and 0.1-second zero-friction restarts after every death.

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Dual-platform native feel:** Responsive, glare-free, zero-finger-occlusion controls on mobile touchscreens AND crisp keyboard/mouse controls on desktop.
- **High skill ceiling, instant readability:** Anyone understands the rules in 3 seconds (Cyan = you, Magenta/Red = lethal, Gold = graze reward), while surviving past 60 seconds demands real mastery.
- **Instant restart loop:** Death → quick impact freeze + shatter → immediate 1-tap / 1-key restart (< 0.15s transition, no modal friction).
- **Daily Seed & Endless modes:**
  - **Endless:** Random seed every run, local best score & best survival time.
  - **Daily Challenge:** Deterministic PRNG seeded by UTC date (`YYYY-MM-DD`) so every player faces the exact same hazard sequence that day, with local daily best and a shareable result card / text summary for challenging friends.
- **Zero-dependency procedural presentation:** High-contrast Neon Vector visuals on HTML5 Canvas 2D + procedural Web Audio API sound effects (no external audio/image assets to load or break).
- **One-command Vercel static deploy:** Clean `vite build` output ready for Vercel with zero backend or database required.

### Non-Goals (v1)
- Global online leaderboard, accounts, or backend database (explicitly deferred; local storage only in v1).
- Complex progression trees, shop upgrades, or multi-level story campaigns.
- Multiplayer networking or server-side ghost replay storage.

### Anti-Goals
- **Unfair deaths:** No hazards spawning directly on top of the player or firing without a clear visual telegraph (warning line/ring) first.
- **Mobile frustration:** No tiny on-screen D-pad buttons, no browser scroll/zoom/pull-to-refresh interference (`touch-action: none`), and no finger covering the player hitbox.
- **Slow restart:** Never force the user through multi-step menus or long animations to retry.

## 3. Constraints

- **Hosting:** Static web app deployable directly to Vercel (`dist/`).
- **Viewport & Responsiveness:** Playable in both portrait (mobile) and landscape (desktop/tablet). A fixed logical arena coordinate system (e.g., square or adaptive aspect-safe playfield centered with clean bounds) must ensure **fairness across devices** so Daily Seed patterns play identically regardless of screen aspect ratio.
- **Performance:** Smooth 60/120fps on mid-range mobile browsers using fixed-timestep simulation (`dt` clamping) and zero per-frame garbage collection spikes where practical.
- **Audio Policy:** Web Audio context unlocks cleanly on the first user gesture, with a persistent mute toggle in the HUD.

## 4. Approaches Considered

1. **Vite + TypeScript + Native HTML5 Canvas 2D (Chosen)**
   - **Tradeoffs:** Minimal bundle size (~tens of KB), zero framework overhead on mobile, locked 60/120fps, trivial static Vercel deployment. Requires lightweight manual DOM management for the minimal HUD and result overlay, which is actually cleaner for a single-screen arcade game.
   - **Why chosen:** Best match for mobile-first instant load, silky frame pacing, and zero-bloat architecture. Can later add Vercel Serverless Functions in the same repo if a global leaderboard is ever desired.
2. **Next.js (App Router) + React + HTML5 Canvas 2D**
   - **Tradeoffs:** First-class Vercel integration if adding API routes + Redis later, but heavier build/bundle and unnecessary React overhead for a pure frontend v1.
3. **Vite + TypeScript + PixiJS (WebGL)**
   - **Tradeoffs:** Higher ceiling for post-processing/bloom shaders, but larger bundle, higher mobile battery/thermal load, and overkill for crisp Neon Vector geometry.

## 5. Core Design Decisions

### Arena & Fairness (My Call — confirm on review)
- Use a **fixed logical square arena** (e.g., `800 × 800` logical units) scaled uniformly to fit inside any viewport (portrait phone or landscape desktop) with a crisp neon border.
- **Why:** Guarantees Daily Seed patterns, hazard speeds, and dodge gaps are 100% identical on iPhone, Android, and desktop monitors. On portrait mobile screens, the extra vertical space below the arena doubles as a comfortable thumb-drag zone so fingers never block the arena.

### Controls
- **Movement Fairness & Speed Cap (My Call):** Both keyboard and touch/mouse share the same max movement speed ceiling so Daily Seed runs stay fair across devices and players cannot tunnel through thin hazards. Touch relative drag and mouse pointer-follow update a virtual target position that the ship tracks at max speed with instant acceleration (zero floaty inertia), backed by swept segment collision checks on fast frames.
- **Mobile (Touch) (My Call):**
  - **Primary finger:** Relative drag anywhere outside the Dash button moves the virtual target (with ~1.25x drag sensitivity so full-arena travel is comfortable without lifting).
  - **Dash trigger:** Two conflict-free triggers — **(1) Second-finger tap anywhere** while dragging (ideal for two-thumb play), and **(2) Dedicated Dash button** placed in the bottom-right zone below the square arena in portrait mode (and bottom-right side margin on landscape touch screens). Double-tap is intentionally omitted so lifting/repositioning a thumb never causes accidental dashes.
- **Desktop (Keyboard + Mouse):**
  - **Keyboard:** `WASD` / Arrow keys for 8-directional movement, `Space` / `Shift` to Dash, `R` or `Space` to instant-restart on death.
  - **Mouse (optional seamless mode):** Clicking/dragging inside the canvas steers the virtual target and left/right-click triggers Dash; keyboard input automatically takes priority the moment a key is pressed.

### Player, Hitbox, Graze & Dash
- **Tiny core hitbox:** Visually a sharp cyan geometric ship/diamond, with a forgiving inner core hitbox (smaller than the visual silhouette) for fair precision dodging.
- **Graze ring:** A larger concentric radius around the player. When a lethal hazard passes within the graze ring while the player is **vulnerable (`!isDashing`)** without hitting the core (deduplicated per hazard instance or tick-throttled for continuous beams):
  - Emits gold sparks + crisp rising synth tick.
  - Increases **Score Multiplier** (e.g., `x1.0` up to `x8.0`, decays slowly if no graze for several seconds).
  - Refunds a chunk of **Dash cooldown** (rewarding aggressive play).
- **Phase Dash (My Call):** Short burst of high-speed movement in the current move direction (or last move direction) with brief invulnerability frames (~0.18s) that can pass straight through bullets and laser beams, leaving neon afterimages. **Graze is disabled during dash invulnerability** so players cannot exploit infinite dash-chaining; dashing is a high-value defensive escape or repositioning tool, while vulnerable grazing fuels it.

### Hazards & Escalation Curve
All hazards obey a **telegraph-before-lethal** rule:
1. **Orb / Shard Barrages:** Radial bursts, aimed fan spreads, and spiral streams launched from arena edges.
2. **Sweeping / Crosshair Lasers:** Thin pulsing warning line (0.7–1.0s telegraph) → sudden wide lethal beam with screen shake.
3. **Homing Seekers:** Fast triangular darts that gently curve toward the player for a short window, encouraging dash-throughs or sharp turns.
4. **Closing Geometric Walls / Gates:** Shrinking ring or sweeping bar with a clear safe gap (or dashable thin laser wall).

Difficulty ramps smoothly over survival time (`0–15s` warm-up → `15–45s` combined patterns → `45–90s` high-speed overlaps → `90s+` overdrive intensity) while remaining deterministic under the active PRNG seed.

### Visual Direction: Dark Neon Vector
- **Palette:**
  - Deep midnight void background: `#070912` with subtle reactive grid lines.
  - Player & safe indicators: Electric Cyan `#00F5FF`.
  - Lethal hazards & telegraphs: High-saturation Magenta/Coral `#FF2A6D` (and warning amber/pink `#FF5E7E`).
  - Graze sparks, multiplier surge & dash ready: Gold `#FFD166`.
- **Juice & Feedback:** Hit-stop freeze (~60ms) on death, directional screen shake, cyan dash afterimages, subtle glow via layered strokes/additive blending (avoiding expensive `shadowBlur` on every bullet so mobile stays at 60/120fps).

### Audio (Procedural Web Audio)
- Zero external audio files; synthesized via Web Audio API oscillators + noise buffers:
  - Dash whoosh (filtered noise + pitch sweep).
  - Graze tick (short high-pitched chime whose pitch climbs with multiplier).
  - Laser lock-on & fire (low tension hum → sharp zap).
  - Death shatter (sub-bass drop + filtered crunch).
  - Mute toggle persisted in `localStorage`.

### Modes, Persistence & Share Card
- **Modes:** `ENDLESS` and `DAILY #YYYY-MM-DD` (UTC date seed).
- **Local Storage:** Best score, best time, highest multiplier, total runs, and today's Daily best.
- **Game Over & Share:** Minimal translucent overlay over the frozen arena showing Score, Time, Max Multiplier, Graze Count, and New Best badge; **1-tap instant retry** (`RETRY` / `Space` / tap arena) + **Share button** that copies a crisp emoji/text challenge card (or triggers Web Share API on mobile) with the Daily date, score, and game URL.

## 6. Left to the Builder

- Exact numerical tuning (player speed, hitbox radius, graze radius, dash distance/duration/cooldown, scoring weights, wave timing tables).
- Specific procedural wave choreography and seedable PRNG implementation (e.g., Mulberry32).
- Exact HUD layout spacing, typography choices, and Canvas DPR scaling details.
- Unit tests for deterministic PRNG, collision/graze math, and dash/multiplier state transitions.
