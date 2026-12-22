import { GameSimulation } from '../core/simulation';
import {
  ARENA_SIZE,
  Hazard,
  LaserHazard,
  OrbHazard,
  PALETTE,
  SeekerHazard,
  TUNING,
  ViewportLayout,
  WallHazard,
} from '../types';

export function computeLaserAlpha(activeRemaining: number, activeTotal: number): number {
  const fadeWindow = Math.min(0.06, Math.max(0.01, activeTotal));
  if (activeRemaining >= fadeWindow) return 1;
  return Math.max(0, activeRemaining / fadeWindow);
}

export class GameRenderer {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;

  constructor(private canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = context;
  }

  resize(layout: ViewportLayout, dpr: number): void {
    this.dpr = Math.min(Math.max(dpr, 1), 2);
    this.canvas.width = Math.floor(layout.viewportWidth * this.dpr);
    this.canvas.height = Math.floor(layout.viewportHeight * this.dpr);
    this.canvas.style.width = `${layout.viewportWidth}px`;
    this.canvas.style.height = `${layout.viewportHeight}px`;
  }

  render(sim: GameSimulation, layout: ViewportLayout, timeSec: number): void {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Deep midnight void background
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(0, 0, layout.viewportWidth, layout.viewportHeight);

    const { arenaRect, scale } = layout;

    // Directional screen shake offset (in screen pixels)
    const shakeAmp = sim.shakeIntensity * scale;
    const shakeX = shakeAmp > 0.2 ? Math.sin(timeSec * 130) * shakeAmp : 0;
    const shakeY = shakeAmp > 0.2 ? Math.cos(timeSec * 165) * shakeAmp : 0;

    ctx.save();
    ctx.translate(arenaRect.x + shakeX, arenaRect.y + shakeY);

    // Arena background fill
    ctx.fillStyle = '#090D1A';
    ctx.fillRect(0, 0, arenaRect.width, arenaRect.height);

    // Clip gameplay elements cleanly inside the logical square arena
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, arenaRect.width, arenaRect.height);
    ctx.clip();
    ctx.scale(scale, scale);

    this.drawGrid(ctx, sim.gridPulse);
    this.drawTelegraphs(ctx, sim.hazards, timeSec);
    this.drawActiveHazards(ctx, sim.hazards);
    this.drawAfterimages(ctx, sim);
    if (sim.phase !== 'gameover') {
      this.drawPlayer(ctx, sim, timeSec);
    }
    this.drawParticles(ctx, sim);

    ctx.restore();

    // Crisp neon arena frame + corner brackets
    this.drawArenaFrame(ctx, arenaRect.width, arenaRect.height, sim.gridPulse, sim.phase === 'hitstop');

    ctx.restore();
  }

  private drawGrid(ctx: CanvasRenderingContext2D, pulse: number): void {
    const step = 80;
    const alpha = 0.24 + pulse * 0.22;
    ctx.strokeStyle = `rgba(38, 62, 118, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step; x < ARENA_SIZE; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ARENA_SIZE);
    }
    for (let y = step; y < ARENA_SIZE; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(ARENA_SIZE, y);
    }
    ctx.stroke();

    // Subtle center reticle
    ctx.strokeStyle = `rgba(0, 245, 255, ${(0.08 + pulse * 0.14).toFixed(3)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ARENA_SIZE / 2, ARENA_SIZE / 2, 26, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawArenaFrame(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    pulse: number,
    isHitStop: boolean,
  ): void {
    ctx.strokeStyle = isHitStop
      ? PALETTE.lethal
      : pulse > 0.1
        ? `rgba(0, 245, 255, ${(0.45 + pulse * 0.5).toFixed(2)})`
        : '#243B6B';
    ctx.lineWidth = isHitStop ? 3 : 1.5;
    ctx.strokeRect(0.75, 0.75, w - 1.5, h - 1.5);

    // Corner brackets
    const b = 14;
    ctx.strokeStyle = isHitStop ? PALETTE.lethal : PALETTE.player;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(0, b);
    ctx.lineTo(0, 0);
    ctx.lineTo(b, 0);
    // Top-right
    ctx.moveTo(w - b, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, b);
    // Bottom-right
    ctx.moveTo(w, h - b);
    ctx.lineTo(w, h);
    ctx.lineTo(w - b, h);
    // Bottom-left
    ctx.moveTo(b, h);
    ctx.lineTo(0, h);
    ctx.lineTo(0, h - b);
    ctx.stroke();
  }

  private drawTelegraphs(ctx: CanvasRenderingContext2D, hazards: readonly Hazard[], timeSec: number): void {
    const blink = 0.55 + 0.45 * Math.sin(timeSec * 28);

    for (const h of hazards) {
      if (h.telegraphRemaining <= 0) continue;

      if (h.kind === 'orb' || h.kind === 'seeker') {
        const ringR = 10 + h.telegraphRemaining * 42;
        ctx.strokeStyle = `rgba(255, 94, 126, ${(0.45 + blink * 0.4).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(h.pos.x, h.pos.y, ringR, 0, Math.PI * 2);
        ctx.stroke();

        // Direction arrow hint
        const ang = Math.atan2(h.vel.y, h.vel.x);
        ctx.beginPath();
        ctx.moveTo(h.pos.x, h.pos.y);
        ctx.lineTo(h.pos.x + Math.cos(ang) * 26, h.pos.y + Math.sin(ang) * 26);
        ctx.stroke();
      } else if (h.kind === 'laser') {
        this.drawLaserTelegraph(ctx, h, blink);
      } else if (h.kind === 'wall') {
        this.drawWallTelegraph(ctx, h, blink);
      }
    }
  }

  private drawLaserTelegraph(ctx: CanvasRenderingContext2D, h: LaserHazard, blink: number): void {
    const progress = 1 - Math.min(1, h.telegraphRemaining / Math.max(0.01, h.telegraphTotal));
    const dx = h.b.x - h.a.x;
    const dy = h.b.y - h.a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    // Converging warning rails
    const offset = (1 - progress) * 22 + h.halfWidth;
    ctx.save();
    ctx.strokeStyle = `rgba(255, 94, 126, ${(0.28 + progress * 0.5).toFixed(2)})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(h.a.x + nx * offset, h.a.y + ny * offset);
    ctx.lineTo(h.b.x + nx * offset, h.b.y + ny * offset);
    ctx.moveTo(h.a.x - nx * offset, h.a.y - ny * offset);
    ctx.lineTo(h.b.x - nx * offset, h.b.y - ny * offset);
    ctx.stroke();

    // Dashed centerline
    ctx.setLineDash([12, 10]);
    ctx.strokeStyle = `rgba(255, 94, 126, ${(0.45 + blink * 0.45).toFixed(2)})`;
    ctx.lineWidth = 2 + progress * 2;
    ctx.beginPath();
    ctx.moveTo(h.a.x, h.a.y);
    ctx.lineTo(h.b.x, h.b.y);
    ctx.stroke();
    ctx.restore();
  }

  private drawWallTelegraph(ctx: CanvasRenderingContext2D, h: WallHazard, blink: number): void {
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = `rgba(255, 94, 126, ${(0.4 + blink * 0.45).toFixed(2)})`;
    ctx.lineWidth = 3;

    if (h.variant === 'ring') {
      const start = h.gapAngle + h.gapHalfAngle;
      const end = h.gapAngle - h.gapHalfAngle + Math.PI * 2;
      ctx.beginPath();
      ctx.arc(h.center.x, h.center.y, h.radius, start, end);
      ctx.stroke();
    } else {
      const leftEnd = Math.max(0, h.gapCenter - h.gapHalfWidth);
      const rightStart = Math.min(ARENA_SIZE, h.gapCenter + h.gapHalfWidth);
      ctx.beginPath();
      if (h.axis === 'horizontal') {
        ctx.moveTo(0, h.pos);
        ctx.lineTo(leftEnd, h.pos);
        ctx.moveTo(rightStart, h.pos);
        ctx.lineTo(ARENA_SIZE, h.pos);
      } else {
        ctx.moveTo(h.pos, 0);
        ctx.lineTo(h.pos, leftEnd);
        ctx.moveTo(h.pos, rightStart);
        ctx.lineTo(h.pos, ARENA_SIZE);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawActiveHazards(ctx: CanvasRenderingContext2D, hazards: readonly Hazard[]): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const h of hazards) {
      if (h.telegraphRemaining > 0) continue;

      switch (h.kind) {
        case 'orb':
          this.drawOrb(ctx, h);
          break;
        case 'laser':
          this.drawLaser(ctx, h);
          break;
        case 'seeker':
          this.drawSeeker(ctx, h);
          break;
        case 'wall':
          this.drawWall(ctx, h);
          break;
      }
    }

    ctx.restore();
  }

  private drawOrb(ctx: CanvasRenderingContext2D, h: OrbHazard): void {
    // Outer translucent glow halo (no shadowBlur!)
    ctx.fillStyle = 'rgba(255, 42, 109, 0.28)';
    ctx.beginPath();
    ctx.arc(h.pos.x, h.pos.y, h.radius * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Main lethal body
    ctx.fillStyle = PALETTE.lethal;
    ctx.beginPath();
    ctx.arc(h.pos.x, h.pos.y, h.radius, 0, Math.PI * 2);
    ctx.fill();

    // Hot white-pink core
    ctx.fillStyle = '#FFD6E5';
    ctx.beginPath();
    ctx.arc(h.pos.x, h.pos.y, h.radius * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawLaser(ctx: CanvasRenderingContext2D, h: LaserHazard): void {
    const fade = computeLaserAlpha(h.activeRemaining, h.activeTotal);
    ctx.lineCap = 'round';

    // Outer glow
    ctx.strokeStyle = `rgba(255, 42, 109, ${(0.32 * fade).toFixed(2)})`;
    ctx.lineWidth = h.halfWidth * 3.6;
    ctx.beginPath();
    ctx.moveTo(h.a.x, h.a.y);
    ctx.lineTo(h.b.x, h.b.y);
    ctx.stroke();

    // Lethal beam
    ctx.strokeStyle = `rgba(255, 42, 109, ${(0.95 * fade).toFixed(2)})`;
    ctx.lineWidth = h.halfWidth * 2;
    ctx.beginPath();
    ctx.moveTo(h.a.x, h.a.y);
    ctx.lineTo(h.b.x, h.b.y);
    ctx.stroke();

    // White hot core
    ctx.strokeStyle = `rgba(255, 232, 240, ${(0.95 * fade).toFixed(2)})`;
    ctx.lineWidth = h.halfWidth * 0.72;
    ctx.beginPath();
    ctx.moveTo(h.a.x, h.a.y);
    ctx.lineTo(h.b.x, h.b.y);
    ctx.stroke();
  }

  private drawSeeker(ctx: CanvasRenderingContext2D, h: SeekerHazard): void {
    const ang = Math.atan2(h.vel.y, h.vel.x);
    ctx.save();
    ctx.translate(h.pos.x, h.pos.y);
    ctx.rotate(ang);

    // Halo
    ctx.fillStyle = 'rgba(255, 42, 109, 0.28)';
    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(-13, -12);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-13, 12);
    ctx.closePath();
    ctx.fill();

    // Dart body
    ctx.fillStyle = PALETTE.lethal;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-10, -8);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 8);
    ctx.closePath();
    ctx.fill();

    // Bright tip
    ctx.fillStyle = '#FFE3EC';
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-2, -3.5);
    ctx.lineTo(-2, 3.5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawWall(ctx: CanvasRenderingContext2D, h: WallHazard): void {
    ctx.lineCap = 'round';
    const drawPath = () => {
      ctx.beginPath();
      if (h.variant === 'ring') {
        const start = h.gapAngle + h.gapHalfAngle;
        const end = h.gapAngle - h.gapHalfAngle + Math.PI * 2;
        ctx.arc(h.center.x, h.center.y, h.radius, start, end);
      } else {
        const leftEnd = Math.max(0, h.gapCenter - h.gapHalfWidth);
        const rightStart = Math.min(ARENA_SIZE, h.gapCenter + h.gapHalfWidth);
        if (h.axis === 'horizontal') {
          if (leftEnd > 0) {
            ctx.moveTo(0, h.pos);
            ctx.lineTo(leftEnd, h.pos);
          }
          if (rightStart < ARENA_SIZE) {
            ctx.moveTo(rightStart, h.pos);
            ctx.lineTo(ARENA_SIZE, h.pos);
          }
        } else {
          if (leftEnd > 0) {
            ctx.moveTo(h.pos, 0);
            ctx.lineTo(h.pos, leftEnd);
          }
          if (rightStart < ARENA_SIZE) {
            ctx.moveTo(h.pos, rightStart);
            ctx.lineTo(h.pos, ARENA_SIZE);
          }
        }
      }
      ctx.stroke();
    };

    ctx.strokeStyle = 'rgba(255, 42, 109, 0.3)';
    ctx.lineWidth = h.halfThickness * 3.8;
    drawPath();

    ctx.strokeStyle = PALETTE.lethal;
    ctx.lineWidth = h.halfThickness * 2;
    drawPath();

    ctx.strokeStyle = '#FFE0EB';
    ctx.lineWidth = h.halfThickness * 0.65;
    drawPath();
  }

  private drawAfterimages(ctx: CanvasRenderingContext2D, sim: GameSimulation): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const img of sim.afterimages) {
      const alpha = Math.max(0, img.life / img.maxLife) * 0.55;
      ctx.save();
      ctx.translate(img.pos.x, img.pos.y);
      ctx.rotate(img.heading);
      ctx.strokeStyle = `rgba(0, 245, 255, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 2.5;
      this.traceShipPath(ctx, TUNING.playerVisualRadius);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, sim: GameSimulation, timeSec: number): void {
    const p = sim.player;
    const isDashing = p.dashRemaining > 0;
    const dashReady = p.dashCooldownRemaining <= 0;

    // 1. Concentric graze ring
    ctx.save();
    const grazeAlpha = p.grazeFlash > 0 ? 0.85 : 0.14;
    ctx.strokeStyle =
      p.grazeFlash > 0
        ? `rgba(255, 209, 102, ${grazeAlpha.toFixed(2)})`
        : `rgba(0, 245, 255, ${grazeAlpha.toFixed(2)})`;
    ctx.lineWidth = p.grazeFlash > 0 ? 2.5 : 1.2;
    ctx.beginPath();
    ctx.arc(p.pos.x, p.pos.y, TUNING.playerGrazeRadius, 0, Math.PI * 2);
    ctx.stroke();

    // 2. Subtle on-ship dash recharge arc
    if (!dashReady) {
      const pct = 1 - p.dashCooldownRemaining / TUNING.dashCooldown;
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.pos.x, p.pos.y, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Ship silhouette
    ctx.save();
    ctx.translate(p.pos.x, p.pos.y);
    ctx.rotate(p.heading);
    ctx.globalCompositeOperation = 'lighter';

    // Outer glow layer
    ctx.strokeStyle = isDashing ? 'rgba(255, 255, 255, 0.5)' : 'rgba(0, 245, 255, 0.34)';
    ctx.lineWidth = 7;
    this.traceShipPath(ctx, TUNING.playerVisualRadius);
    ctx.stroke();

    // Main vector hull
    ctx.fillStyle = isDashing ? 'rgba(255, 255, 255, 0.25)' : 'rgba(0, 245, 255, 0.22)';
    ctx.strokeStyle = isDashing ? '#FFFFFF' : PALETTE.player;
    ctx.lineWidth = 2.4;
    this.traceShipPath(ctx, TUNING.playerVisualRadius);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 4. Forgiving inner core hitbox dot (always visible so player reads exact dodge clearance)
    const corePulse = 1 + 0.12 * Math.sin(timeSec * 12);
    ctx.fillStyle = isDashing ? '#FFFFFF' : PALETTE.text;
    ctx.beginPath();
    ctx.arc(p.pos.x, p.pos.y, TUNING.playerCoreRadius * 0.85 * corePulse, 0, Math.PI * 2);
    ctx.fill();

    if (dashReady && !isDashing) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(p.pos.x, p.pos.y, TUNING.playerCoreRadius + 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private traceShipPath(ctx: CanvasRenderingContext2D, r: number): void {
    ctx.beginPath();
    ctx.moveTo(r * 1.15, 0);
    ctx.lineTo(-r * 0.85, -r * 0.78);
    ctx.lineTo(-r * 0.42, 0);
    ctx.lineTo(-r * 0.85, r * 0.78);
    ctx.closePath();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, sim: GameSimulation): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pt of sim.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.pos.x, pt.pos.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
