/**
 * Standard WPA 9-foot tournament pool table & Aramith ball physical constants (SI units: meters, kg, seconds)
 */
export const TABLE = {
  /** Playing surface length along X axis (100 inches = 2.54 m) */
  LENGTH: 2.54,
  /** Playing surface width along Z axis (50 inches = 1.27 m) */
  WIDTH: 1.27,
  HALF_LENGTH: 1.27,
  HALF_WIDTH: 0.635,
  /** Head string X position (kitchen line: 1/4 from head rail) */
  HEAD_STRING_X: -0.635,
  /** Foot spot X position (rack apex: 1/4 from foot rail) */
  FOOT_SPOT_X: 0.635,
  /** Cushion rail visual width around playing field */
  RAIL_WIDTH: 0.125,
  /** Cushion nose height above cloth */
  CUSHION_HEIGHT: 0.0365,
  /** Table cloth elevation from room floor (for 3D staging) */
  CLOTH_Y_WORLD: 0.78,
} as const;

export const BALL = {
  /** Standard pool ball radius (2.25 inches diameter -> 0.028575 m radius) */
  RADIUS: 0.028575,
  DIAMETER: 0.05715,
  /** Standard phenolic resin ball mass (0.170 kg) */
  MASS: 0.17,
  /** Moment of inertia factor for solid sphere: I = (2/5) m R^2 */
  INERTIA_FACTOR: 0.4,
} as const;

export const PHYSICS = {
  GRAVITY: 9.81,
  /** Fixed physics sub-step frequency (480 Hz -> ~2.08 ms step, zero tunneling at 12 m/s break!) */
  FIXED_DT: 1 / 480,
  /** Max cue ball speed on full-power break shot (m/s) */
  MAX_SHOT_SPEED: 9.2,
  /** Min cue ball speed on soft touch shot (m/s) */
  MIN_SHOT_SPEED: 0.35,
  /** Sliding kinetic friction coefficient on tournament worsted cloth (Simonis 860) */
  MU_SLIDE: 0.20,
  /** Rolling resistance coefficient on tournament cloth */
  MU_ROLL: 0.0155,
  /** Spin deceleration coefficient for vertical sidespin (rad/s^2 = MU_SPIN * g / R) */
  MU_SPIN: 0.044,
  /** Ball-to-ball coefficient of restitution (Aramith phenolic) */
  RESTITUTION_BALL: 0.945,
  /** Ball-to-ball tangential contact friction (cut-induced & spin-induced throw) */
  MU_BALL_BALL: 0.058,
  /** Cushion rubber coefficient of restitution */
  RESTITUTION_CUSHION: 0.79,
  /** Pocket jaw facing restitution (slightly softer leather/rubber facing) */
  RESTITUTION_JAW: 0.68,
  /** Cushion tangential grip friction (how strongly English / sidespin alters rebound angle) */
  MU_CUSHION: 0.24,
  /** Velocity threshold to snap sliding to rolling (m/s) */
  SLIP_EPSILON: 0.008,
  /** Speed threshold to consider a ball completely stopped (m/s) */
  STOP_VEL_EPSILON: 0.0045,
  /** Angular speed threshold to consider spin completely stopped (rad/s) */
  STOP_OMEGA_EPSILON: 0.12,
  /** Max normalized tip offset from center before hitting edge (fraction of R) */
  MAX_TIP_OFFSET_RATIO: 0.70,
  /** Miscue onset radius ratio (at full chalk; drops if chalk is low) */
  MISCUE_THRESHOLD_CHALKED: 0.64,
  /** Cue deflection (squirt) coefficient in radians at tipX = 1.0 */
  SQUIRT_RAD_PER_UNIT: 0.018,
  /** Collision solver iterations per substep (tight break racks need multi-pass) */
  COLLISION_ITERATIONS: 4,
} as const;

/** Authentic Aramith Tournament Pool Ball Colors & Metadata */
export interface BallVisualInfo {
  id: number;
  name: string;
  zhName: string;
  color: string;
  isStripe: boolean;
  group: 'cue' | 'solid' | 'eight' | 'stripe';
}

export const BALL_INFO: Record<number, BallVisualInfo> = {
  0: { id: 0, name: 'Cue Ball', zhName: '母球', color: '#f6f2e6', isStripe: false, group: 'cue' },
  1: { id: 1, name: '1 Solid Yellow', zhName: '1号黄球', color: '#f2c318', isStripe: false, group: 'solid' },
  2: { id: 2, name: '2 Solid Blue', zhName: '2号蓝球', color: '#1b55b8', isStripe: false, group: 'solid' },
  3: { id: 3, name: '3 Solid Red', zhName: '3号红球', color: '#d42620', isStripe: false, group: 'solid' },
  4: { id: 4, name: '4 Solid Purple', zhName: '4号紫球', color: '#58288a', isStripe: false, group: 'solid' },
  5: { id: 5, name: '5 Solid Orange', zhName: '5号橙球', color: '#eb6518', isStripe: false, group: 'solid' },
  6: { id: 6, name: '6 Solid Green', zhName: '6号绿球', color: '#14783e', isStripe: false, group: 'solid' },
  7: { id: 7, name: '7 Solid Maroon', zhName: '7号棕红球', color: '#7a1c22', isStripe: false, group: 'solid' },
  8: { id: 8, name: '8 Ball', zhName: '黑八', color: '#141519', isStripe: false, group: 'eight' },
  9: { id: 9, name: '9 Stripe Yellow', zhName: '9号花黄', color: '#f2c318', isStripe: true, group: 'stripe' },
  10: { id: 10, name: '10 Stripe Blue', zhName: '10号花蓝', color: '#1b55b8', isStripe: true, group: 'stripe' },
  11: { id: 11, name: '11 Stripe Red', zhName: '11号花红', color: '#d42620', isStripe: true, group: 'stripe' },
  12: { id: 12, name: '12 Stripe Purple', zhName: '12号花紫', color: '#58288a', isStripe: true, group: 'stripe' },
  13: { id: 13, name: '13 Stripe Orange', zhName: '13号花橙', color: '#eb6518', isStripe: true, group: 'stripe' },
  14: { id: 14, name: '14 Stripe Green', zhName: '14号花绿', color: '#14783e', isStripe: true, group: 'stripe' },
  15: { id: 15, name: '15 Stripe Maroon', zhName: '15号花棕红', color: '#7a1c22', isStripe: true, group: 'stripe' },
};
