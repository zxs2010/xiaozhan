// A sheet is drawn as horizontal strips, each mapped with its own affine
// transform, so bend / twist / pitch read as a curved sheet in perspective.

const STRIPS = 16;
const FOCAL = 720;

export const BURN_W = 110;
export const BURN_H = 141;

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function projectPaper(pose, u, v) {
  const { w, h } = pose;
  let x = u * w;
  let y = v * h;
  let z = pose.bend * (v * v - 1 / 12) * h;
  if (pose.curl > 0) {
    const top = Math.max(0, -v / 0.5);
    const a = pose.curl * top * top;
    y += a * h * 0.2;
    z -= a * h * 0.34;
    const side = Math.abs(u) / 0.5;
    x *= 1 - 0.16 * pose.curl * side * side * (0.4 + top);
  }
  const yaw = pose.yaw + pose.twist * v;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const cp = Math.cos(pose.pitch);
  const sp = Math.sin(pose.pitch);
  const y2 = y * cp + z1 * sp;
  const z2 = z1 * cp - y * sp;
  const cr = Math.cos(pose.roll);
  const sr = Math.sin(pose.roll);
  const x3 = x1 * cr - y2 * sr;
  const y3 = x1 * sr + y2 * cr;
  const s = pose.scale * (FOCAL / (FOCAL + z2 * pose.scale));
  return { x: pose.cx + x3 * s, y: pose.cy + y3 * s, z: z2 };
}

export function drawPaperMesh(ctx, dpr, src, pose) {
  const SW = src.width;
  const SH = src.height;
  const slice = SH / STRIPS;
  const over = slice * 0.35;
  ctx.save();
  ctx.globalAlpha = pose.alpha ?? 1;
  let prevL = projectPaper(pose, -0.5, -0.5);
  let prevR = projectPaper(pose, 0.5, -0.5);
  for (let i = 0; i < STRIPS; i++) {
    const v1 = -0.5 + (i + 1) / STRIPS;
    const bl = projectPaper(pose, -0.5, v1);
    const br = projectPaper(pose, 0.5, v1);
    const tl = prevL;
    const tr = prevR;
    const a = (tr.x - tl.x) / SW;
    const b = (tr.y - tl.y) / SW;
    const c = (bl.x - tl.x) / slice;
    const d = (bl.y - tl.y) / slice;
    ctx.setTransform(dpr * a, dpr * b, dpr * c, dpr * d, dpr * tl.x, dpr * tl.y);
    const sh = Math.min(slice + over, SH - i * slice);
    ctx.drawImage(src, 0, i * slice, SW, sh, 0, 0, SW, sh);
    // Strips facing away from the viewer get darker; multiply keeps holes transparent.
    const tilt = (bl.z + br.z - tl.z - tr.z) / 2 / Math.max(1, Math.hypot(c * slice, d * slice));
    const shade = Math.max(0, Math.min(0.55, tilt * 0.9 + (pose.shade || 0)));
    if (shade > 0.02) {
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = (pose.alpha ?? 1) * shade;
      ctx.drawImage(src, 0, i * slice, SW, sh, 0, 0, SW, sh);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = pose.alpha ?? 1;
    }
    prevL = bl;
    prevR = br;
  }
  ctx.restore();
}

function valueNoise(seed) {
  const G = 9;
  const grid = new Float32Array(G * G);
  for (let i = 0; i < grid.length; i++) {
    const x = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
    grid[i] = x - Math.floor(x);
  }
  return (u, v) => {
    const fx = u * (G - 1);
    const fy = v * (G - 1);
    const x0 = Math.min(G - 2, Math.floor(fx));
    const y0 = Math.min(G - 2, Math.floor(fy));
    const tx = smooth(0, 1, fx - x0);
    const ty = smooth(0, 1, fy - y0);
    const a = grid[y0 * G + x0];
    const b = grid[y0 * G + x0 + 1];
    const c = grid[(y0 + 1) * G + x0];
    const d = grid[(y0 + 1) * G + x0 + 1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
}

export function createBurnBase(paperTex) {
  const c = document.createElement("canvas");
  c.width = BURN_W;
  c.height = BURN_H;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(paperTex, 0, 0, BURN_W, BURN_H);
  const data = g.getImageData(0, 0, BURN_W, BURN_H).data;
  const n = BURN_W * BURN_H;
  const foil = new Float32Array(n).fill(-1);
  const speck = new Float32Array(n);
  const fs = 132 / 512;
  const fx0 = 0.5 - fs / 2;
  const fy0 = (640 - 132) / 2 / 640 + 6 / 640;
  const fsy = 132 / 640;
  for (let y = 0; y < BURN_H; y++) {
    for (let x = 0; x < BURN_W; x++) {
      const i = y * BURN_W + x;
      const u = (x + 0.5) / BURN_W;
      const v = (y + 0.5) / BURN_H;
      const lu = (u - fx0) / fs;
      const lv = (v - fy0) / fsy;
      if (lu >= 0 && lu <= 1 && lv >= 0 && lv <= 1) foil[i] = lu + lv;
      const h = Math.sin(i * 91.7 + 3.1) * 43758.5453;
      speck[i] = h - Math.floor(h);
    }
  }
  return { data, foil, speck };
}

// Each pixel gets the burn time at which the flame front reaches it: top edge
// and corners first, bottom centre last, with noise for a ragged front.
export function createBurnState(seed) {
  const canvas = document.createElement("canvas");
  canvas.width = BURN_W;
  canvas.height = BURN_H;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(BURN_W, BURN_H);
  const map = new Float32Array(BURN_W * BURN_H);
  const n1 = valueNoise(seed);
  const n2 = valueNoise(seed + 17.3);
  const lean = (Math.random() - 0.5) * 0.16;
  for (let y = 0; y < BURN_H; y++) {
    for (let x = 0; x < BURN_W; x++) {
      const u = (x + 0.5) / BURN_W;
      const v = (y + 0.5) / BURN_H;
      const side = Math.min(1, (0.5 - Math.abs(u - 0.5)) * 2);
      const noise = n1(u, v) * 0.7 + n2(1 - v, u) * 0.3;
      map[y * BURN_W + x] = 0.52 * v + 0.13 * side + 0.24 * noise + lean * (u - 0.5);
    }
  }
  return { canvas, ctx, img, map };
}

export function renderBurn(state, base, b, lit, glint) {
  const out = state.img.data;
  const src = base.data;
  const map = state.map;
  const foil = base.foil;
  const speck = base.speck;
  const n = map.length;
  const kr = 1 - 0.16 * lit;
  const kg = 1 - 0.3 * lit;
  const kb = 1 - 0.5 * lit;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const d = b - map[i];
    if (d > 0.17) {
      out[p + 3] = 0;
      continue;
    }
    let r = src[p] * kr;
    let g = src[p + 1] * kg;
    let bl = src[p + 2] * kb;
    let a = 255;
    if (d > 0.045) {
      const k = (d - 0.045) / 0.125;
      const ember = speck[i] > 0.88 ? (1 - k) * (0.6 + 0.4 * Math.sin(i + b * 40)) : 0;
      r = 36 - 18 * k + ember * 170;
      g = 24 - 12 * k + ember * 60;
      bl = 18 - 10 * k + ember * 10;
      if (k > 0.62) a = 255 * (1 - (k - 0.62) / 0.38);
    } else if (d > -0.032) {
      const k = (d + 0.032) / 0.077;
      r = 255;
      g = 226 - 150 * k;
      bl = 130 - 115 * k;
    } else if (d > -0.14) {
      const k = (d + 0.14) / 0.108;
      const kk = k * k;
      r = r * (1 - kk * 0.5) + 120 * kk * 0.5;
      g = g * (1 - kk * 0.65) + 52 * kk * 0.65;
      bl = bl * (1 - kk * 0.8) + 14 * kk * 0.8;
    } else if (glint > 0 && foil[i] >= 0) {
      const t = foil[i] - (glint * 2.6 - 0.3);
      const s = Math.exp(-(t * t) / 0.025);
      r += 120 * s;
      g += 110 * s;
      bl += 80 * s;
    }
    out[p] = r;
    out[p + 1] = g;
    out[p + 2] = bl;
    out[p + 3] = a;
  }
  state.ctx.putImageData(state.img, 0, 0);
}
