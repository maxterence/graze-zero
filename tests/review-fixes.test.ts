// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { computeViewportLayout, InputController } from '../src/input/controller';
import { computeLaserAlpha } from '../src/render/renderer';
import { SoundEngine } from '../src/audio/synth';
import indexHtml from '../index.html?raw';

function makePointerEvent(type: string, props: Record<string, unknown>): Event {
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(ev, props);
  return ev;
}

describe('Review Fixes Regression Suite', () => {
  it('clears stale mouseTarget on touch so hybrid devices do not snap back on thumb lift (#6)', () => {
    const layout = computeViewportLayout(900, 700);
    const playing = true;
    const playerPos = { x: 400, y: 400 };
    const ctrl = new InputController(layout, {
      onFirstGesture: () => {},
      onQuickAction: () => {},
      onRestartKey: () => {},
      getPlayerPos: () => playerPos,
      isPlaying: () => playing,
    });
    ctrl.attach();

    // First use mouse inside arena
    const cx = layout.arenaRect.x + 100;
    const cy = layout.arenaRect.y + 100;
    window.dispatchEvent(makePointerEvent('pointerdown', { pointerType: 'mouse', button: 0, clientX: cx, clientY: cy }));
    window.dispatchEvent(makePointerEvent('pointerup', { pointerType: 'mouse', button: 0, clientX: cx, clientY: cy }));
    expect(ctrl.consumeInput().pointerTarget).not.toBeNull();

    // Now use touch drag, then lift thumb — pointerTarget must become null (not stale mouse pos)
    window.dispatchEvent(makePointerEvent('pointerdown', { pointerType: 'touch', pointerId: 1, clientX: 200, clientY: 600 }));
    window.dispatchEvent(makePointerEvent('pointerup', { pointerType: 'touch', pointerId: 1, clientX: 200, clientY: 600 }));
    expect(ctrl.consumeInput().pointerTarget).toBeNull();

    ctrl.detach();
  });

  it('prevents taps on Title and Game Over panel padding from triggering accidental quick-action (#4)', () => {
    document.body.innerHTML = indexHtml;

    const layout = computeViewportLayout(390, 844);
    const onQuickAction = vi.fn();
    const ctrl = new InputController(layout, {
      onFirstGesture: () => {},
      onQuickAction,
      onRestartKey: () => {},
      getPlayerPos: () => ({ x: 400, y: 400 }),
      isPlaying: () => false,
    });
    ctrl.attach();

    const titlePanel = document.querySelector('#title-overlay .panel')!;
    const goPanel = document.querySelector('#gameover-overlay .panel')!;

    titlePanel.dispatchEvent(makePointerEvent('pointerdown', { pointerType: 'touch', pointerId: 1, clientX: 200, clientY: 300 }));
    goPanel.dispatchEvent(makePointerEvent('pointerdown', { pointerType: 'touch', pointerId: 2, clientX: 200, clientY: 300 }));
    expect(onQuickAction).not.toHaveBeenCalled();

    // Tapping open canvas outside the panel still triggers instant restart
    const canvas = document.getElementById('game-canvas')!;
    canvas.dispatchEvent(makePointerEvent('pointerdown', { pointerType: 'touch', pointerId: 3, clientX: 200, clientY: 200 }));
    expect(onQuickAction).toHaveBeenCalledTimes(1);

    ctrl.detach();
  });

  it('keeps active lethal laser near-opaque until final 0.06s fade-out (#8)', () => {
    // At 0.12s remaining (still lethal for 120ms), alpha should still be >= 0.9
    expect(computeLaserAlpha(0.12, 0.34)).toBeGreaterThanOrEqual(0.9);
    // At 0.03s remaining, alpha begins fading smoothly
    expect(computeLaserAlpha(0.03, 0.34)).toBeLessThan(0.9);
    expect(computeLaserAlpha(0.03, 0.34)).toBeGreaterThan(0.3);
  });

  it('resumes iOS Safari interrupted AudioContext on unlock (#7)', () => {
    const resume = vi.fn(() => Promise.resolve());
    const fakeCtx = {
      state: 'interrupted',
      sampleRate: 44100,
      createBuffer: () => ({ getChannelData: () => new Float32Array(22050) }),
      resume,
    };
    const orig = window.AudioContext;
    (window as unknown as { AudioContext: unknown }).AudioContext = vi.fn(() => fakeCtx);
    try {
      const sound = new SoundEngine(false);
      sound.unlock();
      expect(resume).toHaveBeenCalledTimes(1);
    } finally {
      window.AudioContext = orig;
    }
  });

  it('syncAnchor prevents post-dash rubber-band reversal for mouse follow even when not dragging (#2)', () => {
    const layout = computeViewportLayout(900, 700);
    const ctrl = new InputController(layout, {
      onFirstGesture: () => {},
      onQuickAction: () => {},
      onRestartKey: () => {},
      getPlayerPos: () => ({ x: 400, y: 400 }),
      isPlaying: () => true,
    });
    ctrl.attach();

    const cx = layout.arenaRect.x + layout.arenaRect.width * 0.55;
    const cy = layout.arenaRect.y + layout.arenaRect.height * 0.5;
    window.dispatchEvent(makePointerEvent('pointerdown', { pointerType: 'mouse', button: 0, clientX: cx, clientY: cy }));
    window.dispatchEvent(makePointerEvent('pointerup', { pointerType: 'mouse', button: 0, clientX: cx, clientY: cy }));

    // Simulate ship dashing far past the click point to x=660
    ctrl.syncAnchor({ x: 660, y: 400 });
    expect(ctrl.consumeInput().pointerTarget).toEqual({ x: 660, y: 400 });

    ctrl.detach();
  });
});
