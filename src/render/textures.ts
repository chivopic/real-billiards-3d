import * as THREE from 'three';
import { BALL_INFO, TABLE } from '../physics/constants';

export type ClothTheme = 'tournament_blue' | 'classic_green' | 'burgundy';

export const CLOTH_THEMES: Record<
  ClothTheme,
  { name: string; zhName: string; baseHex: string; darkHex: string; cushionHex: string }
> = {
  tournament_blue: {
    name: 'Tournament Blue',
    zhName: '赛用蓝尼',
    baseHex: '#15629c',
    darkHex: '#0d4470',
    cushionHex: '#125387',
  },
  classic_green: {
    name: 'Classic Emerald',
    zhName: '经典翠绿',
    baseHex: '#146b3e',
    darkHex: '#0d4a2a',
    cushionHex: '#105933',
  },
  burgundy: {
    name: 'Royal Burgundy',
    zhName: '酒红典雅',
    baseHex: '#731d2c',
    darkHex: '#4d111c',
    cushionHex: '#5e1623',
  },
};

const ballTextureCache = new Map<number, THREE.CanvasTexture>();
const feltTextureCache = new Map<ClothTheme, { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }>();
let sharedBumpTexture: THREE.CanvasTexture | null = null;
let sharedBumpCanvas: HTMLCanvasElement | null = null;
let sharedContactShadowTex: THREE.CanvasTexture | null = null;
let sharedWoodTex: THREE.CanvasTexture | null = null;

/**
 * Generates (and caches) an equirectangular procedural texture for pool ball 0..15.
 * - Ball 0 (Cue Ball): Warm ivory with 6 authentic Aramith Pro-Cup red "measles" dots
 *   so 3D topspin/backspin/sidespin rotation is vividly visible!
 * - Balls 1..8: Rich solid tournament colors with dual opposite numbered medallions.
 * - Balls 9..15: Warm ivory poles with crisp central color stripe & numbered medallions.
 */
export function createBallTexture(id: number): THREE.CanvasTexture {
  const cached = ballTextureCache.get(id);
  if (cached) return cached;

  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const info = BALL_INFO[id];
  const ivory = '#f7f2e4';

  if (id === 0) {
    // Cue ball with subtle ivory gradient & 6 red Pro-Cup measles dots (4 on equator, 2 on poles)
    ctx.fillStyle = ivory;
    ctx.fillRect(0, 0, width, height);

    // Subtle specular pearl grain
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#efe7d4');
    grad.addColorStop(0.5, '#faf6ec');
    grad.addColorStop(1, '#efe7d4');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#c92323';
    // 4 equatorial dots at 0, 90, 180, 270 degrees
    const dotR = 13;
    for (const frac of [0.125, 0.375, 0.625, 0.875]) {
      ctx.beginPath();
      ctx.arc(width * frac, height * 0.5, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
    // North & South pole dots (stretched horizontally in equirectangular projection)
    ctx.fillRect(0, 0, width, 16);
    ctx.fillRect(0, height - 16, width, 16);
  } else {
    if (info.isStripe) {
      // Ivory base + central color stripe
      ctx.fillStyle = ivory;
      ctx.fillRect(0, 0, width, height);

      const stripeTop = height * 0.22;
      const stripeH = height * 0.56;
      ctx.fillStyle = info.color;
      ctx.fillRect(0, stripeTop, width, stripeH);

      // Subtle dark crisp border along stripe edge
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(0, stripeTop, width, 2);
      ctx.fillRect(0, stripeTop + stripeH - 2, width, 2);
    } else {
      ctx.fillStyle = info.color;
      ctx.fillRect(0, 0, width, height);
    }

    // Two opposite white number circles on the equator
    const centers = [width * 0.25, width * 0.75];
    for (const cx of centers) {
      const cy = height * 0.5;
      const circleR = 40;

      // Subtle shadow rim
      ctx.beginPath();
      ctx.arc(cx, cy, circleR + 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fill();

      // Ivory circle
      ctx.beginPath();
      ctx.arc(cx, cy, circleR, 0, Math.PI * 2);
      ctx.fillStyle = ivory;
      ctx.fill();

      // Thin inner ring for 8-ball & tournament polish
      ctx.beginPath();
      ctx.arc(cx, cy, circleR - 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(20, 20, 20, 0.18)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Crisp bold number
      ctx.fillStyle = '#141518';
      ctx.font = `900 ${id >= 10 ? 44 : 50}px "Segoe UI", system-ui, Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(id), cx, cy + 2);

      // Underline on 6 and 9
      if (id === 6 || id === 9) {
        ctx.fillRect(cx - 14, cy + 23, 28, 3.5);
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  ballTextureCache.set(id, texture);
  return texture;
}

function getSharedBump(): { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture } {
  if (sharedBumpCanvas && sharedBumpTexture) {
    return { canvas: sharedBumpCanvas, texture: sharedBumpTexture };
  }
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 128;
  const bCtx = bumpCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(256, 128);
  const data = bImg.data;
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 256; x++) {
      const idx = (y * 256 + x) * 4;
      const weave = ((x + y) % 2 === 0 ? 8 : -8) + (Math.sin(x * 0.9) * 4 + Math.cos(y * 1.1) * 4);
      const grain = (Math.random() - 0.5) * 26;
      const val = Math.max(0, Math.min(255, Math.round(128 + weave + grain)));
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(8, 4);

  sharedBumpCanvas = bumpCanvas;
  sharedBumpTexture = bumpMap;
  return { canvas: bumpCanvas, texture: bumpMap };
}

/**
 * Generates (and caches) procedural Simonis worsted felt diffuse + bump textures with subtle
 * cloth grain, studio overhead pool-light falloff, head-string baulk line, and spots.
 */
export function createFeltTextures(theme: ClothTheme): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const cached = feltTextureCache.get(theme);
  if (cached) return cached;

  const width = 1024;
  const height = 512;
  const spec = CLOTH_THEMES[theme];

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Base overhead illumination gradient (brighter in table center, subtly darker near rails)
  const radGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    height * 0.1,
    width * 0.5,
    height * 0.5,
    width * 0.62
  );
  radGrad.addColorStop(0, spec.baseHex);
  radGrad.addColorStop(1, spec.darkHex);
  ctx.fillStyle = radGrad;
  ctx.fillRect(0, 0, width, height);

  const { canvas: bumpCanvas, texture: bumpMap } = getSharedBump();

  // Overlay subtle weave onto diffuse cloth
  ctx.save();
  ctx.globalAlpha = 0.065;
  ctx.drawImage(bumpCanvas, 0, 0, width, height);
  ctx.restore();

  // Subtle baulk / head-string line at x = -HEAD_STRING_X (25% from left)
  const headLineU = (TABLE.HEAD_STRING_X + TABLE.HALF_LENGTH) / TABLE.LENGTH;
  const footSpotU = (TABLE.FOOT_SPOT_X + TABLE.HALF_LENGTH) / TABLE.LENGTH;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width * headLineU, 0);
  ctx.lineTo(width * headLineU, height);
  ctx.stroke();

  // Head spot & Foot spot markers
  const drawSpot = (u: number, isFoot: boolean) => {
    const sx = width * u;
    const sy = height * 0.5;
    ctx.beginPath();
    ctx.arc(sx, sy, isFoot ? 5.5 : 4.2, 0, Math.PI * 2);
    ctx.fillStyle = isFoot ? 'rgba(16, 18, 22, 0.72)' : 'rgba(255, 255, 255, 0.35)';
    ctx.fill();
    if (isFoot) {
      ctx.beginPath();
      ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.fill();
    }
  };
  drawSpot(headLineU, false);
  drawSpot(footSpotU, true);

  // Subtle center spot
  ctx.beginPath();
  ctx.arc(width * 0.5, height * 0.5, 2.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fill();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const result = { map, bumpMap };
  feltTextureCache.set(theme, result);
  return result;
}

/**
 * Generates (and caches) rich dark walnut / mahogany wood grain texture for rails & apron.
 */
export function createWoodTexture(): THREE.CanvasTexture {
  if (sharedWoodTex) return sharedWoodTex;
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3b1e12';
  ctx.fillRect(0, 0, width, height);

  for (let y = 0; y < height; y++) {
    const wave = Math.sin(y * 0.14) * 0.5 + Math.sin(y * 0.043) * 0.5;
    const r = Math.round(62 + wave * 18 + (Math.random() - 0.5) * 6);
    const g = Math.round(31 + wave * 10 + (Math.random() - 0.5) * 4);
    const b = Math.round(18 + wave * 6 + (Math.random() - 0.5) * 3);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, width, 1);
  }

  // Fine dark grain streaks
  ctx.fillStyle = 'rgba(18, 8, 4, 0.22)';
  for (let i = 0; i < 42; i++) {
    const y = Math.random() * height;
    const h = 1 + Math.random() * 2.5;
    ctx.fillRect(0, y, width, h);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  sharedWoodTex = texture;
  return texture;
}

/**
 * Soft radial contact shadow decal placed directly beneath each ball on the cloth (cached singleton).
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  if (sharedContactShadowTex) return sharedContactShadowTex;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 3, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  grad.addColorStop(0.48, 'rgba(0, 0, 0, 0.26)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  sharedContactShadowTex = tex;
  return tex;
}
