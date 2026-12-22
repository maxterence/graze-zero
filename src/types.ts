export const ARENA_SIZE = 800;
export const FIXED_DT = 1 / 120;
export const MAX_FRAME_DT = 0.05;

export const PALETTE = {
  bg: '#070912',
  grid: '#11182E',
  border: '#1E2D4D',
  player: '#00F5FF',
  lethal: '#FF2A6D',
  telegraph: '#FF5E7E',
  gold: '#FFD166',
  text: '#F0F6FF',
} as const;

export const TUNING = {
  playerSpeed: 420,
  dashSpeed: 1180,
  dashDuration: 0.18,
  dashCooldown: 2.4,
  grazeCooldownRefund: 0.35,
  playerCoreRadius: 6,
  playerVisualRadius: 14,
  playerGrazeRadius: 34,
  maxMultiplier: 8.0,
  multiplierGrazeStep: 0.25,
  multiplierDecayDelay: 2.5,
  multiplierDecayRate: 0.6,
  hitStopDuration: 0.06,
  dragSensitivity: 1.25,
  minSpawnClearance: 130,
  laserGrazeThrottle: 0.15,
} as const;

export interface Vec2 {
  x: number;
  y: number;
}

export type GameMode = 'endless' | 'daily';
export type GamePhase = 'title' | 'playing' | 'hitstop' | 'gameover';

export interface PlayerState {
  pos: Vec2;
  prevPos: Vec2;
  heading: number;
  lastMoveDir: Vec2;
  dashRemaining: number;
  dashCooldownRemaining: number;
  dashDir: Vec2;
  grazeFlash: number;
}

export interface OrbHazard {
  id: number;
  kind: 'orb';
  pos: Vec2;
  vel: Vec2;
  radius: number;
  telegraphRemaining: number;
  age: number;
  grazed: boolean;
}

export interface LaserHazard {
  id: number;
  kind: 'laser';
  a: Vec2;
  b: Vec2;
  halfWidth: number;
  telegraphRemaining: number;
  telegraphTotal: number;
  activeRemaining: number;
  activeTotal: number;
  fired: boolean;
  grazeCooldown: number;
}

export interface SeekerHazard {
  id: number;
  kind: 'seeker';
  pos: Vec2;
  vel: Vec2;
  speed: number;
  radius: number;
  telegraphRemaining: number;
  homingRemaining: number;
  turnRate: number;
  age: number;
  grazed: boolean;
}

export interface WallHazard {
  id: number;
  kind: 'wall';
  variant: 'ring' | 'gate';
  telegraphRemaining: number;
  telegraphTotal: number;
  // Ring fields
  center: Vec2;
  radius: number;
  shrinkSpeed: number;
  gapAngle: number;
  gapHalfAngle: number;
  // Gate fields
  axis: 'horizontal' | 'vertical';
  pos: number;
  speed: number;
  gapCenter: number;
  gapHalfWidth: number;
  halfThickness: number;
  age: number;
  grazed: boolean;
}

export type Hazard = OrbHazard | LaserHazard | SeekerHazard | WallHazard;

export interface Particle {
  pos: Vec2;
  vel: Vec2;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface Afterimage {
  pos: Vec2;
  heading: number;
  life: number;
  maxLife: number;
}

export type SimEvent =
  | { type: 'dash' }
  | { type: 'graze'; multiplier: number }
  | { type: 'laser_warn' }
  | { type: 'laser_fire' }
  | { type: 'death' };

export interface InputState {
  moveDir: Vec2;
  pointerTarget: Vec2 | null;
  dashPressed: boolean;
  mode: 'keyboard' | 'pointer';
}

export interface RunStats {
  mode: GameMode;
  dateKey: string | null;
  score: number;
  elapsed: number;
  maxMultiplier: number;
  grazeCount: number;
}

export interface DailyRecord {
  bestScore: number;
  bestTime: number;
  maxMultiplier: number;
  grazeCount: number;
  runs: number;
}

export interface SavedProgress {
  endlessBestScore: number;
  endlessBestTime: number;
  highestMultiplier: number;
  totalRuns: number;
  daily: Record<string, DailyRecord>;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportLayout {
  viewportWidth: number;
  viewportHeight: number;
  orientation: 'portrait' | 'landscape';
  arenaSizePx: number;
  scale: number;
  arenaRect: Rect;
  dashPadRect: Rect;
}
