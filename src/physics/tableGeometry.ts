import { BALL, TABLE } from './constants';
import { CushionSegment, PocketDef } from './types';

export interface TableGeometry {
  pockets: PocketDef[];
  cushions: CushionSegment[];
  /** Visual polygons for each of the 6 cushion rubber bodies (for exact 3D extrusion matching physics!) */
  cushionPolygons: Array<Array<{ x: number; z: number }>>;
}

function makeSegment(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  inwardHintX: number,
  inwardHintZ: number,
  isJaw: boolean,
  railId: string
): CushionSegment {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  // Two perpendicular candidates
  let nx = -dz / len;
  let nz = dx / len;
  if (nx * inwardHintX + nz * inwardHintZ < 0) {
    nx = -nx;
    nz = -nz;
  }
  return { ax, az, bx, bz, nx, nz, isJaw, railId };
}

/**
 * Constructs physically accurate WPA tournament table cushion segments,
 * angled pocket jaws, and circular pocket drop shelves.
 *
 * Playing field: x in [-HL, +HL], z in [-HW, +HW].
 */
export function buildTableGeometry(): TableGeometry {
  const HL = TABLE.HALF_LENGTH; // 1.27 m
  const HW = TABLE.HALF_WIDTH;  // 0.635 m
  const R = BALL.RADIUS;        // 0.028575 m

  // Corner pocket cutout along rail from the exact corner (HL, HW):
  // Corner opening diagonal = cornerCut * sqrt(2).
  // Target WPA corner mouth ~ 4.5" (0.114m) to 4.6" (0.117m) -> ~0.125m playable -> cornerCut ~ 0.088m
  const cornerCut = 0.090;
  // Side pocket half-opening along the long rail:
  // Target WPA side mouth ~ 5.0" (0.127m) to 5.2" (0.132m) -> sideHalf ~ 0.068m
  const sideHalf = 0.069;

  // Jaw depth extending back into the rail cushion
  const jawDepth = 0.072;
  // Side jaw flare (angled slightly inward as it goes into the pocket)
  const sideJawInset = 0.015;
  // Corner jaw flare (standard ~142 deg corner facing angle)
  const cornerJawExtend = 0.056;

  // Pocket centers & drop shelves
  // Corner pocket center is recessed diagonally just past the corner
  const cornerPocketOffset = 0.030;
  const cornerDropRadius = 0.062; // ball center crosses this to tip into corner pocket
  const cornerLinerRadius = 0.068;

  // Side pocket center is recessed slightly behind the long rail line
  const sidePocketRecess = 0.036;
  const sideDropRadius = 0.060;
  const sideLinerRadius = 0.066;

  const pockets: PocketDef[] = [
    {
      id: 0,
      name: 'Top-Left Corner',
      x: -HL - cornerPocketOffset,
      z: -HW - cornerPocketOffset,
      dropRadius: cornerDropRadius,
      linerRadius: cornerLinerRadius,
      isCorner: true,
    },
    {
      id: 1,
      name: 'Top Side',
      x: 0,
      z: -HW - sidePocketRecess,
      dropRadius: sideDropRadius,
      linerRadius: sideLinerRadius,
      isCorner: false,
    },
    {
      id: 2,
      name: 'Top-Right Corner',
      x: HL + cornerPocketOffset,
      z: -HW - cornerPocketOffset,
      dropRadius: cornerDropRadius,
      linerRadius: cornerLinerRadius,
      isCorner: true,
    },
    {
      id: 3,
      name: 'Bottom-Right Corner',
      x: HL + cornerPocketOffset,
      z: HW + cornerPocketOffset,
      dropRadius: cornerDropRadius,
      linerRadius: cornerLinerRadius,
      isCorner: true,
    },
    {
      id: 4,
      name: 'Bottom Side',
      x: 0,
      z: HW + sidePocketRecess,
      dropRadius: sideDropRadius,
      linerRadius: sideLinerRadius,
      isCorner: false,
    },
    {
      id: 5,
      name: 'Bottom-Left Corner',
      x: -HL - cornerPocketOffset,
      z: HW + cornerPocketOffset,
      dropRadius: cornerDropRadius,
      linerRadius: cornerLinerRadius,
      isCorner: true,
    },
  ];

  // Ensure a ball resting against the straight rail can never prematurely fall into a pocket
  // Distance from (-HL + cornerCut, -HW + R) to corner pocket (-HL - offset, -HW - offset):
  // dx = cornerCut + offset = 0.120, dz = R + offset = 0.0585 -> dist = 0.133 > cornerDropRadius (0.062). Safe!
  // Distance from (sideHalf, -HW + R) to side pocket (0, -HW - recess):
  // dx = 0.069, dz = 0.0645 -> dist = 0.094 > sideDropRadius (0.060). Safe!
  void R;

  const cushions: CushionSegment[] = [];
  const cushionPolygons: Array<Array<{ x: number; z: number }>> = [];

  // Helper to add a cushion strip (left jaw + straight nose + right jaw) and also record its polygon for 3D rendering
  // 1) Top-Left Long Rail (z = -HW, x from -HL + cornerCut to -sideHalf)
  {
    const ax = -HL + cornerCut;
    const az = -HW;
    const bx = -sideHalf;
    const bz = -HW;
    const jawLeftX = ax - cornerJawExtend;
    const jawLeftZ = az - jawDepth;
    const jawRightX = bx + sideJawInset;
    const jawRightZ = bz - jawDepth;

    cushions.push(
      makeSegment(jawLeftX, jawLeftZ, ax, az, 1, 1, true, 'top_left_corner_jaw'),
      makeSegment(ax, az, bx, bz, 0, 1, false, 'top_left_rail'),
      makeSegment(bx, bz, jawRightX, jawRightZ, -1, 0.3, true, 'top_side_left_jaw')
    );
    cushionPolygons.push([
      { x: jawLeftX, z: jawLeftZ },
      { x: ax, z: az },
      { x: bx, z: bz },
      { x: jawRightX, z: jawRightZ },
    ]);
  }

  // 2) Top-Right Long Rail (z = -HW, x from +sideHalf to +HL - cornerCut)
  {
    const ax = sideHalf;
    const az = -HW;
    const bx = HL - cornerCut;
    const bz = -HW;
    const jawLeftX = ax - sideJawInset;
    const jawLeftZ = az - jawDepth;
    const jawRightX = bx + cornerJawExtend;
    const jawRightZ = bz - jawDepth;

    cushions.push(
      makeSegment(jawLeftX, jawLeftZ, ax, az, 1, 0.3, true, 'top_side_right_jaw'),
      makeSegment(ax, az, bx, bz, 0, 1, false, 'top_right_rail'),
      makeSegment(bx, bz, jawRightX, jawRightZ, -1, 1, true, 'top_right_corner_jaw')
    );
    cushionPolygons.push([
      { x: jawLeftX, z: jawLeftZ },
      { x: ax, z: az },
      { x: bx, z: bz },
      { x: jawRightX, z: jawRightZ },
    ]);
  }

  // 3) Bottom-Left Long Rail (z = +HW, x from -HL + cornerCut to -sideHalf)
  {
    const ax = -HL + cornerCut;
    const az = HW;
    const bx = -sideHalf;
    const bz = HW;
    const jawLeftX = ax - cornerJawExtend;
    const jawLeftZ = az + jawDepth;
    const jawRightX = bx + sideJawInset;
    const jawRightZ = bz + jawDepth;

    cushions.push(
      makeSegment(jawLeftX, jawLeftZ, ax, az, 1, -1, true, 'bottom_left_corner_jaw'),
      makeSegment(ax, az, bx, bz, 0, -1, false, 'bottom_left_rail'),
      makeSegment(bx, bz, jawRightX, jawRightZ, -1, -0.3, true, 'bottom_side_left_jaw')
    );
    cushionPolygons.push([
      { x: jawLeftX, z: jawLeftZ },
      { x: ax, z: az },
      { x: bx, z: bz },
      { x: jawRightX, z: jawRightZ },
    ]);
  }

  // 4) Bottom-Right Long Rail (z = +HW, x from +sideHalf to +HL - cornerCut)
  {
    const ax = sideHalf;
    const az = HW;
    const bx = HL - cornerCut;
    const bz = HW;
    const jawLeftX = ax - sideJawInset;
    const jawLeftZ = az + jawDepth;
    const jawRightX = bx + cornerJawExtend;
    const jawRightZ = bz + jawDepth;

    cushions.push(
      makeSegment(jawLeftX, jawLeftZ, ax, az, 1, -0.3, true, 'bottom_side_right_jaw'),
      makeSegment(ax, az, bx, bz, 0, -1, false, 'bottom_right_rail'),
      makeSegment(bx, bz, jawRightX, jawRightZ, -1, -1, true, 'bottom_right_corner_jaw')
    );
    cushionPolygons.push([
      { x: jawLeftX, z: jawLeftZ },
      { x: ax, z: az },
      { x: bx, z: bz },
      { x: jawRightX, z: jawRightZ },
    ]);
  }

  // 5) Head Short Rail (Left, x = -HL, z from -HW + cornerCut to +HW - cornerCut)
  {
    const ax = -HL;
    const az = -HW + cornerCut;
    const bx = -HL;
    const bz = HW - cornerCut;
    const jawTopX = ax - jawDepth;
    const jawTopZ = az - cornerJawExtend;
    const jawBotX = bx - jawDepth;
    const jawBotZ = bz + cornerJawExtend;

    cushions.push(
      makeSegment(jawTopX, jawTopZ, ax, az, 1, 1, true, 'head_top_jaw'),
      makeSegment(ax, az, bx, bz, 1, 0, false, 'head_rail'),
      makeSegment(bx, bz, jawBotX, jawBotZ, 1, -1, true, 'head_bottom_jaw')
    );
    cushionPolygons.push([
      { x: jawTopX, z: jawTopZ },
      { x: ax, z: az },
      { x: bx, z: bz },
      { x: jawBotX, z: jawBotZ },
    ]);
  }

  // 6) Foot Short Rail (Right, x = +HL, z from -HW + cornerCut to +HW - cornerCut)
  {
    const ax = HL;
    const az = -HW + cornerCut;
    const bx = HL;
    const bz = HW - cornerCut;
    const jawTopX = ax + jawDepth;
    const jawTopZ = az - cornerJawExtend;
    const jawBotX = bx + jawDepth;
    const jawBotZ = bz + cornerJawExtend;

    cushions.push(
      makeSegment(jawTopX, jawTopZ, ax, az, -1, 1, true, 'foot_top_jaw'),
      makeSegment(ax, az, bx, bz, -1, 0, false, 'foot_rail'),
      makeSegment(bx, bz, jawBotX, jawBotZ, -1, -1, true, 'foot_bottom_jaw')
    );
    cushionPolygons.push([
      { x: jawTopX, z: jawTopZ },
      { x: ax, z: az },
      { x: bx, z: bz },
      { x: jawBotX, z: jawBotZ },
    ]);
  }

  return { pockets, cushions, cushionPolygons };
}
