// Both renderers draw into a canvas that covers the furnace mouth rect exactly;
// the scene composites it additively at that rect, so geometry stays in one
// coordinate system.

const VERT = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG = `
precision highp float;

uniform vec2 uRes;
uniform vec2 uCorner;
uniform float uTime;
uniform float uHeat;
uniform float uSurge;
uniform float uBase;
uniform float uAlpha;
uniform vec3 uTint;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
          + i.y + vec4(0.0, i1.y, i2.y, 1.0))
          + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

float fbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * snoise(p);
    p = p * 2.02 + vec3(1.7, -9.2, 3.1);
    a *= 0.5;
  }
  return s;
}

vec3 blackbody(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c = mix(vec3(0.0), vec3(0.42, 0.035, 0.008), smoothstep(0.0, 0.16, t));
  c = mix(c, vec3(0.92, 0.22, 0.03), smoothstep(0.12, 0.36, t));
  c = mix(c, vec3(1.0, 0.52, 0.1), smoothstep(0.32, 0.58, t));
  c = mix(c, vec3(1.0, 0.78, 0.34), smoothstep(0.55, 0.8, t));
  c = mix(c, vec3(1.0, 0.96, 0.84), smoothstep(0.8, 1.0, t));
  return c;
}

// Pixel distance to the mouth outline: straight jambs, elliptical top corners.
float mouthDist(vec2 px) {
  float hw = uRes.x * 0.5;
  vec2 q = vec2(abs(px.x - hw), px.y);
  vec2 cc = vec2(hw - uCorner.x, uRes.y - uCorner.y);
  if (q.x > cc.x && q.y > cc.y) {
    vec2 k = (q - cc) / uCorner;
    return (length(k) - 1.0) * min(uCorner.x, uCorner.y);
  }
  return max(q.x - hw, q.y - uRes.y);
}

void main() {
  vec2 px = gl_FragCoord.xy;
  float v = px.y / uRes.y;
  float u = px.x / uRes.x - 0.5;
  float t = uTime;

  float feather = uRes.x * 0.085;
  float mask = 1.0 - smoothstep(-feather, feather * 0.15, mouthDist(px));
  mask *= smoothstep(uBase - 0.05, uBase + 0.015, v);

  float aspect = uRes.y / uRes.x;
  float y = max(0.0, (v - uBase)) * aspect;
  vec2 p = vec2(u, y);

  float reach = (0.66 + 0.2 * uHeat + 0.36 * uSurge) * aspect * (1.0 - uBase);
  float yy = y / max(reach, 0.05);

  vec3 np = vec3(p.x * 2.6, p.y * 2.0 - t * 1.2, t * 0.32);
  float w1 = fbm(np);
  float w2 = fbm(np * 1.7 + vec3(4.3, -t * 0.7, 2.1));
  float xw = p.x + 0.12 * w1 * (0.1 + yy) + 0.03 * sin(t * 0.9 + p.y * 3.0);

  float width = 0.4 * pow(max(0.0, 1.0 - yy * 0.62), 0.45) + 0.012;
  float body = 1.0 - smoothstep(width * 0.25, width, abs(xw));

  float n = fbm(vec3(xw * 5.2 + w2 * 0.7, p.y * 3.8 - t * 2.4, t * 0.55)) * 0.5 + 0.5;
  float lanes = 0.5 + 0.5 * sin(xw * 23.0 + w1 * 4.5 + sin(t * 0.37) * 1.5);

  float f = body * (1.05 - yy * 0.72);
  f -= (1.0 - n) * (0.1 + 1.1 * yy);
  f *= mix(1.0, mix(0.4, 1.25, lanes), smoothstep(0.05, 0.45, yy));
  f += 0.1 * w2 * (1.0 - smoothstep(0.0, 0.6, yy));
  float energy = 0.95 + 0.2 * uHeat + 0.42 * uSurge;
  f = clamp(f * 1.65 * energy, 0.0, 1.0);

  float coreW = 0.1 * (1.0 - min(yy, 1.0) * 0.6) + 0.015;
  float core = exp(-pow(xw / coreW, 2.0) - pow((yy - 0.08) / (0.26 + 0.14 * uSurge), 2.0));
  float temp = f * (0.68 + 0.1 * uHeat + 0.12 * uSurge) + core * f * (0.32 + 0.36 * uSurge);

  vec3 col = blackbody(temp) * smoothstep(0.0, 0.2, temp) * 1.08;

  float bedNoise = fbm(vec3(p.x * 11.0, t * 0.45, 7.0)) * 0.5 + 0.5;
  float bed = exp(-pow(y / 0.055, 2.0)) * (0.45 + 0.55 * bedNoise) * (1.0 - smoothstep(0.3, 0.48, abs(u)));
  col += vec3(1.0, 0.3, 0.05) * bed * (0.55 + 0.35 * uHeat + 0.3 * uSurge);

  float flick = 0.78 + 0.1 * sin(t * 6.7) + 0.08 * sin(t * 12.3 + 1.7) + 0.06 * w1 + 0.4 * uSurge;
  float refl = (1.0 - smoothstep(-0.2, 1.15, v)) * flick * (0.16 + 0.1 * uHeat);
  float wallBias = 0.6 + 0.4 * smoothstep(0.15, 0.5, abs(u));
  col += uTint * refl * wallBias;

  col *= mask * uAlpha;
  float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
  gl_FragColor = vec4(min(col, vec3(a)), a);
}
`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(log || "shader compile failed");
  }
  return sh;
}

function createGLFire() {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 2;
  const opts = { premultipliedAlpha: true, alpha: true, antialias: false, preserveDrawingBuffer: true };
  const gl = canvas.getContext("webgl2", opts) || canvas.getContext("webgl", opts);
  if (!gl) return null;
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (err) {
    console.warn("[fire] WebGL shader unavailable, using canvas fallback:", err.message);
    return null;
  }
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "aPos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  for (const name of ["uRes", "uCorner", "uTime", "uHeat", "uSurge", "uBase", "uAlpha", "uTint"]) {
    U[name] = gl.getUniformLocation(prog, name);
  }
  let lost = false;
  canvas.addEventListener("webglcontextlost", (ev) => {
    ev.preventDefault();
    lost = true;
  });

  return {
    kind: gl instanceof (window.WebGL2RenderingContext || function () {}) ? "webgl2" : "webgl",
    canvas,
    get lost() {
      return lost;
    },
    resize(w, h) {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    },
    render(s) {
      if (lost) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform2f(U.uCorner, s.cornerX, s.cornerY);
      gl.uniform1f(U.uTime, s.time);
      gl.uniform1f(U.uHeat, s.heat);
      gl.uniform1f(U.uSurge, s.surge);
      gl.uniform1f(U.uBase, s.base);
      gl.uniform1f(U.uAlpha, s.alpha);
      gl.uniform3f(U.uTint, s.tint[0], s.tint[1], s.tint[2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}

const RAMP = [
  [0.0, [0, 0, 0]],
  [0.16, [107, 9, 2]],
  [0.36, [235, 56, 8]],
  [0.58, [255, 133, 26]],
  [0.8, [255, 199, 87]],
  [1.0, [255, 245, 214]],
];

function ramp(t) {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < RAMP.length; i++) {
    if (t <= RAMP[i][0]) {
      const [t0, c0] = RAMP[i - 1];
      const [t1, c1] = RAMP[i];
      const k = (t - t0) / (t1 - t0);
      return c0.map((v, j) => Math.round(v + (c1[j] - v) * k));
    }
  }
  return RAMP[RAMP.length - 1][1];
}

function makeSprite(color) {
  const s = 64;
  const c = document.createElement("canvas");
  c.width = s;
  c.height = s;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0, `rgba(${color.join(",")}, 0.85)`);
  grad.addColorStop(0.35, `rgba(${color.join(",")}, 0.42)`);
  grad.addColorStop(1, `rgba(${color.join(",")}, 0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  return c;
}

export function mouthPath(ctx, x, y, w, h, rx, ry) {
  const r = x + w;
  const b = y + h;
  ctx.beginPath();
  ctx.moveTo(x, b);
  ctx.lineTo(x, y + ry);
  ctx.ellipse(x + rx, y + ry, rx, ry, 0, Math.PI, Math.PI * 1.5);
  ctx.lineTo(r - rx, y);
  ctx.ellipse(r - rx, y + ry, rx, ry, 0, Math.PI * 1.5, Math.PI * 2);
  ctx.lineTo(r, b);
  ctx.closePath();
}

function createCanvasFire() {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const sprites = Array.from({ length: 12 }, (_, i) => makeSprite(ramp(0.2 + (i / 11) * 0.8)));
  const mask = document.createElement("canvas");
  let maskKey = "";
  const parts = [];
  let lastT = 0;

  function buildMask(s) {
    const key = `${canvas.width}x${canvas.height}:${s.cornerX | 0}:${s.cornerY | 0}:${s.base.toFixed(3)}`;
    if (key === maskKey) return;
    maskKey = key;
    mask.width = canvas.width;
    mask.height = canvas.height;
    const g = mask.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const f = w * 0.06;
    g.clearRect(0, 0, w, h);
    g.filter = `blur(${f * 0.6}px)`;
    g.fillStyle = "#fff";
    mouthPath(g, f * 0.5, f * 0.5, w - f, h * (1 - s.base) + h * 0.03 - f * 0.5, Math.max(1, s.cornerX - f * 0.5), Math.max(1, s.cornerY - f * 0.5));
    g.fill();
    g.filter = "none";
  }

  return {
    kind: "canvas",
    canvas,
    lost: false,
    resize(w, h) {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        parts.length = 0;
      }
    },
    render(s) {
      const w = canvas.width;
      const h = canvas.height;
      const dt = Math.min(0.05, Math.max(0.001, s.time - lastT || 0.016));
      lastT = s.time;
      const baseY = h * (1 - s.base);
      const reach = (h - (h - baseY)) * (0.55 + 0.22 * s.heat + 0.36 * s.surge);
      const rate = (150 + 80 * s.heat + 220 * s.surge) * dt;
      for (let i = 0; i < rate && parts.length < 520; i++) {
        const spread = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
        parts.push({
          x: w / 2 + spread * w * 0.36,
          y: baseY + Math.random() * h * 0.02,
          vx: -spread * w * 0.05,
          vy: -(0.75 + Math.random() * 0.5) * reach * 1.25,
          life: 0,
          max: 0.55 + Math.random() * 0.5,
          size: w * (0.1 + Math.random() * 0.09) * (1 - Math.abs(spread) * 0.35),
          heat: 1 - Math.abs(spread) * 0.55,
          seed: Math.random() * 100,
        });
      }

      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";

      const refl = ctx.createLinearGradient(0, h, 0, 0);
      const flick = 0.8 + 0.12 * Math.sin(s.time * 6.7) + 0.08 * Math.sin(s.time * 12.3) + 0.4 * s.surge;
      const a = (0.16 + 0.1 * s.heat) * flick;
      refl.addColorStop(0, `rgba(${Math.round(s.tint[0] * 255)}, ${Math.round(s.tint[1] * 255)}, ${Math.round(s.tint[2] * 255)}, ${a})`);
      refl.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = refl;
      ctx.fillRect(0, 0, w, h);

      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life += dt;
        const k = p.life / p.max;
        if (k >= 1) {
          parts.splice(i, 1);
          continue;
        }
        p.x += (p.vx + Math.sin(s.time * 3 + p.seed + k * 4) * w * 0.12) * dt;
        p.vx += (w / 2 - p.x) * 1.4 * dt;
        p.y += p.vy * dt;
        const temp = Math.max(0, p.heat * (0.85 - k * 1.05) + 0.1 * s.surge);
        const idx = Math.max(0, Math.min(11, Math.round(temp * 11)));
        const size = p.size * (1 - k * 0.75);
        const stretch = 1.5 + k * 1.2;
        ctx.globalAlpha = Math.min(1, (1 - k) * 1.3) * (0.32 + 0.22 * s.surge);
        ctx.drawImage(sprites[idx], p.x - size * 0.38, p.y - size * stretch * 0.6, size * 0.76, size * stretch);
      }
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.translate(w / 2, baseY);
      ctx.scale(1, 0.28);
      const bed = ctx.createRadialGradient(0, 0, 2, 0, 0, w * 0.45);
      bed.addColorStop(0, `rgba(255, 120, 30, ${0.45 + 0.25 * s.heat})`);
      bed.addColorStop(1, "rgba(255, 60, 10, 0)");
      ctx.fillStyle = bed;
      ctx.fillRect(-w / 2, -w * 0.45, w, w * 0.9);
      ctx.restore();

      buildMask(s);
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(mask, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      if (s.alpha < 1) {
        ctx.globalCompositeOperation = "destination-in";
        ctx.fillStyle = `rgba(0,0,0,${s.alpha})`;
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = "source-over";
      }
    },
  };
}

export function createFire() {
  const force = new URLSearchParams(location.search).get("fire");
  if (force !== "canvas") {
    const gl = createGLFire();
    if (gl) return gl;
  }
  return createCanvasFire();
}

export function createFallbackFire() {
  return createCanvasFire();
}
