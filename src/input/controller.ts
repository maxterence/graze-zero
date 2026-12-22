import { ARENA_SIZE, InputState, Rect, TUNING, Vec2, ViewportLayout } from '../types';
import { clampToArena } from './../core/math';

export interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const ZERO_INSETS: SafeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };

export function computeViewportLayout(
  viewportWidth: number,
  viewportHeight: number,
  insets: SafeAreaInsets = ZERO_INSETS,
): ViewportLayout {
  const safeW = Math.max(320, viewportWidth);
  const safeH = Math.max(320, viewportHeight);
  const topInset = Math.max(0, insets.top);
  const rightInset = Math.max(0, insets.right);
  const bottomInset = Math.max(0, insets.bottom);
  const leftInset = Math.max(0, insets.left);
  const orientation: 'portrait' | 'landscape' = safeH >= safeW ? 'portrait' : 'landscape';

  if (orientation === 'portrait') {
    const topHud = topInset + 60;
    const padSize = 84;
    const bottomZone = Math.max(padSize + 24 + bottomInset, Math.min(176, safeH * 0.2) + bottomInset);
    const sideMargin = 14;
    const usableW = Math.max(200, safeW - leftInset - rightInset - sideMargin * 2);
    const usableH = Math.max(200, safeH - topHud - bottomZone);
    const arenaSizePx = Math.max(200, Math.floor(Math.min(usableW, usableH)));

    const arenaX = Math.floor(leftInset + (safeW - leftInset - rightInset - arenaSizePx) / 2);
    const leftoverY = Math.max(0, usableH - arenaSizePx);
    const arenaY = Math.floor(topHud + leftoverY * 0.35);

    const arenaRect: Rect = {
      x: arenaX,
      y: arenaY,
      width: arenaSizePx,
      height: arenaSizePx,
    };

    const arenaBottom = arenaRect.y + arenaRect.height;
    const maxDashY = safeH - bottomInset - padSize - 8;
    const belowSpace = Math.max(padSize, safeH - bottomInset - arenaBottom);
    const dashY = Math.min(
      maxDashY,
      Math.max(arenaBottom + 8, arenaBottom + Math.floor((belowSpace - padSize) / 2)),
    );
    const dashX = Math.min(
      safeW - rightInset - padSize - 16,
      arenaRect.x + arenaRect.width - padSize,
    );

    const dashPadRect: Rect = {
      x: Math.max(leftInset + 16, dashX),
      y: Math.max(arenaBottom, dashY),
      width: padSize,
      height: padSize,
    };

    return {
      viewportWidth: safeW,
      viewportHeight: safeH,
      orientation,
      arenaSizePx,
      scale: arenaSizePx / ARENA_SIZE,
      arenaRect,
      dashPadRect,
    };
  }

  // Landscape
  const topHud = topInset + 54;
  const bottomPad = bottomInset + 12;
  const padSize = 76;
  const sideReserve = Math.max(padSize + 20, Math.min(130, safeW * 0.14));
  const leftReserve = Math.max(sideReserve, leftInset + 16);
  const rightReserve = Math.max(sideReserve, rightInset + padSize + 16);
  const maxW = Math.max(200, safeW - leftReserve - rightReserve);
  const maxH = Math.max(200, safeH - topHud - bottomPad);
  const arenaSizePx = Math.max(200, Math.floor(Math.min(maxW, maxH)));

  const arenaX = Math.floor(leftReserve + Math.max(0, (maxW - arenaSizePx) / 2));
  const arenaY = Math.floor(topHud + Math.max(0, (maxH - arenaSizePx) / 2));

  const arenaRect: Rect = {
    x: arenaX,
    y: arenaY,
    width: arenaSizePx,
    height: arenaSizePx,
  };

  const rightEdge = arenaRect.x + arenaRect.width;
  const maxDashX = safeW - rightInset - padSize - 8;
  const rightSpace = Math.max(padSize, safeW - rightInset - rightEdge);
  const dashX = Math.min(
    maxDashX,
    Math.max(rightEdge + 8, rightEdge + Math.floor((rightSpace - padSize) / 2)),
  );
  const dashY = Math.max(topHud + 8, safeH - bottomInset - padSize - 16);

  const dashPadRect: Rect = {
    x: Math.max(rightEdge, dashX),
    y: dashY,
    width: padSize,
    height: padSize,
  };

  return {
    viewportWidth: safeW,
    viewportHeight: safeH,
    orientation,
    arenaSizePx,
    scale: arenaSizePx / ARENA_SIZE,
    arenaRect,
    dashPadRect,
  };
}

export class RelativeTouchTracker {
  private logicalUnitsPerPx: number;
  private primaryId: number | null = null;
  private lastScreenPos: Vec2 = { x: 0, y: 0 };
  private target: Vec2 | null = null;

  constructor(logicalUnitsPerPx: number) {
    this.logicalUnitsPerPx = logicalUnitsPerPx;
  }

  setLogicalUnitsPerPx(unitsPerPx: number): void {
    this.logicalUnitsPerPx = unitsPerPx;
  }

  isDragging(): boolean {
    return this.primaryId !== null;
  }

  getTarget(): Vec2 | null {
    return this.target ? { ...this.target } : null;
  }

  syncAnchor(playerPos: Vec2): void {
    if (this.primaryId !== null) {
      this.target = { ...playerPos };
    }
  }

  reset(): void {
    this.primaryId = null;
    this.target = null;
  }

  onTouchStart(pointerId: number, clientX: number, clientY: number, currentPlayerPos: Vec2): 'drag' | 'dash' {
    if (this.primaryId === null) {
      this.primaryId = pointerId;
      this.lastScreenPos = { x: clientX, y: clientY };
      this.target = { ...currentPlayerPos };
      return 'drag';
    }
    if (pointerId === this.primaryId) {
      return 'drag';
    }
    return 'dash';
  }

  onTouchMove(pointerId: number, clientX: number, clientY: number): void {
    if (pointerId !== this.primaryId || this.target === null) return;
    const dx = (clientX - this.lastScreenPos.x) * this.logicalUnitsPerPx * TUNING.dragSensitivity;
    const dy = (clientY - this.lastScreenPos.y) * this.logicalUnitsPerPx * TUNING.dragSensitivity;
    this.target = clampToArena(
      {
        x: this.target.x + dx,
        y: this.target.y + dy,
      },
      TUNING.playerVisualRadius,
    );
    this.lastScreenPos = { x: clientX, y: clientY };
  }

  onTouchEnd(pointerId: number): void {
    if (pointerId === this.primaryId) {
      this.primaryId = null;
      this.target = null;
    }
  }
}

export interface InputCallbacks {
  onFirstGesture: () => void;
  onQuickAction: () => void;
  onRestartKey: () => void;
  getPlayerPos: () => Vec2;
  isPlaying: () => boolean;
}

export class InputController {
  private layout: ViewportLayout;
  private callbacks: InputCallbacks;
  private keys = new Set<string>();
  private activeMode: 'keyboard' | 'pointer' = 'keyboard';
  private dashQueued = false;
  private touchTracker: RelativeTouchTracker;
  private mouseTarget: Vec2 | null = null;
  private mouseDragging = false;
  private touchDetected = false;

  constructor(layout: ViewportLayout, callbacks: InputCallbacks) {
    this.layout = layout;
    this.callbacks = callbacks;
    this.touchTracker = new RelativeTouchTracker(1 / layout.scale);
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.touchDetected = window.matchMedia('(pointer: coarse)').matches;
    }
  }

  isTouchDevice(): boolean {
    return this.touchDetected;
  }

  setLayout(layout: ViewportLayout): void {
    this.layout = layout;
    this.touchTracker.setLogicalUnitsPerPx(1 / layout.scale);
  }

  syncAnchor(playerPos: Vec2): void {
    this.touchTracker.syncAnchor(playerPos);
    if (this.mouseTarget !== null) {
      this.mouseTarget = { ...playerPos };
    }
  }

  resetPointers(): void {
    this.touchTracker.reset();
    this.mouseTarget = null;
    this.mouseDragging = false;
    this.dashQueued = false;
  }

  triggerDashFromButton(): void {
    this.callbacks.onFirstGesture();
    if (this.callbacks.isPlaying()) {
      this.dashQueued = true;
    }
  }

  consumeInput(): InputState {
    const dashPressed = this.dashQueued;
    this.dashQueued = false;

    if (this.activeMode === 'pointer') {
      const target = this.touchTracker.getTarget() ?? this.mouseTarget;
      return {
        moveDir: { x: 0, y: 0 },
        pointerTarget: target,
        dashPressed,
        mode: 'pointer',
      };
    }

    let x = 0;
    let y = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;

    return {
      moveDir: { x, y },
      pointerTarget: null,
      dashPressed,
      mode: 'keyboard',
    };
  }

  attach(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('pointerdown', this.handlePointerDown, { passive: false });
    window.addEventListener('pointermove', this.handlePointerMove, { passive: false });
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    window.addEventListener('contextmenu', this.handleContextMenu);
  }

  detach(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('contextmenu', this.handleContextMenu);
  }

  private isUiTarget(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return target.closest('button, a, [data-ui-control]') !== null;
  }

  private screenToArena(clientX: number, clientY: number): Vec2 {
    const { arenaRect, scale } = this.layout;
    return clampToArena(
      {
        x: (clientX - arenaRect.x) / scale,
        y: (clientY - arenaRect.y) / scale,
      },
      TUNING.playerVisualRadius,
    );
  }

  private isInsideArena(clientX: number, clientY: number): boolean {
    const r = this.layout.arenaRect;
    return clientX >= r.x && clientX <= r.x + r.width && clientY >= r.y && clientY <= r.y + r.height;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onFirstGesture();
    const code = e.code;

    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (code === 'KeyR' && !e.repeat) {
      this.callbacks.onRestartKey();
      return;
    }

    if (code === 'Space' || code === 'Enter') {
      if (!this.callbacks.isPlaying()) {
        if (!e.repeat) this.callbacks.onQuickAction();
        return;
      }
    }

    if (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      this.activeMode = 'keyboard';
      this.mouseTarget = null;
      this.mouseDragging = false;
      this.keys.add(code);
    }

    if ((code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') && !e.repeat) {
      if (this.callbacks.isPlaying()) {
        this.dashQueued = true;
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.touchTracker.reset();
    this.mouseDragging = false;
    this.mouseTarget = null;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.callbacks.onFirstGesture();
    if (this.isUiTarget(e.target)) return;

    if (e.pointerType === 'touch') {
      this.touchDetected = true;
      this.mouseTarget = null;
      this.mouseDragging = false;
      e.preventDefault();
      if (!this.callbacks.isPlaying()) {
        this.callbacks.onQuickAction();
        return;
      }
      this.activeMode = 'pointer';
      const action = this.touchTracker.onTouchStart(
        e.pointerId,
        e.clientX,
        e.clientY,
        this.callbacks.getPlayerPos(),
      );
      if (action === 'dash') {
        this.dashQueued = true;
      }
      return;
    }

    // Mouse input on desktop
    if (!this.callbacks.isPlaying()) {
      if (this.isInsideArena(e.clientX, e.clientY)) {
        this.callbacks.onQuickAction();
      }
      return;
    }

    if (e.button === 2) {
      e.preventDefault();
      this.dashQueued = true;
      return;
    }

    if (e.button === 0 && this.isInsideArena(e.clientX, e.clientY)) {
      this.activeMode = 'pointer';
      this.mouseDragging = true;
      this.mouseTarget = this.screenToArena(e.clientX, e.clientY);
      this.dashQueued = true;
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      if (this.touchTracker.isDragging()) {
        e.preventDefault();
        this.touchTracker.onTouchMove(e.pointerId, e.clientX, e.clientY);
      }
      return;
    }

    if (this.touchTracker.isDragging()) return;

    if (
      this.callbacks.isPlaying() &&
      (this.mouseDragging || (this.activeMode === 'pointer' && this.isInsideArena(e.clientX, e.clientY)))
    ) {
      this.mouseTarget = this.screenToArena(e.clientX, e.clientY);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      this.touchTracker.onTouchEnd(e.pointerId);
      return;
    }
    this.mouseDragging = false;
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.callbacks.isPlaying()) {
      e.preventDefault();
    }
  };
}
