import * as THREE from 'three';
import { AimPreviewResult } from '../physics/aiming';
import { BALL, TABLE } from '../physics/constants';
import { TableGeometry } from '../physics/tableGeometry';
import { BallState } from '../physics/types';
import {
  CLOTH_THEMES,
  ClothTheme,
  createBallTexture,
  createContactShadowTexture,
  createFeltTextures,
  createWoodTexture,
} from './textures';

export type CameraMode = 'shooter' | 'top' | 'free';
export type AimAssistLevel = 'full' | 'short' | 'off';

/** Height threshold above which the suspended overhead lamp fixture is hidden to avoid obstructing the view. */
const LAMP_HIDE_CAMERA_Y = 1.45;

export function shouldHideOverheadLamp(
  cameraMode: CameraMode,
  ballInHand: boolean,
  currentCamY: number,
  desiredCamY: number
): boolean {
  return (
    cameraMode === 'top' ||
    ballInHand ||
    currentCamY > LAMP_HIDE_CAMERA_Y ||
    desiredCamY > LAMP_HIDE_CAMERA_Y
  );
}

export interface CueVisualState {
  visible: boolean;
  cueX: number;
  cueZ: number;
  aimAngle: number;
  elevationDeg: number;
  tipX: number;
  tipY: number;
  /** Pullback distance in meters [0..0.38] */
  pullback: number;
}

export class BilliardsScene {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly isMobile: boolean;

  private container: HTMLElement;
  private geometry: TableGeometry;

  private feltMesh!: THREE.Mesh;
  private cushionMeshes: THREE.Mesh[] = [];
  private lampGroup!: THREE.Group;
  private ballMeshes = new Map<number, THREE.Mesh>();
  private shadowMeshes = new Map<number, THREE.Mesh>();
  private sharedBallGeo: THREE.SphereGeometry;
  private sharedShadowGeo: THREE.PlaneGeometry;
  private sharedShadowTex: THREE.CanvasTexture;
  private cueGroup!: THREE.Group;

  // Aiming guide objects (zero-allocation in-place Float32Arrays)
  private aimGroup!: THREE.Group;
  private cueLine!: THREE.Line;
  private targetLine!: THREE.Line;
  private deflectLine!: THREE.Line;
  private ghostRing!: THREE.Mesh;

  // Ball-in-hand placement overlay
  private placementGroup!: THREE.Group;
  private placementRing!: THREE.Mesh;
  private kitchenOverlay!: THREE.Mesh;

  // Camera state
  public cameraMode: CameraMode = 'shooter';
  public shooterPitch = 0.34; // radians above horizontal
  public shooterDistance = 1.28;
  public freeYaw = -Math.PI * 0.5;
  public freePitch = 0.68;
  public freeDistance = 2.65;

  private currentCamPos = new THREE.Vector3(-2.1, 0.9, 0);
  private currentCamTarget = new THREE.Vector3(0, 0, 0);
  // Pre-allocated scratch vectors (zero GC allocations per frame!)
  private readonly _desiredPos = new THREE.Vector3();
  private readonly _desiredTarget = new THREE.Vector3();
  private readonly _ndcVec = new THREE.Vector2();
  private readonly _hitVec = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private clothPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor(container: HTMLElement, geometry: TableGeometry, initialTheme: ClothTheme = 'tournament_blue') {
    this.container = container;
    this.geometry = geometry;
    this.isMobile =
      (typeof window !== 'undefined' &&
        (window.matchMedia?.('(pointer: coarse)').matches ||
          /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))) ||
      false;

    // Shared sphere & contact shadow geometries across all 16 balls
    this.sharedBallGeo = new THREE.SphereGeometry(
      BALL.RADIUS,
      this.isMobile ? 22 : 30,
      this.isMobile ? 16 : 22
    );
    this.sharedShadowGeo = new THREE.PlaneGeometry(BALL.DIAMETER * 1.48, BALL.DIAMETER * 1.48);
    this.sharedShadowGeo.rotateX(-Math.PI / 2);
    this.sharedShadowTex = createContactShadowTexture();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c1017');
    this.scene.fog = new THREE.FogExp2('#0c1017', 0.082);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const aspect = w / h;
    this.camera = new THREE.PerspectiveCamera(this.computeFov(aspect), aspect, 0.04, 24);
    this.camera.position.copy(this.currentCamPos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobile || (window.devicePixelRatio || 1) < 2,
      powerPreference: 'high-performance',
    });
    // Cap pixel ratio smartly (1.5x max on mobile = up to 4x fewer fragment pixels!)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;

    container.appendChild(this.renderer.domElement);

    this.setupLighting();
    this.buildRoomAndTable(initialTheme);
    this.buildCueStick();
    this.buildAimGuides();
    this.buildPlacementOverlay();
  }

  private computeFov(aspect: number): number {
    // Widen vertical FOV automatically on portrait phones so the full table width stays comfortable
    if (aspect < 0.72) return 58;
    if (aspect < 1.0) return 50;
    return 42;
  }

  private setupLighting(): void {
    // Soft lounge ambient fill
    const hemi = new THREE.HemisphereLight('#d6e6ff', '#1b1714', 0.65);
    this.scene.add(hemi);

    // Overhead tournament table pool lights along the long axis (warm studio white)
    // Mobile uses 1 central shadow spot + 1 point fill for much faster fragment shaders
    const lightXs = this.isMobile ? [0] : [-0.78, 0, 0.78];
    const shadowSize = this.isMobile ? 512 : 1024;
    for (let i = 0; i < lightXs.length; i++) {
      const isCenter = lightXs[i] === 0;
      const intensity = this.isMobile ? 5.6 : isCenter ? 3.8 : 3.0;
      const spot = new THREE.SpotLight('#fff6e8', intensity, 9.5, Math.PI * 0.48, 0.58, 1.3);
      spot.position.set(lightXs[i], 1.72, 0);
      spot.target.position.set(lightXs[i] * 0.75, 0, 0);
      if (isCenter) {
        spot.castShadow = true;
        spot.shadow.mapSize.width = shadowSize;
        spot.shadow.mapSize.height = shadowSize;
        spot.shadow.camera.near = 0.5;
        spot.shadow.camera.far = 4.2;
        spot.shadow.bias = -0.0006;
      }
      this.scene.add(spot);
      this.scene.add(spot.target);
    }

    // Subtle cool rim point light so glossy pool balls get crisp double highlights
    const rimLight = new THREE.PointLight('#9ec7ff', 1.2, 8);
    rimLight.position.set(0, 1.45, -1.6);
    this.scene.add(rimLight);

    // Visual suspended linear overhead billiard lamp fixture (hidden automatically on high/overhead cameras)
    this.lampGroup = new THREE.Group();
    const lampMat = new THREE.MeshStandardMaterial({ color: '#1b1e24', metalness: 0.75, roughness: 0.35 });
    const glowMat = new THREE.MeshBasicMaterial({ color: '#fff8eb' });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.055, 0.24), lampMat);
    bar.position.set(0, 1.85, 0);
    this.lampGroup.add(bar);
    const diffuser = new THREE.Mesh(new THREE.PlaneGeometry(1.82, 0.18), glowMat);
    diffuser.rotation.x = Math.PI / 2;
    diffuser.position.set(0, 1.82, 0);
    this.lampGroup.add(diffuser);
    this.scene.add(this.lampGroup);
  }

  private buildRoomAndTable(theme: ClothTheme): void {
    const HL = TABLE.HALF_LENGTH;
    const HW = TABLE.HALF_WIDTH;
    const RW = TABLE.RAIL_WIDTH;
    const woodTex = createWoodTexture();
    const { map: feltMap, bumpMap: feltBump } = createFeltTextures(theme);

    const woodMat = new THREE.MeshStandardMaterial({
      map: woodTex,
      roughness: 0.38,
      metalness: 0.08,
    });

    const brassMat = new THREE.MeshStandardMaterial({
      color: '#c9a659',
      metalness: 0.85,
      roughness: 0.25,
    });

    const leatherMat = new THREE.MeshStandardMaterial({
      color: '#171412',
      roughness: 0.88,
      metalness: 0.05,
    });

    // 1) Dark billiard lounge floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshStandardMaterial({ color: '#11151d', roughness: 0.88, metalness: 0.05 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -TABLE.CLOTH_Y_WORLD;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // 2) Under-slate dark pocket void sub-bed
    const subBed = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE.LENGTH + RW * 1.9, 0.12, TABLE.WIDTH + RW * 1.9),
      new THREE.MeshStandardMaterial({ color: '#090a0d', roughness: 0.95 })
    );
    subBed.position.y = -0.068;
    this.scene.add(subBed);

    // 3) Main playing felt surface (exact playing area + slight margin under cushions)
    const feltMat = new THREE.MeshStandardMaterial({
      map: feltMap,
      bumpMap: feltBump,
      bumpScale: 0.0018,
      roughness: 0.84,
      metalness: 0.02,
    });
    const feltGeo = new THREE.PlaneGeometry(TABLE.LENGTH + 0.09, TABLE.WIDTH + 0.09);
    this.feltMesh = new THREE.Mesh(feltGeo, feltMat);
    this.feltMesh.rotation.x = -Math.PI / 2;
    this.feltMesh.position.y = 0;
    this.feltMesh.receiveShadow = true;
    this.scene.add(this.feltMesh);

    // 4) Extruded cushion rubber rails (built directly from exact physics polygons!)
    const cushionMat = new THREE.MeshStandardMaterial({
      color: CLOTH_THEMES[theme].cushionHex,
      bumpMap: feltBump,
      bumpScale: 0.0015,
      roughness: 0.80,
      metalness: 0.02,
    });

    const extrudeSettings: THREE.ExtrudeGeometryOptions = {
      depth: TABLE.CUSHION_HEIGHT,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.003,
      bevelSegments: 2,
    };

    for (const poly of this.geometry.cushionPolygons) {
      const shape = new THREE.Shape();
      // Shape is in XY; after rotating X by +PI/2, shape (x, y) maps to world (x, z)
      shape.moveTo(poly[0].x, poly[0].z);
      for (let i = 1; i < poly.length; i++) {
        shape.lineTo(poly[i].x, poly[i].z);
      }
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
      geo.rotateX(Math.PI / 2);
      const mesh = new THREE.Mesh(geo, cushionMat);
      mesh.position.y = TABLE.CUSHION_HEIGHT + 0.002;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.cushionMeshes.push(mesh);
      this.scene.add(mesh);
    }

    // 5) Hardwood outer rail frame (4 wooden rail caps sitting just outside cushion backing)
    const railH = 0.056;
    const railY = 0.024;
    const outerOffsetX = HL + 0.072;
    const outerOffsetZ = HW + 0.072;
    const railThickness = 0.095;

    const addWoodRail = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, railH, d), woodMat);
      m.position.set(x, railY, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    };

    // Long rails (left & right halves split around side pockets)
    const halfRailSpan = HL - 0.145;
    const longRailCenterX = HL * 0.5 + 0.015;
    addWoodRail(halfRailSpan, railThickness, -longRailCenterX, -outerOffsetZ - railThickness * 0.42);
    addWoodRail(halfRailSpan, railThickness, longRailCenterX, -outerOffsetZ - railThickness * 0.42);
    addWoodRail(halfRailSpan, railThickness, -longRailCenterX, outerOffsetZ + railThickness * 0.42);
    addWoodRail(halfRailSpan, railThickness, longRailCenterX, outerOffsetZ + railThickness * 0.42);

    // Short head & foot rails
    const shortRailSpan = TABLE.WIDTH - 0.15;
    addWoodRail(railThickness, shortRailSpan, -outerOffsetX - railThickness * 0.42, 0);
    addWoodRail(railThickness, shortRailSpan, outerOffsetX + railThickness * 0.42, 0);

    // 6) Inlaid Pearl / Brass Aiming Diamonds (18 standard WPA rail sights)
    const diamondGeo = new THREE.OctahedronGeometry(0.007, 0);
    diamondGeo.scale(1.0, 0.25, 1.0);
    const diamondMat = new THREE.MeshStandardMaterial({
      color: '#efe7d2',
      metalness: 0.35,
      roughness: 0.22,
    });
    const addDiamond = (x: number, z: number) => {
      const d = new THREE.Mesh(diamondGeo, diamondMat);
      d.position.set(x, railY + railH * 0.5 + 0.001, z);
      this.scene.add(d);
    };
    const longDiamondZ = outerOffsetZ + railThickness * 0.42;
    for (const frac of [-0.75, -0.5, -0.25, 0.25, 0.5, 0.75]) {
      addDiamond(frac * HL, -longDiamondZ);
      addDiamond(frac * HL, longDiamondZ);
    }
    const shortDiamondX = outerOffsetX + railThickness * 0.42;
    for (const frac of [-0.5, 0, 0.5]) {
      addDiamond(-shortDiamondX, frac * HW);
      addDiamond(shortDiamondX, frac * HW);
    }

    // 7) Pockets: Dark circular holes + leather drop liners + brushed brass corner/side castings
    for (const p of this.geometry.pockets) {
      // Pitch-black hole disc right at cloth surface so pocket opening looks deeply cut
      const hole = new THREE.Mesh(
        new THREE.CircleGeometry(p.linerRadius * 1.04, 28),
        new THREE.MeshBasicMaterial({ color: '#050608' })
      );
      hole.rotation.x = -Math.PI / 2;
      hole.position.set(p.x, 0.0012, p.z);
      this.scene.add(hole);

      // Deep leather pocket sleeve below slate
      const liner = new THREE.Mesh(
        new THREE.CylinderGeometry(p.linerRadius * 1.04, p.linerRadius * 0.86, 0.16, 24, 1, true),
        leatherMat
      );
      liner.position.set(p.x, -0.075, p.z);
      this.scene.add(liner);

      // Brushed brass outer pocket casting ring (hugs outer rail side cleanly, never intrudes into playfield)
      const arc = p.isCorner ? Math.PI * 1.18 : Math.PI * 0.96;
      const castRadius = p.isCorner ? p.linerRadius * 1.28 : p.linerRadius * 1.18;
      const castGeo = new THREE.TorusGeometry(castRadius, 0.022, 14, 32, arc);
      castGeo.rotateX(Math.PI / 2); // now lies flat in XZ plane, sweeping from +X toward +Z
      const casting = new THREE.Mesh(castGeo, brassMat);

      // Outward angle pointing away from the playing surface
      let outAngle: number;
      if (p.isCorner) {
        outAngle = Math.atan2(Math.sign(p.z), Math.sign(p.x));
      } else {
        outAngle = p.z < 0 ? -Math.PI / 2 : Math.PI / 2;
      }
      // Rotating around +Y by yaw maps XZ angle theta -> theta - yaw, so center (arc/2) lands on outAngle
      casting.rotation.y = arc * 0.5 - outAngle;
      casting.position.set(
        p.x + Math.cos(outAngle) * 0.012,
        railY + 0.014,
        p.z + Math.sin(outAngle) * 0.012
      );
      casting.castShadow = true;
      this.scene.add(casting);
    }

    // 8) Wooden Table Apron & Tapered Legs (no need to cast shadows below table)
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(TABLE.LENGTH + RW * 2.5, 0.18, TABLE.WIDTH + RW * 2.5),
      woodMat
    );
    apron.position.y = -0.11;
    apron.receiveShadow = true;
    this.scene.add(apron);

    const legH = TABLE.CLOTH_Y_WORLD - 0.18;
    const legGeo = new THREE.CylinderGeometry(0.068, 0.048, legH, 12);
    const legPositions = [
      [-HL + 0.12, -HW + 0.05],
      [HL - 0.12, -HW + 0.05],
      [-HL + 0.12, HW - 0.05],
      [HL - 0.12, HW - 0.05],
    ];
    for (const [lx, lz] of legPositions) {
      const leg = new THREE.Mesh(legGeo, woodMat);
      leg.position.set(lx, -0.18 - legH * 0.5, lz);
      this.scene.add(leg);

      // Brass foot cap
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.054, 0.05, 12), brassMat);
      foot.position.set(lx, -TABLE.CLOTH_Y_WORLD + 0.025, lz);
      this.scene.add(foot);
    }
  }

  private buildCueStick(): void {
    this.cueGroup = new THREE.Group();

    // Cue extends along -X in local space (tip at x = 0, butt at x = -1.47 m)
    const tipMat = new THREE.MeshStandardMaterial({ color: '#3b6ea5', roughness: 0.9 }); // blue chalked leather tip
    const ferruleMat = new THREE.MeshStandardMaterial({ color: '#f3efe2', roughness: 0.25 });
    const shaftMat = new THREE.MeshStandardMaterial({ color: '#dfb882', roughness: 0.32 });
    const wrapMat = new THREE.MeshStandardMaterial({ color: '#1b1817', roughness: 0.78 });
    const buttMat = new THREE.MeshStandardMaterial({ color: '#4c1e14', roughness: 0.28, metalness: 0.12 });
    const ringMat = new THREE.MeshStandardMaterial({ color: '#d4af58', metalness: 0.85, roughness: 0.22 });

    const addSegment = (rFront: number, rBack: number, len: number, xCenter: number, mat: THREE.Material) => {
      const geo = new THREE.CylinderGeometry(rFront, rBack, len, 18);
      geo.rotateZ(-Math.PI / 2); // +Y becomes +X (front = rFront, back = rBack)
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.x = xCenter;
      mesh.castShadow = true;
      this.cueGroup.add(mesh);
    };

    // Leather tip (0 to -0.008)
    addSegment(0.0058, 0.0062, 0.008, -0.004, tipMat);
    // White ferrule (-0.008 to -0.032)
    addSegment(0.0062, 0.0066, 0.024, -0.020, ferruleMat);
    // Tapered maple shaft (-0.032 to -0.78)
    addSegment(0.0066, 0.0112, 0.748, -0.406, shaftMat);
    // Brass joint collar (-0.78 to -0.805)
    addSegment(0.0112, 0.0115, 0.025, -0.7925, ringMat);
    // Hardwood forearm (-0.805 to -1.03)
    addSegment(0.0115, 0.0132, 0.225, -0.9175, buttMat);
    // Irish linen wrap (-1.03 to -1.32)
    addSegment(0.0132, 0.0152, 0.29, -1.175, wrapMat);
    // Butt sleeve & cap (-1.32 to -1.48)
    addSegment(0.0152, 0.0165, 0.16, -1.40, buttMat);

    this.scene.add(this.cueGroup);
  }

  private buildAimGuides(): void {
    this.aimGroup = new THREE.Group();

    const makeLine = (color: string, opacity: number, dashed = false): THREE.Line => {
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(6);
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = dashed
        ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 0.03, gapSize: 0.02 })
        : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      this.aimGroup.add(line);
      return line;
    };

    this.cueLine = makeLine('#ffffff', 0.85, false);
    this.targetLine = makeLine('#4dff9d', 0.9, false);
    this.deflectLine = makeLine('#99d6ff', 0.65, true);

    // Ghost ball impact ring on cloth
    const ringGeo = new THREE.RingGeometry(BALL.RADIUS * 0.88, BALL.RADIUS * 1.04, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    });
    this.ghostRing = new THREE.Mesh(ringGeo, ringMat);
    this.ghostRing.position.y = 0.0025;
    this.aimGroup.add(this.ghostRing);

    this.scene.add(this.aimGroup);
  }

  private setLineSegment(
    line: THREE.Line,
    x1: number,
    y: number,
    z1: number,
    x2: number,
    z2: number
  ): void {
    const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    arr[0] = x1;
    arr[1] = y;
    arr[2] = z1;
    arr[3] = x2;
    arr[4] = y;
    arr[5] = z2;
    attr.needsUpdate = true;
  }

  private buildPlacementOverlay(): void {
    this.placementGroup = new THREE.Group();
    this.placementGroup.visible = false;

    const ringGeo = new THREE.RingGeometry(BALL.RADIUS * 1.05, BALL.RADIUS * 1.38, 36);
    ringGeo.rotateX(-Math.PI / 2);
    this.placementRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: '#3df59e', transparent: true, opacity: 0.85 })
    );
    this.placementRing.position.y = 0.003;
    this.placementGroup.add(this.placementRing);

    // Subtle shaded zone highlighting behind head string when required
    const kitchenWidth = TABLE.HEAD_STRING_X - -TABLE.HALF_LENGTH;
    const kitchenGeo = new THREE.PlaneGeometry(kitchenWidth, TABLE.WIDTH);
    kitchenGeo.rotateX(-Math.PI / 2);
    this.kitchenOverlay = new THREE.Mesh(
      kitchenGeo,
      new THREE.MeshBasicMaterial({
        color: '#4de3ff',
        transparent: true,
        opacity: 0.11,
        depthWrite: false,
      })
    );
    this.kitchenOverlay.position.set(-TABLE.HALF_LENGTH + kitchenWidth * 0.5, 0.0018, 0);
    this.kitchenOverlay.visible = false;
    this.placementGroup.add(this.kitchenOverlay);

    this.scene.add(this.placementGroup);
  }

  public setClothTheme(theme: ClothTheme): void {
    const { map, bumpMap } = createFeltTextures(theme);
    const feltMat = this.feltMesh.material as THREE.MeshStandardMaterial;
    feltMat.map = map;
    feltMat.bumpMap = bumpMap;
    feltMat.needsUpdate = true;

    const cushionColor = new THREE.Color(CLOTH_THEMES[theme].cushionHex);
    for (const cm of this.cushionMeshes) {
      const m = cm.material as THREE.MeshStandardMaterial;
      m.color.copy(cushionColor);
      m.bumpMap = bumpMap;
      m.needsUpdate = true;
    }
  }

  /**
   * Synchronizes all 3D ball meshes and grounded contact shadows with physics BallState[].
   */
  public syncBalls(balls: BallState[]): void {
    const activeIds = new Set(balls.map((b) => b.id));

    // Hide/remove meshes for balls not in current mode (e.g. switching 8-ball -> 9-ball)
    for (const [id, mesh] of this.ballMeshes.entries()) {
      if (!activeIds.has(id)) {
        mesh.visible = false;
        const shadow = this.shadowMeshes.get(id);
        if (shadow) shadow.visible = false;
      }
    }

    for (const b of balls) {
      let mesh = this.ballMeshes.get(b.id);
      let shadow = this.shadowMeshes.get(b.id);

      if (!mesh) {
        const tex = createBallTexture(b.id);
        const mat = this.isMobile
          ? new THREE.MeshStandardMaterial({
              map: tex,
              roughness: 0.12,
              metalness: 0.06,
            })
          : new THREE.MeshPhysicalMaterial({
              map: tex,
              roughness: 0.13,
              metalness: 0.02,
              clearcoat: 1.0,
              clearcoatRoughness: 0.05,
            });
        mesh = new THREE.Mesh(this.sharedBallGeo, mat);
        mesh.castShadow = !this.isMobile;
        mesh.receiveShadow = !this.isMobile;
        this.scene.add(mesh);
        this.ballMeshes.set(b.id, mesh);

        const sMat = new THREE.MeshBasicMaterial({
          map: this.sharedShadowTex,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        });
        shadow = new THREE.Mesh(this.sharedShadowGeo, sMat);
        shadow.position.y = 0.0009;
        this.scene.add(shadow);
        this.shadowMeshes.set(b.id, shadow);
      }

      const visible = b.state !== 'pocketed';
      mesh.visible = visible;
      if (visible) {
        mesh.position.set(b.pos.x, b.pos.y, b.pos.z);
        mesh.quaternion.set(b.quat.x, b.quat.y, b.quat.z, b.quat.w);
      }

      if (shadow) {
        const showShadow = visible && b.pos.y > -BALL.RADIUS * 0.6;
        shadow.visible = showShadow;
        if (showShadow) {
          shadow.position.set(b.pos.x, 0.0009, b.pos.z);
          const heightFade = Math.max(0, Math.min(1, (b.pos.y + BALL.RADIUS * 0.6) / (BALL.RADIUS * 1.6)));
          (shadow.material as THREE.MeshBasicMaterial).opacity = 0.72 * heightFade;
        }
      }
    }
  }

  public updateCueStick(cue: CueVisualState): void {
    this.cueGroup.visible = cue.visible;
    if (!cue.visible) return;

    const elevRad = (cue.elevationDeg * Math.PI) / 180;
    const clearance = BALL.RADIUS + 0.012 + cue.pullback;

    // Tip offset perpendicular to shot direction
    const ux = Math.cos(cue.aimAngle);
    const uz = Math.sin(cue.aimAngle);
    const rx = -uz;
    const rz = ux;
    const offSide = cue.tipX * BALL.RADIUS * 0.68;
    const offUp = cue.tipY * BALL.RADIUS * 0.68;

    const tipWorldX = cue.cueX - ux * Math.cos(elevRad) * clearance + rx * offSide;
    const tipWorldY = BALL.RADIUS + Math.sin(elevRad) * clearance + offUp * Math.cos(elevRad);
    const tipWorldZ = cue.cueZ - uz * Math.cos(elevRad) * clearance + rz * offSide;

    this.cueGroup.position.set(tipWorldX, tipWorldY, tipWorldZ);
    // Rotate around Y to face aimAngle (+X local -> aimAngle), then pitch tail UP around local Z
    this.cueGroup.rotation.order = 'YXZ';
    this.cueGroup.rotation.y = -cue.aimAngle;
    this.cueGroup.rotation.z = -elevRad;
    this.cueGroup.rotation.x = 0;
  }

  public updateAimGuides(
    preview: AimPreviewResult | null,
    assistLevel: AimAssistLevel,
    isTargetLegal: boolean
  ): void {
    if (!preview || assistLevel === 'off') {
      this.aimGroup.visible = false;
      return;
    }

    this.aimGroup.visible = true;
    const y = 0.003;

    // Main cue line from cue ball to ghost ball (zero allocations)
    this.setLineSegment(this.cueLine, preview.cueStartX, y, preview.cueStartZ, preview.ghostX, preview.ghostZ);

    this.ghostRing.position.set(preview.ghostX, y, preview.ghostZ);
    const ringMat = this.ghostRing.material as THREE.MeshBasicMaterial;
    ringMat.color.set(preview.hitType === 'ball' && !isTargetLegal ? '#ff4d5a' : '#ffffff');

    const guideLength = assistLevel === 'full' ? 0.56 : 0.20;
    const deflectLength = assistLevel === 'full' ? 0.34 : 0.14;

    if (preview.hitType === 'ball') {
      this.targetLine.visible = true;
      (this.targetLine.material as THREE.LineBasicMaterial).color.set(
        isTargetLegal ? '#42f59b' : '#ff4d5a'
      );
      this.setLineSegment(
        this.targetLine,
        preview.ghostX + preview.targetDirX * BALL.DIAMETER,
        y,
        preview.ghostZ + preview.targetDirZ * BALL.DIAMETER,
        preview.ghostX + preview.targetDirX * (BALL.DIAMETER + guideLength),
        preview.ghostZ + preview.targetDirZ * (BALL.DIAMETER + guideLength)
      );

      if (Math.hypot(preview.cueDeflectDirX, preview.cueDeflectDirZ) > 0.1) {
        this.deflectLine.visible = true;
        this.setLineSegment(
          this.deflectLine,
          preview.ghostX,
          y,
          preview.ghostZ,
          preview.ghostX + preview.cueDeflectDirX * deflectLength,
          preview.ghostZ + preview.cueDeflectDirZ * deflectLength
        );
        this.deflectLine.computeLineDistances();
      } else {
        this.deflectLine.visible = false;
      }
    } else if (preview.hitType === 'cushion') {
      this.targetLine.visible = assistLevel === 'full';
      (this.targetLine.material as THREE.LineBasicMaterial).color.set('#74c7ff');
      this.setLineSegment(
        this.targetLine,
        preview.ghostX,
        y,
        preview.ghostZ,
        preview.ghostX + preview.reboundDirX * 0.42,
        preview.ghostZ + preview.reboundDirZ * 0.42
      );
      this.deflectLine.visible = false;
    } else {
      this.targetLine.visible = false;
      this.deflectLine.visible = false;
    }
  }

  public updatePlacementOverlay(
    visible: boolean,
    x: number,
    z: number,
    isValid: boolean,
    behindHeadString: boolean
  ): void {
    this.placementGroup.visible = visible;
    if (!visible) return;
    this.placementRing.position.set(x, 0.003, z);
    (this.placementRing.material as THREE.MeshBasicMaterial).color.set(
      isValid ? '#3df59e' : '#ff4d5a'
    );
    this.kitchenOverlay.visible = behindHeadString;
  }

  /**
   * Updates camera smoothly toward the desired mode and framing.
   */
  public updateCamera(
    dt: number,
    cuePos: { x: number; z: number } | null,
    aimAngle: number,
    ballsMoving: boolean,
    ballInHand: boolean
  ): void {
    const desiredPos = this._desiredPos;
    const desiredTarget = this._desiredTarget;

    if (this.cameraMode === 'top' || (ballInHand && this.cameraMode === 'shooter')) {
      // Crisp overhead tactical view (pulls back slightly on portrait phones so full table fits!)
      const isPortrait = this.camera.aspect < 0.9;
      desiredPos.set(0, isPortrait ? 3.25 : 2.55, 0.08);
      desiredTarget.set(0, 0, 0);
    } else if (this.cameraMode === 'free') {
      const r = this.freeDistance;
      const cosP = Math.cos(this.freePitch);
      desiredPos.set(
        Math.cos(this.freeYaw) * cosP * r,
        Math.sin(this.freePitch) * r,
        Math.sin(this.freeYaw) * cosP * r
      );
      desiredTarget.set(0, 0.02, 0);
    } else {
      // Shooter camera
      if (ballsMoving || !cuePos) {
        const ux = Math.cos(aimAngle);
        const uz = Math.sin(aimAngle);
        const cx = cuePos ? cuePos.x * 0.25 : 0;
        const cz = cuePos ? cuePos.z * 0.25 : 0;
        desiredPos.set(cx - ux * 1.85, 1.55, cz - uz * 1.85);
        desiredTarget.set(0, 0, 0);
      } else {
        const ux = Math.cos(aimAngle);
        const uz = Math.sin(aimAngle);
        const horizDist = Math.cos(this.shooterPitch) * this.shooterDistance;
        const vertDist = Math.sin(this.shooterPitch) * this.shooterDistance + 0.14;
        desiredPos.set(cuePos.x - ux * horizDist, vertDist, cuePos.z - uz * horizDist);
        desiredTarget.set(cuePos.x + ux * 0.65, BALL.RADIUS, cuePos.z + uz * 0.65);
      }
    }

    const alpha = 1 - Math.exp(-Math.min(dt, 0.05) * 7.5);
    this.currentCamPos.lerp(desiredPos, alpha);
    this.currentCamTarget.lerp(desiredTarget, alpha);

    // Hide the overhead lamp fixture whenever the camera is high or in overhead/ball-in-hand view
    // so the fixture never sits between the camera and the playing surface.
    this.lampGroup.visible = !shouldHideOverheadLamp(
      this.cameraMode,
      ballInHand,
      this.currentCamPos.y,
      desiredPos.y
    );

    this.camera.position.copy(this.currentCamPos);
    this.camera.lookAt(this.currentCamTarget);
  }

  /**
   * Projects screen client coordinates onto the y = 0 table cloth plane (zero allocations).
   */
  public screenToTableXZ(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this._ndcVec.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );

    this.raycaster.setFromCamera(this._ndcVec, this.camera);
    if (this.raycaster.ray.intersectPlane(this.clothPlane, this._hitVec)) {
      return { x: this._hitVec.x, z: this._hitVec.z };
    }
    return null;
  }

  public resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    this.camera.aspect = aspect;
    this.camera.fov = this.computeFov(aspect);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
