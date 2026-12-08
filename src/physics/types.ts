export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export type BallMotionState = 'stationary' | 'sliding' | 'rolling' | 'spinning' | 'dropping' | 'pocketed';

export interface BallState {
  id: number; // 0 = cue ball, 1..15 = object balls
  pos: Vec3;
  vel: Vec3;
  omega: Vec3; // rad/s in world coordinates
  quat: Quat;  // 3D orientation for visual rotation
  state: BallMotionState;
  pocketIndex: number; // -1 if not in pocket, 0..5 if dropping/pocketed
}

export interface CushionSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  nx: number; // inward unit normal X
  nz: number; // inward unit normal Z
  isJaw: boolean;
  railId: string;
}

export interface PocketDef {
  id: number;
  name: string;
  x: number;
  z: number;
  dropRadius: number;
  linerRadius: number;
  isCorner: boolean;
}

export interface CueShotParams {
  /** Horizontal aim angle in radians (0 = +X toward foot rail, PI/2 = +Z) */
  aimAngle: number;
  /** Cue stick speed / shot strength normalized [0.02..1.0] or m/s via powerToSpeed */
  power: number;
  /** Normalized horizontal tip offset [-1..1] (+ = right English, - = left English) */
  tipX: number;
  /** Normalized vertical tip offset [-1..1] (+ = topspin/follow, - = backspin/draw) */
  tipY: number;
  /** Cue elevation angle in degrees [0..55] */
  elevationDeg: number;
  /** Chalk level [0..1]; affects miscue threshold */
  chalkLevel?: number;
}

export interface ShotTelemetry {
  initialSpeedMs: number;
  topspinRpm: number;
  sidespinRpm: number;
  swerveSpinRpm: number;
  deflectionDeg: number;
  miscue: boolean;
  elevationDeg: number;
}

export type PhysicsEventType =
  | 'cue_strike'
  | 'ball_ball'
  | 'ball_cushion'
  | 'ball_pocket_drop'
  | 'ball_pocketed';

export interface PhysicsEvent {
  type: PhysicsEventType;
  time: number;
  ballA: number;
  ballB?: number;
  pocketId?: number;
  railId?: string;
  speed: number; // impact speed in m/s for audio scaling
  x: number;
  z: number;
  miscue?: boolean;
}

export interface ShotSummary {
  firstContactBallId: number | null;
  pocketedBallIds: number[];
  cushionContactBallIds: number[];
  cushionContactAfterFirstHit: boolean;
  cueBallScratched: boolean;
  miscue: boolean;
  events: PhysicsEvent[];
}
