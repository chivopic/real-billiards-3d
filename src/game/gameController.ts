import { AIDifficulty, chooseAIBallInHandPosition, computeAIShot } from '../ai/billiardsAI';
import { SoundEngine } from '../audio/soundEngine';
import { AimPreviewResult, computeAimPreview } from '../physics/aiming';
import { BALL_INFO, TABLE } from '../physics/constants';
import { BilliardsPhysicsEngine } from '../physics/engine';
import { createEightBallRack, createNineBallRack, createPracticeRack } from '../physics/racks';
import { ShotSummary, ShotTelemetry } from '../physics/types';
import { AimAssistLevel, BilliardsScene, CameraMode } from '../render/billiardsScene';
import { ClothTheme } from '../render/textures';
import {
  createInitialMatchState,
  evaluateShot,
  GameMode,
  getLegalTargetBallIds,
  MatchState,
  OpponentMode,
} from '../rules/gameRules';

export type Locale = 'zh' | 'en';

export interface GameSettings {
  mode: GameMode;
  opponent: OpponentMode;
  aiDifficulty: AIDifficulty;
  clothTheme: ClothTheme;
  aimAssist: AimAssistLevel;
  slowMotion: boolean;
  locale: Locale;
}

export class GameController {
  public readonly physics: BilliardsPhysicsEngine;
  public readonly scene3d: BilliardsScene;
  public readonly sound: SoundEngine;

  public settings: GameSettings = {
    mode: '8ball',
    opponent: 'ai',
    aiDifficulty: 'medium',
    clothTheme: 'tournament_blue',
    aimAssist: 'full',
    slowMotion: false,
    locale: 'zh',
  };

  public match!: MatchState;

  // Aim & shot state
  private aimAngle = 0;
  private tipX = 0;
  private tipY = 0;
  private elevationDeg = 0;
  private chalkLevel = 1.0;

  // Power & stroke animation
  private isChargingSpace = false;
  private spaceChargeDir = 1;
  private isDraggingPower = false;
  private currentPower = 0;
  private strokeAnimActive = false;
  private strokeAnimProgress = 0;
  private pendingShotPower = 0;
  private strokePullback = 0;

  // Pointer & multi-touch state on 3D canvas
  private isDraggingAim = false;
  private isDraggingOrbit = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private shiftHeld = false;
  public fineAimMode = false;
  private readonly keyboardEvents = new AbortController();
  private keysHeld = new Set<string>();
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;
  private lastPinchCenterY = 0;

  // Ball-in-hand hover / touch drag cursor
  private hoverPlaceX: number = TABLE.HEAD_STRING_X;
  private hoverPlaceZ = 0;
  private hoverPlaceValid = true;
  private isDraggingBallInHand = false;

  // AI timer & dirty-cached aim preview
  private aiTimeoutId: number | null = null;
  private lastTelemetry: ShotTelemetry | null = null;
  private lastAimPreview: AimPreviewResult | null = null;
  private cachedPreviewKey = '';

  // Animation loop
  private rafId = 0;
  private lastFrameTime = 0;

  // Cached DOM references
  private canvasContainer: HTMLElement;
  private onStateRender?: () => void;
  private onFastTick?: (power: number, cutAngleDeg: number | null) => void;

  constructor(
    canvasContainer: HTMLElement,
    onStateRender?: () => void,
    onFastTick?: (power: number, cutAngleDeg: number | null) => void,
    private readonly isModalOpen: () => boolean = () => false
  ) {
    this.canvasContainer = canvasContainer;
    this.onStateRender = onStateRender;
    this.onFastTick = onFastTick;
    this.physics = new BilliardsPhysicsEngine();
    this.scene3d = new BilliardsScene(canvasContainer, this.physics.geometry, this.settings.clothTheme);
    this.sound = new SoundEngine();

    this.startNewMatch(this.settings.mode, this.settings.opponent);
    this.bindCanvasAndKeyboardEvents();

    this.lastFrameTime = performance.now();
    this.loop(this.lastFrameTime);
  }

  public startNewMatch(mode: GameMode, opponent: OpponentMode): void {
    this.cancelAITimer();
    this.settings.mode = mode;
    this.settings.opponent = opponent;

    this.match = createInitialMatchState(mode, opponent);

    if (mode === '8ball') {
      this.physics.setBalls(createEightBallRack());
    } else if (mode === '9ball') {
      this.physics.setBalls(createNineBallRack());
    } else {
      this.physics.setBalls(createPracticeRack());
      this.match.ballInHand = false;
    }

    this.aimAngle = 0;
    this.tipX = 0;
    this.tipY = 0;
    this.elevationDeg = 0;
    this.chalkLevel = 1.0;
    this.currentPower = 0;
    this.strokePullback = 0;
    this.strokeAnimActive = false;
    this.lastTelemetry = null;
    this.cachedPreviewKey = '';

    this.scene3d.syncBalls(this.physics.balls);
    this.autoAimAtNearestLegalBall();
    this.notifyUI();
  }

  public toggleFineAim(): boolean {
    this.fineAimMode = !this.fineAimMode;
    this.notifyUI();
    return this.fineAimMode;
  }

  public confirmBallInHand(): boolean {
    if (!this.match.ballInHand || !this.canHumanInteract()) return false;
    if (!this.hoverPlaceValid) return false;
    this.physics.placeCueBall(this.hoverPlaceX, this.hoverPlaceZ);
    this.match.ballInHand = false;
    this.match.behindHeadString = false;
    this.isDraggingBallInHand = false;
    this.cachedPreviewKey = '';
    this.scene3d.syncBalls(this.physics.balls);
    this.autoAimAtNearestLegalBall();
    this.notifyUI();
    return true;
  }

  public isHoverPlaceValid(): boolean {
    return this.hoverPlaceValid;
  }

  public setClothTheme(theme: ClothTheme): void {
    this.settings.clothTheme = theme;
    this.scene3d.setClothTheme(theme);
    this.notifyUI();
  }

  public setCameraMode(mode: CameraMode): void {
    this.scene3d.cameraMode = mode;
    this.notifyUI();
  }

  public cycleCameraMode(): void {
    const order: CameraMode[] = ['shooter', 'top', 'free'];
    const idx = (order.indexOf(this.scene3d.cameraMode) + 1) % order.length;
    this.setCameraMode(order[idx]);
  }

  public setAimAssist(level: AimAssistLevel): void {
    this.settings.aimAssist = level;
    this.notifyUI();
  }

  public setAIDifficulty(diff: AIDifficulty): void {
    this.settings.aiDifficulty = diff;
    this.notifyUI();
  }

  public setSlowMotion(enabled: boolean): void {
    this.settings.slowMotion = enabled;
    this.notifyUI();
  }

  public setLocale(locale: Locale): void {
    this.settings.locale = locale;
    this.notifyUI();
  }

  public toggleMute(): boolean {
    this.sound.muted = !this.sound.muted;
    this.notifyUI();
    return this.sound.muted;
  }

  public setTipOffset(tipX: number, tipY: number): void {
    const mag = Math.hypot(tipX, tipY);
    if (mag > 1) {
      this.tipX = tipX / mag;
      this.tipY = tipY / mag;
    } else {
      this.tipX = tipX;
      this.tipY = tipY;
    }
    this.notifyUI();
  }

  public getTipOffset(): { tipX: number; tipY: number } {
    return { tipX: this.tipX, tipY: this.tipY };
  }

  public setElevation(deg: number): void {
    this.elevationDeg = Math.max(0, Math.min(45, deg));
    this.notifyUI();
  }

  public getElevation(): number {
    return this.elevationDeg;
  }

  public chalkCue(): void {
    this.chalkLevel = 1.0;
    this.sound.playChalk();
    this.notifyUI();
  }

  public getChalkLevel(): number {
    return this.chalkLevel;
  }

  public getCurrentPower(): number {
    return this.currentPower;
  }

  public getLastTelemetry(): ShotTelemetry | null {
    return this.lastTelemetry;
  }

  public getLastAimPreview(): AimPreviewResult | null {
    return this.lastAimPreview;
  }

  /** Allows practice mode players to freely pick up and reposition the cue ball anytime */
  public triggerPracticeBallInHand(): void {
    if (this.settings.mode !== 'practice' || this.physics.isMoving()) return;
    const cue = this.physics.getCueBall();
    if (cue) {
      this.hoverPlaceX = cue.pos.x;
      this.hoverPlaceZ = cue.pos.z;
      this.hoverPlaceValid = this.physics.isValidBallPosition(cue.pos.x, cue.pos.z, 0, false);
    }
    this.match.ballInHand = true;
    this.match.behindHeadString = false;
    this.notifyUI();
  }

  public canHumanInteract(): boolean {
    if (this.match.winner !== null) return false;
    if (this.physics.isMoving() || this.strokeAnimActive) return false;
    if (this.match.players[this.match.currentPlayer].isAI) return false;
    return true;
  }

  public setPowerFromDrag(normalizedPower: number): void {
    if (!this.canHumanInteract() || this.match.ballInHand) return;
    this.isDraggingPower = true;
    this.currentPower = Math.max(0, Math.min(1, normalizedPower));
    this.strokePullback = this.currentPower * 0.36;
    this.notifyFastTick();
  }

  public releasePowerDrag(): void {
    if (!this.isDraggingPower) return;
    this.isDraggingPower = false;
    if (this.currentPower >= 0.04 && this.canHumanInteract() && !this.match.ballInHand) {
      this.triggerShotStroke(this.currentPower);
    } else {
      this.currentPower = 0;
      this.strokePullback = 0;
      this.notifyFastTick();
    }
  }

  private triggerShotStroke(power: number): void {
    this.sound.unlock();
    this.pendingShotPower = Math.max(0.04, Math.min(1, power));
    this.strokeAnimActive = true;
    this.strokeAnimProgress = 0;
  }

  private executePendingStrike(): void {
    const telemetry = this.physics.strikeCueBall({
      aimAngle: this.aimAngle,
      power: this.pendingShotPower,
      tipX: this.tipX,
      tipY: this.tipY,
      elevationDeg: this.elevationDeg,
      chalkLevel: this.chalkLevel,
    });
    this.lastTelemetry = telemetry;
    // Slight chalk wear per shot (more wear on extreme off-center English)
    const tipMag = Math.hypot(this.tipX, this.tipY);
    this.chalkLevel = Math.max(0.15, this.chalkLevel - (0.05 + tipMag * 0.09));
    this.currentPower = 0;
    this.strokePullback = 0;
    this.notifyUI();
  }

  private autoAimAtNearestLegalBall(): void {
    const cue = this.physics.getCueBall();
    if (!cue || cue.state === 'pocketed') return;
    const legalIds = getLegalTargetBallIds(this.match, this.physics.balls);
    if (legalIds.length === 0) return;

    let nearestDist = Infinity;
    let bestAngle = this.aimAngle;
    for (const id of legalIds) {
      const b = this.physics.getBall(id);
      if (!b || b.state === 'pocketed') continue;
      const d = Math.hypot(b.pos.x - cue.pos.x, b.pos.z - cue.pos.z);
      if (d < nearestDist) {
        nearestDist = d;
        bestAngle = Math.atan2(b.pos.z - cue.pos.z, b.pos.x - cue.pos.x);
      }
    }
    this.aimAngle = bestAngle;
  }

  private handleShotFinished(summary: ShotSummary): void {
    const outcome = evaluateShot(this.match, summary, this.physics.balls);

    // Re-spot any balls that must return to the foot spot (e.g., 8-ball on break or 9-ball on foul)
    for (const id of outcome.ballsToSpot) {
      this.physics.spotBall(id);
    }

    // If cue ball scratched, hide it until placed (or auto-place for AI / set default spot)
    if (summary.cueBallScratched) {
      const defaultPos = this.findSafeDefaultCuePos(outcome.behindHeadString);
      this.hoverPlaceX = defaultPos.x;
      this.hoverPlaceZ = defaultPos.z;
      this.hoverPlaceValid = true;
      this.physics.placeCueBall(defaultPos.x, defaultPos.z);
    } else if (outcome.ballInHand) {
      const cue = this.physics.getCueBall();
      if (cue) {
        this.hoverPlaceX = cue.pos.x;
        this.hoverPlaceZ = cue.pos.z;
        this.hoverPlaceValid = this.physics.isValidBallPosition(
          cue.pos.x,
          cue.pos.z,
          0,
          outcome.behindHeadString
        );
      }
    }

    // In practice mode, auto re-rack if all object balls were cleared!
    if (this.settings.mode === 'practice') {
      const remaining = this.physics.balls.filter((b) => b.id > 0 && b.state !== 'pocketed');
      if (remaining.length === 0) {
        this.physics.setBalls(createPracticeRack());
      }
    }

    this.scene3d.syncBalls(this.physics.balls);

    if (this.match.winner === null) {
      if (this.match.players[this.match.currentPlayer].isAI) {
        this.scheduleAITurn();
      } else if (!this.match.ballInHand) {
        this.autoAimAtNearestLegalBall();
      }
    }

    this.notifyUI();
  }

  private findSafeDefaultCuePos(behindHeadString: boolean): { x: number; z: number } {
    if (this.physics.isValidBallPosition(TABLE.HEAD_STRING_X - 0.02, 0, 0, behindHeadString)) {
      return { x: TABLE.HEAD_STRING_X - 0.02, z: 0 };
    }
    for (let x = TABLE.HEAD_STRING_X - 0.04; x >= -TABLE.HALF_LENGTH + 0.12; x -= 0.06) {
      for (let z = 0; Math.abs(z) <= TABLE.HALF_WIDTH - 0.12; z = z <= 0 ? -z + 0.06 : -z) {
        if (this.physics.isValidBallPosition(x, z, 0, behindHeadString)) {
          return { x, z };
        }
      }
    }
    return { x: TABLE.HEAD_STRING_X, z: 0 };
  }

  private cancelAITimer(): void {
    if (this.aiTimeoutId !== null) {
      window.clearTimeout(this.aiTimeoutId);
      this.aiTimeoutId = null;
    }
  }

  private scheduleAITurn(): void {
    this.cancelAITimer();
    this.aiTimeoutId = window.setTimeout(() => {
      this.aiTimeoutId = null;
      if (this.match.winner !== null || !this.match.players[this.match.currentPlayer].isAI) return;

      if (this.match.ballInHand) {
        const pos = chooseAIBallInHandPosition(this.physics, this.match);
        this.physics.placeCueBall(pos.x, pos.z);
        this.match.ballInHand = false;
        this.match.behindHeadString = false;
        this.scene3d.syncBalls(this.physics.balls);
      }

      const aiShot = computeAIShot(this.physics, this.match, this.settings.aiDifficulty);
      this.aimAngle = aiShot.aimAngle;
      this.tipX = aiShot.tipX;
      this.tipY = aiShot.tipY;
      this.elevationDeg = aiShot.elevationDeg;
      this.chalkLevel = 1.0;
      this.currentPower = aiShot.power;
      this.strokePullback = aiShot.power * 0.34;
      this.notifyUI();

      // Pause briefly so player can watch AI line up its shot, then strike!
      this.aiTimeoutId = window.setTimeout(() => {
        this.aiTimeoutId = null;
        if (this.match.winner !== null) return;
        this.triggerShotStroke(aiShot.power);
      }, 680);
    }, 620);
  }

  private updateBallInHandFromScreen(clientX: number, clientY: number, isTouch: boolean): void {
    // Slightly offset touch point upward so fingertip doesn't cover the cue ball
    const pt = this.scene3d.screenToTableXZ(clientX, isTouch ? clientY - 26 : clientY);
    if (!pt) return;
    const clampedX = Math.max(
      -TABLE.HALF_LENGTH + 0.032,
      Math.min(
        this.match.behindHeadString ? TABLE.HEAD_STRING_X - 0.002 : TABLE.HALF_LENGTH - 0.032,
        pt.x
      )
    );
    const clampedZ = Math.max(
      -TABLE.HALF_WIDTH + 0.032,
      Math.min(TABLE.HALF_WIDTH - 0.032, pt.z)
    );
    this.hoverPlaceX = clampedX;
    this.hoverPlaceZ = clampedZ;
    this.hoverPlaceValid = this.physics.isValidBallPosition(
      clampedX,
      clampedZ,
      0,
      this.match.behindHeadString
    );
    this.physics.placeCueBall(clampedX, clampedZ);
    this.scene3d.syncBalls(this.physics.balls);
  }

  private bindCanvasAndKeyboardEvents(): void {
    const dom = this.scene3d.renderer.domElement;

    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('pointerdown', (e) => {
      this.sound.unlock();
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      // Two-finger pinch gesture on touch devices -> zoom & pitch
      if (this.activePointers.size === 2) {
        this.isDraggingAim = false;
        this.isDraggingOrbit = false;
        this.isDraggingBallInHand = false;
        const pts = Array.from(this.activePointers.values());
        this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.lastPinchCenterY = 0.5 * (pts[0].y + pts[1].y);
        return;
      }

      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      const isTouch = e.pointerType === 'touch';

      // Ball-in-hand placement: mouse clicks confirm immediately; touch drags smoothly first
      if (e.button === 0 && this.match.ballInHand && this.canHumanInteract()) {
        this.updateBallInHandFromScreen(e.clientX, e.clientY, isTouch);
        if (isTouch) {
          this.isDraggingBallInHand = true;
          dom.setPointerCapture(e.pointerId);
          this.notifyUI();
        } else {
          this.confirmBallInHand();
        }
        return;
      }

      // Right mouse or Free camera -> orbit view
      if (e.button === 2 || this.scene3d.cameraMode === 'free') {
        this.isDraggingOrbit = true;
        this.canvasContainer.classList.add('dragging');
        dom.setPointerCapture(e.pointerId);
        return;
      }

      // Left mouse / single touch -> aim cue
      if (e.button === 0 && this.canHumanInteract()) {
        this.isDraggingAim = true;
        this.canvasContainer.classList.add('dragging');
        dom.setPointerCapture(e.pointerId);

        if (this.scene3d.cameraMode === 'top') {
          this.pointAimTowardScreen(e.clientX, e.clientY);
        }
      }
    });

    dom.addEventListener('pointermove', (e) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // Multi-touch pinch zoom + vertical pitch tilt
      if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const centerY = 0.5 * (pts[0].y + pts[1].y);
        const dPinch = (this.lastPinchDist - dist) * 0.0055;
        const dTilt = (centerY - this.lastPinchCenterY) * 0.004;
        this.lastPinchDist = dist;
        this.lastPinchCenterY = centerY;

        if (this.scene3d.cameraMode === 'free') {
          this.scene3d.freeDistance = Math.max(1.3, Math.min(4.6, this.scene3d.freeDistance + dPinch));
          this.scene3d.freePitch = Math.max(0.16, Math.min(1.42, this.scene3d.freePitch + dTilt));
        } else {
          this.scene3d.shooterDistance = Math.max(
            0.78,
            Math.min(2.35, this.scene3d.shooterDistance + dPinch)
          );
          this.scene3d.shooterPitch = Math.max(
            0.12,
            Math.min(1.18, this.scene3d.shooterPitch + dTilt)
          );
        }
        return;
      }

      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      const isTouch = e.pointerType === 'touch';

      if (this.match.ballInHand && this.canHumanInteract()) {
        if (!isTouch || this.isDraggingBallInHand) {
          this.updateBallInHandFromScreen(e.clientX, e.clientY, isTouch);
        }
        return;
      }

      const isFine = this.shiftHeld || this.fineAimMode;

      if (this.isDraggingOrbit) {
        if (this.scene3d.cameraMode === 'free') {
          this.scene3d.freeYaw += dx * 0.0065;
          this.scene3d.freePitch = Math.max(0.16, Math.min(1.42, this.scene3d.freePitch + dy * 0.0055));
        } else {
          this.scene3d.shooterPitch = Math.max(
            0.12,
            Math.min(1.18, this.scene3d.shooterPitch + dy * 0.0045)
          );
          const speed = isFine ? 0.001 : 0.0042;
          this.aimAngle += dx * speed;
        }
        return;
      }

      if (this.isDraggingAim && this.canHumanInteract()) {
        if (this.scene3d.cameraMode === 'top') {
          this.pointAimTowardScreen(e.clientX, e.clientY);
        } else {
          const baseSens = isTouch ? 0.0052 : 0.0042;
          const sensitivity = isFine ? baseSens * 0.2 : baseSens;
          this.aimAngle += dx * sensitivity;
          this.scene3d.shooterPitch = Math.max(
            0.12,
            Math.min(1.12, this.scene3d.shooterPitch + dy * 0.0022)
          );
        }
      }
    });

    const endDrag = (e: PointerEvent) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size === 0) {
        this.isDraggingAim = false;
        this.isDraggingOrbit = false;
        this.isDraggingBallInHand = false;
        this.canvasContainer.classList.remove('dragging');
      }
    };
    dom.addEventListener('pointerup', endDrag);
    dom.addEventListener('pointercancel', endDrag);

    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const delta = Math.sign(e.deltaY) * 0.12;
        if (this.scene3d.cameraMode === 'free') {
          this.scene3d.freeDistance = Math.max(1.3, Math.min(4.6, this.scene3d.freeDistance + delta));
        } else {
          this.scene3d.shooterDistance = Math.max(
            0.78,
            Math.min(2.35, this.scene3d.shooterDistance + delta)
          );
        }
      },
      { passive: false }
    );

    window.addEventListener('resize', () => this.scene3d.resize());

    const { signal } = this.keyboardEvents;
    const keyboardBlocked = () =>
      document.hidden ||
      this.isModalOpen() ||
      document.activeElement?.matches('input, textarea, select, button, a[href], [contenteditable]');

    const cancelCharge = () => {
      if (!this.isChargingSpace) return;
      this.isChargingSpace = false;
      this.currentPower = 0;
      this.strokePullback = 0;
      this.notifyFastTick();
    };
    const resetKeyboard = () => {
      this.keysHeld.clear();
      this.shiftHeld = false;
      cancelCharge();
    };
    window.addEventListener('blur', resetKeyboard, { signal });
    document.addEventListener('visibilitychange', resetKeyboard, { signal });
    document.addEventListener('focusin', resetKeyboard, { signal });

    window.addEventListener('keydown', (e) => {
      if (keyboardBlocked()) return resetKeyboard();
      if (e.code === 'Space') e.preventDefault();
      // The frame loop handles held keys. A repeat must never restart cancelled input.
      if (e.repeat) return;
      if (e.key === 'Shift') this.shiftHeld = true;
      this.keysHeld.add(e.code);

      if (e.code === 'KeyC') {
        this.cycleCameraMode();
      } else if (e.code === 'KeyK') {
        this.chalkCue();
      } else if (e.code === 'Escape') {
        cancelCharge();
      } else if (e.code === 'Space') {
        if (!this.isChargingSpace && this.canHumanInteract() && !this.match.ballInHand) {
          this.sound.unlock();
          this.isChargingSpace = true;
          this.spaceChargeDir = 1;
          this.currentPower = 0.06;
        }
      }
    }, { signal });

    window.addEventListener('keyup', (e) => {
      if (keyboardBlocked()) return resetKeyboard();
      if (e.key === 'Shift') this.shiftHeld = false;
      this.keysHeld.delete(e.code);

      if (e.code === 'Space' && this.isChargingSpace) {
        this.isChargingSpace = false;
        if (this.canHumanInteract() && !this.match.ballInHand && this.currentPower >= 0.04) {
          this.triggerShotStroke(this.currentPower);
        } else {
          this.currentPower = 0;
          this.strokePullback = 0;
          this.notifyUI();
        }
      }
    }, { signal });
  }

  private pointAimTowardScreen(clientX: number, clientY: number): void {
    const cue = this.physics.getCueBall();
    const pt = this.scene3d.screenToTableXZ(clientX, clientY);
    if (!cue || !pt) return;
    const dx = pt.x - cue.pos.x;
    const dz = pt.z - cue.pos.z;
    if (Math.hypot(dx, dz) > 0.02) {
      this.aimAngle = Math.atan2(dz, dx);
    }
  }

  private notifyUI(): void {
    this.canvasContainer.classList.toggle(
      'ball-in-hand',
      this.match.ballInHand && this.canHumanInteract()
    );
    this.onStateRender?.();
  }

  private notifyFastTick(): void {
    const cut =
      this.lastAimPreview && this.lastAimPreview.hitType === 'ball'
        ? this.lastAimPreview.cutAngleDeg
        : null;
    this.onFastTick?.(this.currentPower, cut);
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    // 1) Keyboard precision aiming (ArrowLeft/Right or A/D)
    if (this.canHumanInteract() && !this.match.ballInHand) {
      const aimRate = this.shiftHeld || this.fineAimMode ? 0.18 : 1.05;
      if (this.keysHeld.has('ArrowLeft') || this.keysHeld.has('KeyA')) {
        this.aimAngle -= aimRate * rawDt;
      }
      if (this.keysHeld.has('ArrowRight') || this.keysHeld.has('KeyD')) {
        this.aimAngle += aimRate * rawDt;
      }
    }

    // 2) Spacebar power oscillation charge (fast path without full DOM re-render)
    if (this.isChargingSpace) {
      this.currentPower += this.spaceChargeDir * 0.92 * rawDt;
      if (this.currentPower >= 1) {
        this.currentPower = 1;
        this.spaceChargeDir = -1;
      } else if (this.currentPower <= 0.05) {
        this.currentPower = 0.05;
        this.spaceChargeDir = 1;
      }
      this.strokePullback = this.currentPower * 0.36;
      this.notifyFastTick();
    }

    // 3) Crisp forward cue stroke animation before impact
    if (this.strokeAnimActive) {
      this.strokeAnimProgress += rawDt * 12.5;
      if (this.strokeAnimProgress >= 1) {
        this.strokeAnimActive = false;
        this.strokePullback = -0.025;
        this.executePendingStrike();
      } else {
        const startPull = this.pendingShotPower * 0.36;
        const t = this.strokeAnimProgress * this.strokeAnimProgress;
        this.strokePullback = startPull * (1 - t) - 0.015 * t;
      }
    }

    // 4) Step physics engine (fast O(1) idle skip when stationary!)
    const timeScale = this.settings.slowMotion ? 0.32 : 1.0;
    const shotSummary = this.physics.step(rawDt * timeScale);

    // 5) Play real-time procedural Web Audio collision events
    const events = this.physics.drainFrameEvents();
    if (events.length > 0) {
      this.sound.playEvents(events);
    }

    if (shotSummary) {
      this.cachedPreviewKey = '';
      this.handleShotFinished(shotSummary);
    }

    // 6) Sync 3D balls only while moving (or just settled), update cue, aiming guides, and camera
    const ballsMoving = this.physics.isMoving();
    if (ballsMoving) {
      this.scene3d.syncBalls(this.physics.balls);
    }
    const cue = this.physics.getCueBall();

    const showAimAndCue =
      !ballsMoving &&
      !this.match.ballInHand &&
      this.match.winner === null &&
      Boolean(cue && cue.state !== 'pocketed');

    if (showAimAndCue && cue) {
      this.scene3d.updateCueStick({
        visible: true,
        cueX: cue.pos.x,
        cueZ: cue.pos.z,
        aimAngle: this.aimAngle,
        elevationDeg: this.elevationDeg,
        tipX: this.tipX,
        tipY: this.tipY,
        pullback: this.strokePullback,
      });

      // Dirty-check aim raycast so stationary frames do ZERO redundant raycasts!
      const assist = this.match.players[this.match.currentPlayer].isAI
        ? 'off'
        : this.settings.aimAssist;
      const previewKey = `${this.aimAngle.toFixed(5)}|${cue.pos.x.toFixed(4)}|${cue.pos.z.toFixed(4)}|${assist}|${this.match.shotCount}`;
      if (previewKey !== this.cachedPreviewKey) {
        this.cachedPreviewKey = previewKey;
        const preview = computeAimPreview(this.physics, this.aimAngle);
        this.lastAimPreview = preview;
        const legalIds = getLegalTargetBallIds(this.match, this.physics.balls);
        const isTargetLegal =
          !preview ||
          preview.hitType !== 'ball' ||
          preview.targetBallId === null ||
          legalIds.includes(preview.targetBallId);

        this.scene3d.updateAimGuides(preview, assist, isTargetLegal);
        this.notifyFastTick();
      }
    } else {
      this.cachedPreviewKey = '';
      this.scene3d.updateCueStick({
        visible: false,
        cueX: 0,
        cueZ: 0,
        aimAngle: 0,
        elevationDeg: 0,
        tipX: 0,
        tipY: 0,
        pullback: 0,
      });
      this.scene3d.updateAimGuides(null, 'off', true);
    }

    this.scene3d.updatePlacementOverlay(
      this.match.ballInHand && this.canHumanInteract(),
      this.hoverPlaceX,
      this.hoverPlaceZ,
      this.hoverPlaceValid,
      this.match.behindHeadString
    );

    this.scene3d.updateCamera(
      rawDt,
      cue ? { x: cue.pos.x, z: cue.pos.z } : null,
      this.aimAngle,
      ballsMoving,
      this.match.ballInHand && this.canHumanInteract()
    );

    this.scene3d.render();
  };

  public getBallGroupLabel(playerIdx: 0 | 1): string {
    const zh = this.settings.locale === 'zh';
    if (this.match.mode === '9ball') {
      return zh ? `得分: ${this.match.players[playerIdx].score}` : `Score: ${this.match.players[playerIdx].score}`;
    }
    if (this.match.mode === 'practice') {
      return playerIdx === 0
        ? zh
          ? `总进袋 ${this.match.practiceTotalPocketed} · 连进 ${this.match.practiceStreak}`
          : `Potted ${this.match.practiceTotalPocketed} · Streak ${this.match.practiceStreak}`
        : '';
    }
    const g = this.match.players[playerIdx].group;
    if (g === 'solids') return zh ? '全色球 (1-7)' : 'Solids (1-7)';
    if (g === 'stripes') return zh ? '花色球 (9-15)' : 'Stripes (9-15)';
    return zh ? '开放球局' : 'Open Table';
  }

  public getBallBadgesForPlayer(playerIdx: 0 | 1): Array<{ id: number; color: string; isStripe: boolean; pocketed: boolean }> {
    const mapIds = (ids: number[]) =>
      ids.map((id) => {
        const b = this.physics.getBall(id);
        const info = BALL_INFO[id];
        return {
          id,
          color: info.color,
          isStripe: info.isStripe,
          pocketed: !b || b.state === 'pocketed',
        };
      });

    if (this.match.mode === '9ball') {
      return playerIdx === 0 ? mapIds([1, 2, 3, 4, 5, 6, 7, 8, 9]) : [];
    }
    if (this.match.mode === 'practice') {
      return [];
    }
    const g = this.match.players[playerIdx].group;
    if (g === 'solids') return mapIds([1, 2, 3, 4, 5, 6, 7]);
    if (g === 'stripes') return mapIds([9, 10, 11, 12, 13, 14, 15]);
    return [];
  }

  public destroy(): void {
    this.keyboardEvents.abort();
    cancelAnimationFrame(this.rafId);
    this.cancelAITimer();
    this.scene3d.dispose();
  }
}
