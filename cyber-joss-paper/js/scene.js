import { createFallbackFire, createFire, mouthPath } from "./fire.js";
import { createBurnBase, createBurnState, drawPaperMesh, projectPaper, renderBurn } from "./paper.js";

const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hash(n) {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function makePaperTexture(paper, theme) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 640;
  const g = c.getContext("2d");
  g.fillStyle = paper.base;
  g.fillRect(0, 0, 512, 640);

  for (let i = 0; i < 1600; i++) {
    const n = hash(i * 3.17);
    g.strokeStyle = `rgba(${paper.fiber}, ${0.06 + n * 0.1})`;
    g.lineWidth = 0.6 + n * 0.8;
    const x = hash(i * 1.7) * 512;
    const y = hash(i * 2.9) * 640;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (hash(i * 4.1) - 0.5) * 34, y + (hash(i * 5.3) - 0.5) * 7);
    g.stroke();
  }

  const vg = g.createRadialGradient(256, 300, 80, 256, 320, 380);
  vg.addColorStop(0, "rgba(255,255,255,0.08)");
  vg.addColorStop(1, "rgba(70, 40, 10, 0.16)");
  g.fillStyle = vg;
  g.fillRect(0, 0, 512, 640);

  const s = 132;
  const sx = (512 - s) / 2;
  const sy = (640 - s) / 2 + 6;
  const foil = g.createLinearGradient(sx, sy, sx + s, sy + s);
  foil.addColorStop(0, paper.foil[0]);
  foil.addColorStop(0.48, paper.foil[1]);
  foil.addColorStop(1, paper.foil[2]);
  g.fillStyle = foil;
  g.fillRect(sx, sy, s, s);
  g.strokeStyle = "rgba(255,255,255,0.28)";
  g.lineWidth = 2;
  g.strokeRect(sx + 1, sy + 1, s - 2, s - 2);
  g.strokeStyle = "rgba(60, 30, 8, 0.28)";
  g.strokeRect(sx + 10, sy + 10, s - 20, s - 20);

  g.fillStyle = paper.ink;
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (paper.stamp === "ingot") {
    g.beginPath();
    g.moveTo(256 - 36, 328);
    g.quadraticCurveTo(256, 292, 256 + 36, 328);
    g.quadraticCurveTo(256, 352, 256 - 36, 328);
    g.fill();
    g.font = '600 28px "Noto Serif SC", serif';
    g.fillText(theme.seal, 256, 368);
  } else if (paper.stamp === "lotus") {
    g.font = '600 42px "Noto Serif SC", serif';
    g.fillText("莲", 256, 318);
    g.font = '600 28px "Noto Serif SC", serif';
    g.fillText(theme.seal, 256, 362);
  } else if (paper.stamp === "coin") {
    g.beginPath();
    g.arc(256, 326, 34, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = paper.foil[1];
    g.fillRect(244, 314, 24, 24);
    g.fillStyle = paper.ink;
    g.font = '600 26px "Noto Serif SC", serif';
    g.fillText(theme.seal, 256, 372);
  } else {
    g.font = '600 64px "Noto Serif SC", serif';
    g.fillText(theme.seal, 256, 328);
  }

  g.strokeStyle = "rgba(80, 48, 16, 0.18)";
  g.lineWidth = 8;
  g.strokeRect(4, 4, 504, 632);
  return c;
}


const IMG_W = 768;
const IMG_H = 1024;
const PAPER_AT = 0.8;
const FADE_SECONDS = 0.7;
const SHEET = 0.7;
const MAX_SHEETS = 50;
const BURN_END = 1.18;

function featherImage(img) {
  const c = document.createElement("canvas");
  c.width = IMG_W;
  c.height = IMG_H;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0, IMG_W, IMG_H);
  g.globalCompositeOperation = "destination-in";
  const hx = g.createLinearGradient(0, 0, IMG_W, 0);
  hx.addColorStop(0, "rgba(0,0,0,0)");
  hx.addColorStop(0.08, "rgba(0,0,0,1)");
  hx.addColorStop(0.92, "rgba(0,0,0,1)");
  hx.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = hx;
  g.fillRect(0, 0, IMG_W, IMG_H);
  const vy = g.createLinearGradient(0, 0, 0, IMG_H);
  vy.addColorStop(0, "rgba(0,0,0,0)");
  vy.addColorStop(0.06, "rgba(0,0,0,1)");
  vy.addColorStop(0.9, "rgba(0,0,0,1)");
  vy.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = vy;
  g.fillRect(0, 0, IMG_W, IMG_H);
  return c;
}

const imageCache = new Map();

function loadFurnaceImage(src) {
  let entry = imageCache.get(src);
  if (entry) return entry;
  entry = { ready: false, canvas: null, promise: null };
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  entry.promise = (img.decode ? img.decode() : new Promise((res, rej) => {
    img.onload = res;
    img.onerror = rej;
  }))
    .then(() => {
      entry.canvas = featherImage(img);
      entry.ready = true;
    })
    .catch(() => {
      console.warn("[scene] furnace image failed to load:", src);
    });
  imageCache.set(src, entry);
  return entry;
}

export function preloadFurnaces(list) {
  return Promise.all(list.map((f) => loadFurnaceImage(f.image).promise));
}

function glowToTint(glow) {
  const [r, g, b] = glow.split(",").map((v) => Number(v) / 255);
  return [lerp(1.0, r, 0.35), lerp(0.5, g, 0.35), lerp(0.16, b, 0.35)];
}

export function createScene(canvas, audio) {
  const ctx = canvas.getContext("2d");
  let W = 390;
  let H = 844;
  let dpr = 1;
  let layout = null;
  let look = null;
  let furnace = null;
  let prevFurnace = null;
  let fade = 1;
  let paper = null;
  let theme = null;
  let paperTex = null;
  let paperKey = "";
  let burnBase = null;
  let dropT = 1;

  let fire = createFire();
  let heat = 0.2;
  let surge = 0;
  let pulse = 0;
  let total = 0;
  let round = 0;
  let stackSize = 50;
  let blocked = false;
  let running = false;
  let last = 0;
  let time = performance.now();
  let paused = false;

  const flying = [];
  const ash = [];
  const sparks = [];
  const embers = [];
  const smoke = [];

  const drag = {
    active: false,
    id: null,
    x: 0,
    y: 0,
    startX: 0,
    startY: 0,
    lift: 0,
    lean: 0,
    vx: 0,
    vy: 0,
    lastT: 0,
    moved: false,
    spring: false,
    springV: 0,
  };

  const listeners = {
    burned: null,
    launched: null,
  };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layout = computeLayout(W, H);
  }

  // The furnace image, the mouth, the fire canvas and the paper stack all hang
  // off this one box so they can never drift apart.
  function computeLayout(w, h) {
    const paperW = clamp(w * 0.33, 100, 140);
    const paperH = paperW * 1.28;
    const topReserve = 30;
    const bottomReserve = 124;
    const depth = SHEET * MAX_SHEETS + 2;
    const ihFit = (h - topReserve - bottomReserve - paperH - depth) / PAPER_AT;
    const ih = Math.max(240, Math.min((w * 1.14 * IMG_H) / IMG_W, ihFit));
    const iw = (ih * IMG_W) / IMG_H;
    const contentH = ih * PAPER_AT + paperH + depth;
    const free = h - topReserve - bottomReserve - contentH;
    const top = topReserve + Math.max(0, free * 0.45) - ih * 0.02;
    const image = { x: (w - iw) / 2, y: top, w: iw, h: ih };
    const paperBox = { x: w / 2 - paperW / 2, y: top + ih * PAPER_AT, w: paperW, h: paperH };
    return { image, paper: paperBox };
  }

  function mouthOf(f) {
    const im = layout.image;
    const m = f.mouth;
    const x = im.x + (m.left / 100) * im.w;
    const y = im.y + (m.top / 100) * im.h;
    const w = ((m.right - m.left) / 100) * im.w;
    const h = ((m.bottom - m.top) / 100) * im.h;
    const baseY = im.y + (m.flameBaseY / 100) * im.h;
    const rx = (w / 2) * clamp(m.round ?? 1, 0.05, 1);
    const ry = Math.min(rx, h * 0.9);
    return { x, y, w, h, cx: x + w / 2, bottom: y + h, baseY, rx, ry };
  }

  function fireFurnace() {
    if (!prevFurnace || fade >= 0.5) return furnace;
    return prevFurnace;
  }

  function fireAlpha() {
    if (!prevFurnace || fade >= 1) return 1;
    return Math.pow(Math.abs(1 - fade * 2), 0.8);
  }

  function mouth() {
    return mouthOf(fireFurnace());
  }

  function remainingVisual() {
    return Math.max(0, stackSize - round - flying.length);
  }

  function ensureTextures() {
    if (!paper || !theme) return;
    const pKey = paper.id + ":" + theme.id;
    if (pKey !== paperKey) {
      paperTex = makePaperTexture(paper, theme);
      burnBase = createBurnBase(paperTex);
      paperKey = pKey;
    }
  }

  function spawnAmbient() {
    const count = REDUCED ? 10 : 18;
    embers.length = 0;
    for (let i = 0; i < count; i++) {
      embers.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 0.5 + Math.random() * 1.2,
        vy: -6 - Math.random() * 12,
        vx: (Math.random() - 0.5) * 6,
        tw: Math.random() * Math.PI * 2,
      });
    }
    smoke.length = 0;
    for (let i = 0; i < 4; i++) smoke.push(newWisp(Math.random()));
  }

  function newWisp(progress = 0) {
    const m = layout ? mouth() : { cx: W / 2, y: H * 0.3, w: 120 };
    return {
      x: m.cx + (Math.random() - 0.5) * m.w * 0.4,
      y: m.y + m.w * 0.1 - progress * H * 0.25,
      r: m.w * (0.25 + Math.random() * 0.25),
      vy: -10 - Math.random() * 10,
      a: 0.016 + Math.random() * 0.018,
      seed: Math.random() * 10,
    };
  }

  function addSpark(x, y, boost = 1, escape = false) {
    if (sparks.length > (REDUCED ? 40 : 110)) return;
    sparks.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 26 * boost,
      vy: -(28 + Math.random() * 60) * boost,
      r: 0.6 + Math.random() * 1.4,
      life: 1,
      decay: escape ? 0.35 + Math.random() * 0.3 : 0.9 + Math.random() * 0.9,
      hot: Math.random() > 0.35,
      seed: Math.random() * 10,
    });
  }

  function drawBackground() {
    ctx.fillStyle = "#0b0806";
    ctx.fillRect(0, 0, W, H);
    if (!layout) return;
    const glow = look?.glow || "255, 150, 72";
    const m = mouth();
    const g = ctx.createRadialGradient(m.cx, m.y + m.h / 2, 10, m.cx, m.y + m.h / 2, W * 0.95);
    g.addColorStop(0, `rgba(${glow}, ${0.07 + heat * 0.04})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawFurnaces() {
    const im = layout.image;
    const cur = furnace ? loadFurnaceImage(furnace.image) : null;
    const prev = prevFurnace ? loadFurnaceImage(prevFurnace.image) : null;
    const e = easeOutCubic(clamp(fade, 0, 1));
    if (prev?.ready && e < 1) {
      ctx.globalAlpha = 1 - e;
      ctx.drawImage(prev.canvas, im.x, im.y, im.w, im.h);
    }
    if (cur?.ready) {
      ctx.globalAlpha = prev?.ready ? e : 1;
      ctx.drawImage(cur.canvas, im.x, im.y, im.w, im.h);
    }
    ctx.globalAlpha = 1;

    const v = ctx.createRadialGradient(W / 2, H * 0.42, H * 0.2, W / 2, H * 0.48, H * 0.75);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(1, "rgba(0,0,0,0.42)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }

  function drawBodyGlow() {
    const m = mouth();
    const glow = look?.glow || "255, 150, 72";
    const a = fireAlpha();
    const breathe = 0.5 + 0.5 * Math.sin(time / 900);
    const strength = (0.05 + heat * 0.05 + breathe * 0.015 + pulse * 0.2) * a;
    const r = layout.image.w * (0.34 + pulse * 0.08);
    const cy = m.y + m.h * 0.6;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const g = ctx.createRadialGradient(m.cx, cy, m.w * 0.2, m.cx, cy, r);
    g.addColorStop(0, `rgba(255, 140, 50, ${strength})`);
    g.addColorStop(0.5, `rgba(${glow}, ${strength * 0.45})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(m.cx - r, cy - r, r * 2, r * 2);

    const lip = ctx.createRadialGradient(m.cx, m.bottom, 2, m.cx, m.bottom, m.w * 0.75);
    lip.addColorStop(0, `rgba(255, 150, 60, ${(0.1 + heat * 0.08 + pulse * 0.18) * a})`);
    lip.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = lip;
    ctx.fillRect(m.cx - m.w, m.bottom - m.w * 0.3, m.w * 2, m.w * 0.6);
    ctx.restore();
  }

  function drawFire() {
    let m = mouth();
    const scale = Math.min(dpr, 1.5) * (fire.kind === "canvas" ? 0.75 : 1);
    const fw = Math.max(8, Math.round(m.w * scale));
    const fh = Math.max(8, Math.round(m.h * scale));
    fire.resize(fw, fh);
    const sx = fw / m.w;
    const sy = fh / m.h;
    fire.render({
      time: time / 1000,
      heat: clamp(heat, 0, 1.4),
      surge,
      base: (m.bottom - m.baseY) / m.h,
      alpha: fireAlpha(),
      cornerX: m.rx * sx,
      cornerY: m.ry * sy,
      tint: glowToTint(look?.glow || "255, 150, 72"),
    });
    if (fire.lost) {
      fire = createFallbackFire();
      return;
    }
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(fire.canvas, m.x, m.y, m.w, m.h);
    ctx.restore();
  }

  function drawCount() {
    const m = mouth();
    const a = fireAlpha();
    if (a <= 0.02) return;
    const big = clamp(m.w * 0.3, 28, 54);
    const small = clamp(m.w * 0.08, 10, 12);
    const y = m.y + m.h * 0.36;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(12, 4, 0, 0.85)";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "rgba(255, 236, 214, 0.62)";
    ctx.font = `500 ${small}px "Noto Sans SC", sans-serif`;
    ctx.fillText("已 烧", m.cx, y - big * 0.72);
    ctx.font = `600 ${big}px "Cormorant Garamond", "Noto Serif SC", serif`;
    ctx.fillStyle = "rgba(255, 240, 222, 0.95)";
    ctx.fillText(Number(total).toLocaleString("zh-CN"), m.cx, y + big * 0.04);
    ctx.shadowBlur = 0;
    ctx.restore();

    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '400 12px "Noto Sans SC", sans-serif';
    ctx.fillStyle = "rgba(255, 228, 196, 0.5)";
    ctx.fillText(`本叠 ${Math.min(round, stackSize)} / ${stackSize}`, W / 2, stackBase() + 18);
    ctx.restore();
  }

  function drawSmoke() {
    for (const s of smoke) {
      const sg = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, s.r);
      sg.addColorStop(0, `rgba(190, 160, 130, ${s.a})`);
      sg.addColorStop(1, "rgba(190, 160, 130, 0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function updateSmoke(dt) {
    const m = mouth();
    for (let i = 0; i < smoke.length; i++) {
      const s = smoke[i];
      s.y += s.vy * dt;
      s.x += Math.sin(time / 1400 + s.seed) * 8 * dt;
      s.r += dt * 6;
      if (s.y < m.y - H * 0.28) smoke[i] = newWisp();
    }
  }

  function holding() {
    return (drag.active && drag.lift > 2) || drag.spring;
  }

  function stackBase() {
    const p = layout.paper;
    return p.y + p.h + SHEET * MAX_SHEETS;
  }

  function topFaceY(n) {
    return stackBase() - n * SHEET - layout.paper.h;
  }

  function stackCount() {
    return Math.max(0, remainingVisual() - (holding() ? 1 : 0));
  }

  function softShadow(x, y, rx, ry, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(0,0,0,${alpha})`);
    g.addColorStop(0.6, `rgba(0,0,0,${alpha * 0.45})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    ctx.restore();
  }

  function drawStack() {
    if (!paperTex) return;
    const p = layout.paper;
    const n = stackCount();
    const e = 1 - Math.pow(1 - dropT, 3);
    const off = -48 * (1 - e) + Math.sin(clamp((dropT - 0.55) / 0.45, 0, 1) * Math.PI) * -2.5;
    const appear = clamp(dropT * 2.6, 0, 1);
    const base = stackBase() + off;

    softShadow(W / 2, stackBase() + 6, p.w * (n > 0 ? 0.6 + 0.14 * (n / MAX_SHEETS) : 0.5), 14, n > 0 ? 0.5 * appear : 0.18);
    if (n <= 0) return;

    ctx.save();
    ctx.globalAlpha = appear;
    const depth = n * SHEET;
    const edge = ctx.createLinearGradient(0, base - depth, 0, base);
    edge.addColorStop(0, "#d9b86c");
    edge.addColorStop(0.5, "#b38c45");
    edge.addColorStop(1, "#6e4f22");
    ctx.fillStyle = edge;
    ctx.fillRect(p.x + 2, base - depth, p.w - 4, depth);
    for (let i = 0; i < n; i++) {
      const y = base - (i + 1) * SHEET;
      const j = (hash(i * 7.13 + 1.7) - 0.5) * 1.8;
      const tone = hash(i * 3.31 + 0.4);
      ctx.fillStyle = tone > 0.45 ? `rgba(255, 238, 186, ${0.16 + tone * 0.2})` : `rgba(84, 52, 16, ${0.24 + tone * 0.3})`;
      ctx.fillRect(p.x + 2 + Math.max(0, j), y, p.w - 4 - Math.abs(j), SHEET * 0.45);
    }
    ctx.fillStyle = "rgba(40, 22, 6, 0.45)";
    ctx.fillRect(p.x + 2, base - 1, p.w - 4, 1);

    const topY = base - depth - p.h;
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.drawImage(paperTex, p.x, topY, p.w, p.h);
    ctx.shadowColor = "transparent";
    const warm = ctx.createLinearGradient(0, topY, 0, topY + p.h * 0.5);
    warm.addColorStop(0, `rgba(255, 150, 60, ${0.06 + heat * 0.04 + pulse * 0.08})`);
    warm.addColorStop(1, "rgba(255, 150, 60, 0)");
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = warm;
    ctx.fillRect(p.x, topY, p.w, p.h * 0.5);
    ctx.restore();
  }

  function liftedPose() {
    const p = layout.paper;
    const lift = drag.lift;
    return {
      cx: p.x + p.w / 2 + drag.lean,
      cy: topFaceY(remainingVisual()) + p.h / 2 - lift,
      w: p.w,
      h: p.h,
      scale: 1 - lift / (H * 2.1),
      pitch: (lift / H) * 0.9,
      yaw: drag.lean * 0.004,
      twist: drag.lean * 0.003,
      roll: drag.lean * 0.0018,
      bend: 0.03 + (lift / H) * 0.14,
      curl: 0,
      shade: 0,
      alpha: 1,
    };
  }

  function drawLiftedPaper() {
    if (!paperTex || !holding() || remainingVisual() <= 0) return;
    const pose = liftedPose();
    const p = layout.paper;
    const n = stackCount();
    softShadow(p.x + p.w / 2 + drag.lean * 0.3, topFaceY(n) + p.h * 0.55, p.w * 0.62, p.h * 0.6, clamp(0.4 - drag.lift / 360, 0, 0.4));
    drawPaperMesh(ctx, dpr, paperTex, pose);
  }

  function drawFlying() {
    if (!paperTex) return;
    const m = mouth();
    for (const f of flying) {
      if (!f.pose) continue;
      const clip = f.phase === "burn" || f.k > 0.5;
      ctx.save();
      if (clip) {
        // Above the lip the sheet is only visible through the mouth opening.
        mouthPath(ctx, m.x, m.y, m.w, m.h, m.rx, m.ry);
        ctx.rect(0, m.bottom, W, H - m.bottom);
        ctx.clip();
      }
      let src = paperTex;
      if (f.b > 0 && burnBase) {
        if (!f.burn) f.burn = createBurnState(f.seed);
        const bp = f.b / BURN_END;
        const glint = bp > 0.04 && bp < 0.6 ? (bp - 0.04) / 0.56 : 0;
        renderBurn(f.burn, burnBase, f.b, f.lit, glint);
        src = f.burn.canvas;
      }
      drawPaperMesh(ctx, dpr, src, f.pose);
      if (f.b > 0) {
        const bp = f.b / BURN_END;
        const r = f.w * f.pose.scale * 0.85;
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createRadialGradient(f.pose.cx, f.pose.cy, 0, f.pose.cx, f.pose.cy, r);
        g.addColorStop(0, `rgba(255, 140, 50, ${0.22 * Math.sin(Math.PI * clamp(bp, 0, 1))})`);
        g.addColorStop(1, "rgba(255, 90, 20, 0)");
        ctx.fillStyle = g;
        ctx.fillRect(f.pose.cx - r, f.pose.cy - r, r * 2, r * 2);
      }
      ctx.restore();
    }
  }

  function spawnAsh(x, y, burst) {
    if (ash.length > (REDUCED ? 60 : 180)) return;
    const pts = [];
    const k = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < k; i++) pts.push(0.55 + Math.random() * 0.6);
    ash.push({
      x,
      y,
      vx: (Math.random() - 0.5) * (burst ? 70 : 26),
      vy: -(18 + Math.random() * 38) * (burst ? 1.5 : 1),
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 7,
      size: 1.8 + Math.random() * 3.4,
      life: 0,
      max: 1.4 + Math.random() * 1.3,
      flip: Math.random() * Math.PI * 2,
      vf: 4 + Math.random() * 7,
      glow: 1,
      seed: Math.random() * 10,
      pts,
    });
  }

  function updateAndDrawAsh(dt) {
    for (let i = ash.length - 1; i >= 0; i--) {
      const a = ash[i];
      a.life += dt;
      const k = a.life / a.max;
      if (k >= 1) {
        ash.splice(i, 1);
        continue;
      }
      a.vy -= 16 * dt;
      a.vy *= 0.985;
      a.vx += Math.sin(time / 260 + a.seed) * 18 * dt;
      a.vx *= 0.97;
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.rot += a.vr * dt;
      a.flip += a.vf * dt;
      a.glow = Math.max(0, a.glow - dt * 1.4);
      const alpha = (k < 0.08 ? k / 0.08 : Math.pow(1 - k, 0.8)) * 0.92;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot);
      ctx.scale(1, 0.25 + 0.75 * Math.abs(Math.cos(a.flip)));
      ctx.beginPath();
      a.pts.forEach((r, j) => {
        const ang = (j / a.pts.length) * Math.PI * 2;
        const px = Math.cos(ang) * r * a.size;
        const py = Math.sin(ang) * r * a.size;
        if (j === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = `rgba(28, 22, 18, ${alpha})`;
      ctx.fill();
      if (a.glow > 0) {
        ctx.strokeStyle = `rgba(255, 128, 44, ${a.glow * alpha})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function launchPaper(fromDrag) {
    if (blocked) return false;
    if (remainingVisual() <= 0) return false;
    if (flying.length >= 10) return false;
    const p = layout.paper;
    const m = mouthOf(furnace);
    const start = fromDrag
      ? liftedPose()
      : { cx: p.x + p.w / 2, cy: topFaceY(remainingVisual()) + p.h / 2, scale: 1, pitch: 0, yaw: 0, roll: 0 };
    const rnd = Math.random;
    const side = fromDrag && Math.abs(drag.lean) > 6 ? Math.sign(drag.lean) : rnd() < 0.5 ? -1 : 1;
    const x1 = m.cx + (rnd() - 0.5) * m.w * 0.12;
    const y1 = m.y + m.h * (0.6 + rnd() * 0.06);
    flying.push({
      phase: "fly",
      k: 0,
      dur: (fromDrag ? 0.56 : 0.68) * (0.9 + rnd() * 0.2),
      x0: start.cx,
      y0: start.cy,
      cx: (start.cx + x1) / 2 + side * m.w * (0.22 + rnd() * 0.3),
      cy: Math.min(start.cy, y1) - m.h * (0.2 + rnd() * 0.25),
      x1,
      y1,
      s0: start.scale,
      s1: (m.w * (0.32 + rnd() * 0.05)) / p.w,
      pitch0: start.pitch,
      pitchPeak: 0.5 + rnd() * 0.35,
      pitchEnd: 0.32 + rnd() * 0.22,
      yaw0: start.yaw,
      yawAmp: side * (0.25 + rnd() * 0.3),
      twistAmp: (rnd() - 0.5) * 0.9,
      roll0: start.roll,
      roll1: (rnd() - 0.5) * 0.5,
      bendAmp: 0.1 + rnd() * 0.12,
      seed: rnd() * 100,
      burnDur: 1.0 + rnd() * 0.25,
      w: p.w,
      h: p.h,
      b: 0,
      lit: 0,
      bt: 0,
      ashAcc: 0,
      burn: null,
      pose: null,
    });
    heat = Math.min(1.35, heat + 0.05);
    audio.launch();
    audio.friction(2);
    try {
      navigator.vibrate?.(10);
    } catch (_) {}
    if (listeners.launched) listeners.launched();
    drag.active = false;
    drag.spring = false;
    drag.lift = 0;
    drag.lean = 0;
    return true;
  }

  function updateFlying(dt) {
    const m = mouthOf(furnace);
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i];
      const wob = Math.sin(time / 150 + f.seed);
      let pose;
      if (f.phase === "fly") {
        f.k = Math.min(1, f.k + dt / f.dur);
        const k = f.k;
        const s = 1 - Math.pow(1 - k, 2.1);
        const u = 1 - s;
        const arc = Math.sin(Math.PI * k);
        let x = u * u * f.x0 + 2 * u * s * f.cx + s * s * f.x1;
        const y = u * u * f.y0 + 2 * u * s * f.cy + s * s * f.y1;
        x += wob * m.w * 0.035 * k * k;
        const scale = 1 / lerp(1 / f.s0, 1 / f.s1, Math.pow(k, 1.15));
        f.lit = clamp((k - 0.5) * 2, 0, 1);
        pose = {
          cx: x,
          cy: y,
          w: f.w,
          h: f.h,
          scale,
          pitch: lerp(f.pitch0, f.pitchEnd, s) + (f.pitchPeak - f.pitchEnd * 0.5) * arc,
          yaw: lerp(f.yaw0, 0, s) + f.yawAmp * arc + 0.06 * wob * k,
          twist: f.twistAmp * arc,
          roll: lerp(f.roll0, f.roll1, s) + 0.07 * Math.sin(k * 9 + f.seed),
          bend: f.bendAmp * arc + 0.03 * Math.sin(time / 90 + f.seed),
          curl: 0,
          shade: 0.08 * f.lit,
          alpha: 1,
        };
        if (k > 0.86) f.b += (dt / f.burnDur) * BURN_END;
        if (k >= 1) {
          f.phase = "burn";
          surge = Math.min(1, surge + 0.4);
          pulse = Math.max(pulse, 0.45);
          heat = Math.min(1.45, heat + 0.1);
          audio.ignite();
          for (let n = 0; n < 6; n++) addSpark(x + (Math.random() - 0.5) * f.w * scale, y, 0.8);
        }
      } else {
        f.bt += dt;
        f.b += (dt / f.burnDur) * BURN_END;
        const bp = clamp(f.b / BURN_END, 0, 1);
        f.lit = 1;
        const base = f.pose;
        pose = {
          ...base,
          cx: f.x1 + Math.sin(time / 320 + f.seed) * m.w * 0.05 * bp + wob * m.w * 0.012,
          cy: f.y1 - m.h * 0.15 * bp * (0.6 + 0.4 * bp),
          scale: f.s1 * (1 - 0.22 * bp),
          pitch: lerp(f.pitchEnd, f.pitchEnd + 0.28, bp),
          yaw: 0.06 * wob + f.yawAmp * 0.15 * bp,
          twist: f.twistAmp * 0.2 * (1 - bp) + 0.25 * bp * Math.sign(f.twistAmp || 1),
          roll: f.roll1 + 0.3 * bp * Math.sign(f.roll1 || 1),
          bend: 0.05 + 0.05 * Math.sin(time / 70 + f.seed),
          curl: Math.min(1, bp * 1.5),
          shade: 0.12,
        };
        if (bp > 0.18) {
          f.ashAcc += dt * 18;
          while (f.ashAcc >= 1) {
            f.ashAcc -= 1;
            const pt = projectPaper(pose, (Math.random() - 0.5) * 0.9, -0.45 + Math.random() * bp * 0.9);
            spawnAsh(pt.x, pt.y, false);
          }
        }
        if (f.b >= BURN_END) {
          for (let n = 0; n < 10; n++) {
            const pt = projectPaper(pose, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8);
            spawnAsh(pt.x, pt.y, true);
          }
          for (let n = 0; n < 18; n++) addSpark(pose.cx + (Math.random() - 0.5) * f.w * pose.scale, pose.cy, 1.35, n < 5);
          heat = Math.min(1.45, heat + 0.2);
          surge = 1;
          pulse = 1;
          try {
            navigator.vibrate?.(16);
          } catch (_) {}
          round += 1;
          total += 1;
          if (listeners.burned) listeners.burned({ round, total });
          flying.splice(i, 1);
          continue;
        }
      }
      f.pose = pose;
    }
  }

  function drawSparksAndEmbers(dt) {
    const glow = look?.ember || "255, 168, 88";
    for (const e of embers) {
      e.y += e.vy * dt;
      e.x += e.vx * dt + Math.sin(time / 700 + e.tw) * 0.15;
      if (e.y < -8) {
        e.y = H + 8;
        e.x = Math.random() * W;
      }
      const alpha = 0.08 + 0.3 * Math.abs(Math.sin(time / 500 + e.tw));
      ctx.fillStyle = `rgba(${glow}, ${alpha})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.x += (s.vx + Math.sin(time / 180 + s.seed) * 10) * dt;
      s.y += s.vy * dt;
      s.vy += 10 * dt;
      s.vx *= 0.99;
      s.life -= s.decay * dt;
      if (s.life <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      const r = s.r * (0.5 + s.life * 0.5);
      const col = s.hot ? "255, 210, 120" : "255, 128, 48";
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 3);
      g.addColorStop(0, `rgba(${col}, ${s.life})`);
      g.addColorStop(0.35, `rgba(${col}, ${s.life * 0.35})`);
      g.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(s.x - r * 3, s.y - r * 3, r * 6, r * 6);
    }
    ctx.restore();
  }

  function updateDrag(dt) {
    if (!drag.spring) return;
    const stiffness = 220;
    const damping = 22;
    const acc = (0 - drag.lift) * stiffness - drag.springV * damping;
    drag.springV += acc * dt;
    drag.lift += drag.springV * dt;
    drag.lean *= 0.86;
    if (Math.abs(drag.lift) < 0.4 && Math.abs(drag.springV) < 4) {
      drag.lift = 0;
      drag.lean = 0;
      drag.spring = false;
      drag.springV = 0;
    }
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
    last = now;
    if (!paused) step(dt);
    requestAnimationFrame(frame);
  }

  function step(dt) {
    time += dt * 1000;
    heat = Math.max(0.16, heat - dt * (0.12 + heat * 0.16));
    surge = Math.max(0, surge - dt * 1.3);
    pulse = Math.max(0, pulse - dt * 0.9);
    if (fade < 1) {
      fade = Math.min(1, fade + dt / FADE_SECONDS);
      if (fade >= 1) prevFurnace = null;
    }
    audio.setHeat(heat);
    audio.tick(dt * 1000);

    dropT = Math.min(1, dropT + dt / 0.75);
    updateDrag(dt);
    updateFlying(dt);
    updateSmoke(dt);

    const m = mouth();
    if (fireAlpha() > 0.3 && Math.random() < 0.12 + heat * 0.3) {
      addSpark(m.cx + (Math.random() - 0.5) * m.w * 0.45, m.baseY - m.h * Math.random() * 0.25, 0.5, Math.random() < 0.15);
    }

    drawBackground();
    drawFurnaces();
    drawBodyGlow();
    drawFire();
    drawFlying();
    updateAndDrawAsh(dt);
    drawSmoke();
    drawCount();
    drawStack();
    drawLiftedPaper();
    drawSparksAndEmbers(dt);
  }

  function localPoint(ev) {
    const rect = canvas.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  }

  function hitPaper(x, y) {
    const p = layout.paper;
    const pad = 18;
    return x >= p.x - pad && x <= p.x + p.w + pad && y >= p.y - pad && y <= p.y + p.h + pad;
  }

  function onPointerDown(ev) {
    if (blocked) return;
    audio.unlock();
    const pt = localPoint(ev);
    if (!hitPaper(pt.x, pt.y) && pt.y < layout.paper.y - 30) return;
    if (remainingVisual() <= 0) return;
    drag.active = true;
    drag.spring = false;
    drag.id = ev.pointerId;
    drag.startX = pt.x;
    drag.startY = pt.y;
    drag.x = pt.x;
    drag.y = pt.y;
    drag.lift = 0;
    drag.lean = 0;
    drag.moved = false;
    drag.lastT = performance.now();
    drag.vy = 0;
    canvas.setPointerCapture?.(ev.pointerId);
  }

  function onPointerMove(ev) {
    if (!drag.active || ev.pointerId !== drag.id) return;
    const pt = localPoint(ev);
    const now = performance.now();
    const dt = Math.max(8, now - drag.lastT);
    drag.vy = ((drag.y - pt.y) / dt) * 1000;
    drag.x = pt.x;
    drag.y = pt.y;
    drag.lastT = now;
    const up = drag.startY - pt.y;
    drag.lift = clamp(up, 0, H * 0.42);
    drag.lean = clamp(pt.x - drag.startX, -46, 46);
    if (Math.abs(up) > 6 || Math.abs(drag.lean) > 6) drag.moved = true;
    if (drag.lift > 4) audio.friction(Math.min(3, Math.abs(drag.vy) / 400));
  }

  function onPointerUp(ev) {
    if (!drag.active || (ev.pointerId != null && ev.pointerId !== drag.id)) return;
    const tap = !drag.moved && drag.lift < 8;
    const commit = drag.lift > 78 || drag.vy > 650;
    drag.active = false;
    if (tap || commit) {
      launchPaper(!tap);
    } else if (drag.lift > 0) {
      drag.spring = true;
      drag.springV = -drag.vy * 0.15;
    } else {
      drag.lift = 0;
      drag.lean = 0;
    }
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);

  return {
    resize,
    start() {
      if (running) return;
      running = true;
      resize();
      spawnAmbient();
      dropT = 0;
      last = performance.now();
      requestAnimationFrame(frame);
    },
    setLook(next) {
      if (furnace && next.furnace.id !== furnace.id) {
        prevFurnace = fade < 0.5 && prevFurnace ? prevFurnace : furnace;
        fade = 0;
      }
      furnace = next.furnace;
      paper = next.paper;
      theme = next.theme;
      look = next.theme;
      loadFurnaceImage(furnace.image);
      ensureTextures();
    },
    setCounts(next) {
      if (next.round === 0 && round > 0 && flying.length === 0) dropT = 0;
      total = next.total;
      round = next.round;
      stackSize = next.stackSize || 50;
    },
    setBlocked(value) {
      blocked = !!value;
      if (blocked) {
        drag.active = false;
        drag.spring = false;
        drag.lift = 0;
      }
    },
    burnShortcut() {
      audio.unlock();
      return launchPaper(false);
    },
    onBurned(fn) {
      listeners.burned = fn;
    },
    onLaunched(fn) {
      listeners.launched = fn;
    },
    getHeat() {
      return heat;
    },
    get fireKind() {
      return fire.kind;
    },
    // Test hook: freeze the loop and advance in fixed 60fps steps.
    debugStep(seconds) {
      paused = true;
      const n = Math.max(1, Math.round(seconds * 60));
      for (let i = 0; i < n; i++) step(1 / 60);
    },
    debugResume() {
      paused = false;
    },
    debugStack() {
      return { remaining: remainingVisual(), visible: stackCount(), flying: flying.length };
    },
    debugLayout() {
      return { layout, mouth: mouth(), W, H, fade };
    },
  };
}
