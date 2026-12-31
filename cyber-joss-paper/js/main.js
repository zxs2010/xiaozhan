import {
  CARDS,
  FURNACES,
  HELP_LINES,
  PAPERS,
  SAVE_KEY,
  STACK_SIZE,
  THEMES,
  defaultState,
  formatCount,
  todayStamp,
} from "./data.js";
import { createAudio } from "./audio.js";
import { createScene, preloadFurnaces } from "./scene.js";

const stage = document.getElementById("stage");
const canvas = document.getElementById("scene");
const hint = document.getElementById("hint");
const pillLabel = document.getElementById("pillLabel");
const muteBtn = document.getElementById("muteBtn");
const drawer = document.getElementById("drawer");
const drawerBody = document.getElementById("drawerBody");
const tabs = document.getElementById("tabs");
const scrim = document.getElementById("scrim");
const album = document.getElementById("album");
const help = document.getElementById("help");
const endcard = document.getElementById("endcard");
const toastEl = document.getElementById("toast");

const audio = createAudio();
const scene = createScene(canvas, audio);

let state = loadState();
let drawerTab = "theme";
let overlay = null;
let toastTimer = 0;
let lastDrawn = null;

function loadState() {
  const base = defaultState();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return syncDay(base);
    const parsed = JSON.parse(raw);
    return syncDay({ ...base, ...parsed });
  } catch (_) {
    return syncDay(base);
  }
}

function syncDay(s) {
  const key = todayStamp();
  if (s.todayKey !== key) {
    s.todayKey = key;
    s.today = 0;
  }
  s.furnace = clampIndex(s.furnace, FURNACES.length);
  s.paper = clampIndex(s.paper, PAPERS.length);
  s.theme = clampIndex(s.theme, THEMES.length);
  s.round = Math.max(0, Math.min(STACK_SIZE, Number(s.round) || 0));
  if (s.round >= STACK_SIZE) s.round = 0;
  s.total = Math.max(0, Number(s.total) || 0);
  s.merit = Math.max(0, Number(s.merit) || 0);
  s.stacks = Math.max(0, Number(s.stacks) || 0);
  s.unlockedCards = Array.isArray(s.unlockedCards) ? s.unlockedCards : [];
  return s;
}

function clampIndex(v, n) {
  const i = Number(v) || 0;
  return Math.max(0, Math.min(n - 1, i));
}

function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch (_) {}
}

function furnaceUnlocked(i) {
  return state.merit >= FURNACES[i].need;
}

function paperUnlocked(i) {
  return state.merit >= PAPERS[i].need;
}

function applyLook() {
  const theme = THEMES[state.theme];
  const furnace = FURNACES[state.furnace];
  const paper = PAPERS[state.paper];
  document.documentElement.style.setProperty("--glow", theme.glow);
  document.documentElement.style.setProperty("--accent", theme.accent);
  pillLabel.textContent = `烧给 ${theme.name}`;
  scene.setLook({ theme, furnace, paper });
  scene.setCounts({ total: state.total, round: state.round, stackSize: STACK_SIZE });
  muteBtn.classList.toggle("is-muted", state.muted);
  muteBtn.setAttribute("aria-label", state.muted ? "打开音效" : "关闭音效");
  audio.setMuted(state.muted);
  hint.classList.toggle("hide", state.seenHint || state.total > 0);
}

function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2200);
}

function setOverlay(name) {
  overlay = name;
  const open = !!name;
  scrim.classList.toggle("show", open);
  drawer.classList.toggle("open", name === "drawer");
  album.classList.toggle("open", name === "album");
  help.classList.toggle("open", name === "help");
  endcard.classList.toggle("open", name === "end");
  drawer.setAttribute("aria-hidden", name === "drawer" ? "false" : "true");
  album.setAttribute("aria-hidden", name === "album" ? "false" : "true");
  help.setAttribute("aria-hidden", name === "help" ? "false" : "true");
  endcard.setAttribute("aria-hidden", name === "end" ? "false" : "true");
  scene.setBlocked(open);
  document.querySelector(".hud").style.visibility = name === "end" ? "hidden" : "visible";
}

function closeOverlay() {
  if (overlay === "end") return;
  setOverlay(null);
}

function renderDrawer() {
  [...tabs.querySelectorAll("button")].forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === drawerTab);
  });
  drawerBody.innerHTML = "";
  if (drawerTab === "theme") {
    THEMES.forEach((theme, i) => {
      drawerBody.appendChild(
        choiceButton({
          title: theme.name,
          sub: theme.line,
          selected: state.theme === i,
          swatch: `radial-gradient(circle at 35% 30%, rgba(${theme.glow}, 0.95), #1a120e 72%)`,
          mark: state.theme === i ? "当前" : "",
          onClick: () => {
            state.theme = i;
            save();
            applyLook();
            renderDrawer();
          },
        })
      );
    });
  } else if (drawerTab === "furnace") {
    FURNACES.forEach((furnace, i) => {
      const locked = !furnaceUnlocked(i);
      drawerBody.appendChild(
        choiceButton({
          title: furnace.name,
          sub: locked ? `功德 ${furnace.need} 可点燃` : furnace.sub,
          selected: state.furnace === i,
          locked,
          swatch: furnaceThumb(furnace),
          thumb: true,
          mark: locked ? "未开" : state.furnace === i ? "当前" : "",
          onClick: () => {
            if (locked) {
              toast(`${furnace.name} 还需功德 ${furnace.need - state.merit}`);
              return;
            }
            state.furnace = i;
            save();
            applyLook();
            renderDrawer();
          },
        })
      );
    });
  } else {
    PAPERS.forEach((paper, i) => {
      const locked = !paperUnlocked(i);
      drawerBody.appendChild(
        choiceButton({
          title: paper.name,
          sub: locked ? `功德 ${paper.need} 可取用` : `每张功德 +${paper.merit}`,
          selected: state.paper === i,
          locked,
          swatch: paper.base,
          mark: locked ? "未开" : state.paper === i ? "当前" : "",
          onClick: () => {
            if (locked) {
              toast(`${paper.name} 还需功德 ${paper.need - state.merit}`);
              return;
            }
            state.paper = i;
            save();
            applyLook();
            renderDrawer();
          },
        })
      );
    });
  }
}

function furnaceThumb(furnace) {
  return `url("${furnace.image}") center 46% / 150% auto no-repeat, #0b0806`;
}

function choiceButton({ title, sub, selected, locked, swatch, thumb, mark, onClick }) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `choice${selected ? " selected" : ""}${locked ? " locked" : ""}${thumb ? " has-thumb" : ""}`;
  btn.innerHTML = `<span class="swatch${thumb ? " thumb" : ""}" style='background:${swatch}'></span><span><strong></strong><small></small></span><span class="mark"></span>`;
  btn.querySelector("strong").textContent = title;
  btn.querySelector("small").textContent = sub;
  btn.querySelector(".mark").textContent = mark;
  btn.addEventListener("click", onClick);
  return btn;
}

function renderAlbum() {
  const unlocked = new Set(state.unlockedCards);
  album.innerHTML = `
    <div class="handle" aria-hidden="true"></div>
    <h2>福卡图鉴</h2>
    <p class="lead">每烧完一叠，会收到一张福卡。功德用来点亮名山香炉与金纸。</p>
    <div class="stat-row">
      <div class="stat"><b>${formatCount(state.total)}</b><span>累计张数</span></div>
      <div class="stat"><b>${formatCount(state.merit)}</b><span>功德</span></div>
      <div class="stat"><b>${unlocked.size}/50</b><span>福卡</span></div>
    </div>
    <div class="section-title">名山香炉</div>
    <div class="drawer-body" id="albumFurnaces"></div>
    <div class="section-title">五十张福卡</div>
    <div class="card-grid" id="albumCards"></div>
    <div class="close-row"><button class="ghost-btn" type="button" data-close>收起</button></div>
  `;
  const furnaceBox = album.querySelector("#albumFurnaces");
  FURNACES.forEach((furnace, i) => {
    const locked = !furnaceUnlocked(i);
    furnaceBox.appendChild(
      choiceButton({
        title: furnace.name,
        sub: locked ? `还需功德 ${Math.max(0, furnace.need - state.merit)}` : furnace.sub,
        selected: state.furnace === i,
        locked,
        swatch: furnaceThumb(furnace),
        thumb: true,
        mark: locked ? "未开" : "已开",
        onClick: () => {},
      })
    );
  });
  const cardBox = album.querySelector("#albumCards");
  CARDS.forEach((card, i) => {
    const open = unlocked.has(i);
    const el = document.createElement("article");
    el.className = `fu-card${open ? "" : " locked"}`;
    el.innerHTML = `<div class="idx">第 ${i + 1} 张</div><h3></h3><p></p>`;
    el.querySelector("h3").textContent = open ? card.title : "未开启";
    el.querySelector("p").textContent = open ? card.text : "再烧完一叠即可揭开";
    cardBox.appendChild(el);
  });
  album.querySelector("[data-close]").addEventListener("click", () => setOverlay(null));
}

function renderHelp() {
  help.innerHTML = `
    <div class="handle" aria-hidden="true"></div>
    <h2>无烟小金炉</h2>
    <p class="lead">赛博烧金纸，只烧心意，不冒烟。</p>
    <ul class="help-list"></ul>
    <div class="close-row"><button class="ghost-btn" type="button" data-close>知道了</button></div>
  `;
  const list = help.querySelector(".help-list");
  HELP_LINES.forEach((line) => {
    const li = document.createElement("li");
    li.textContent = line;
    list.appendChild(li);
  });
  help.querySelector("[data-close]").addEventListener("click", () => setOverlay(null));
}

function pickCard() {
  const unlocked = new Set(state.unlockedCards);
  const themeId = THEMES[state.theme].id;
  const freshTheme = CARDS.findIndex((card, i) => card.theme === themeId && !unlocked.has(i));
  if (freshTheme >= 0) return freshTheme;
  const freshAny = CARDS.findIndex((_, i) => !unlocked.has(i));
  if (freshAny >= 0) return freshAny;
  const themed = CARDS.map((card, i) => (card.theme === themeId ? i : -1)).filter((i) => i >= 0);
  return themed[state.stacks % themed.length] ?? 0;
}

function showEndCard() {
  const theme = THEMES[state.theme];
  const furnace = FURNACES[state.furnace];
  const index = pickCard();
  const card = CARDS[index];
  const isNew = !state.unlockedCards.includes(index);
  if (isNew) state.unlockedCards.push(index);
  lastDrawn = { index, card, isNew };
  state.stacks += 1;
  save();
  endcard.innerHTML = `
    <div class="end-seal">${theme.seal}</div>
    <p class="end-kicker">${theme.name} · ${furnace.name}</p>
    <h2>这叠烧完了</h2>
    <p class="wish">${theme.line}</p>
    <div class="drawn">
      <div class="tag">${isNew ? "新得福卡" : "重温福卡"} · ${card.title}</div>
      <p>${card.text}</p>
    </div>
    <p class="end-stats">本叠 ${STACK_SIZE} 张 · 今日 ${formatCount(state.today)} 张 · 累计 ${formatCount(state.total)} 张</p>
    <p class="end-fine">纯虚拟计数，不扣真钱，不测运势，无广告。</p>
    <div class="end-actions">
      <button class="primary-btn" type="button" data-again>再烧一叠</button>
      <button class="ghost-btn" type="button" data-theme>换个主题</button>
    </div>
  `;
  endcard.querySelector("[data-again]").addEventListener("click", () => {
    state.round = 0;
    save();
    applyLook();
    setOverlay(null);
  });
  endcard.querySelector("[data-theme]").addEventListener("click", () => {
    state.round = 0;
    save();
    applyLook();
    drawerTab = "theme";
    renderDrawer();
    setOverlay("drawer");
  });
  setOverlay("end");
  audio.complete();
  try {
    navigator.vibrate?.([18, 40, 18]);
  } catch (_) {}
}

function noteUnlocks(prevMerit) {
  FURNACES.forEach((furnace, i) => {
    if (prevMerit < furnace.need && state.merit >= furnace.need) {
      toast(`${furnace.name}香炉已可点燃`);
    }
  });
  PAPERS.forEach((paper) => {
    if (prevMerit < paper.need && state.merit >= paper.need) {
      toast(`${paper.name}已可取用`);
    }
  });
  state.unlockedFurnaces = FURNACES.map((_, i) => i).filter(furnaceUnlocked);
  state.unlockedPapers = PAPERS.map((_, i) => i).filter(paperUnlocked);
}

function onBurned() {
  const prev = state.merit;
  const paper = PAPERS[state.paper];
  state.merit += paper.merit;
  state.total += 1;
  state.today += 1;
  state.round += 1;
  state.seenHint = true;
  noteUnlocks(prev);
  save();
  applyLook();
  if (state.round >= STACK_SIZE) {
    save();
    scene.setCounts({ total: state.total, round: STACK_SIZE, stackSize: STACK_SIZE });
    scene.setBlocked(true);
    setTimeout(showEndCard, 420);
  }
}

function makeGrain() {
  const c = document.createElement("canvas");
  c.width = 180;
  c.height = 180;
  const g = c.getContext("2d");
  const img = g.createImageData(180, 180);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 110 + Math.random() * 90;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  document.getElementById("grain").style.setProperty("--grain", `url(${c.toDataURL("image/png")})`);
}

document.getElementById("openDrawer").addEventListener("click", () => {
  audio.unlock();
  renderDrawer();
  setOverlay(overlay === "drawer" ? null : "drawer");
});
document.getElementById("albumBtn").addEventListener("click", () => {
  audio.unlock();
  renderAlbum();
  setOverlay("album");
});
document.getElementById("helpBtn").addEventListener("click", () => {
  audio.unlock();
  renderHelp();
  setOverlay("help");
});
muteBtn.addEventListener("click", () => {
  audio.unlock();
  state.muted = !state.muted;
  save();
  applyLook();
});
tabs.addEventListener("click", (ev) => {
  const btn = ev.target.closest("button");
  if (!btn) return;
  drawerTab = btn.dataset.tab;
  renderDrawer();
});
scrim.addEventListener("click", closeOverlay);

window.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") closeOverlay();
  if (overlay) return;
  if (ev.key === "ArrowUp" || ev.key === " " || ev.code === "Space") {
    ev.preventDefault();
    scene.burnShortcut();
  }
});

window.addEventListener("resize", () => scene.resize());
window.addEventListener("orientationchange", () => setTimeout(() => scene.resize(), 80));

scene.onBurned(onBurned);
scene.onLaunched(() => {
  state.seenHint = true;
  hint.classList.add("hide");
});

async function boot() {
  makeGrain();
  try {
    await Promise.all([
      document.fonts.load('600 64px "Noto Serif SC"'),
      document.fonts.load('500 16px "Noto Sans SC"'),
      document.fonts.load('600 64px "Cormorant Garamond"'),
    ]);
  } catch (_) {}
  if (!furnaceUnlocked(state.furnace)) state.furnace = 0;
  try {
    await preloadFurnaces([FURNACES[state.furnace]]);
  } catch (_) {}
  preloadFurnaces(FURNACES);
  if (!paperUnlocked(state.paper)) state.paper = 0;
  applyLook();
  scene.start();
  save();
}

boot();

window.__joss = {
  state: () => state,
  burn: () => scene.burnShortcut(),
  openDrawer: () => {
    renderDrawer();
    setOverlay("drawer");
  },
  setFurnace: (i) => {
    state.furnace = clampIndex(i, FURNACES.length);
    applyLook();
    save();
  },
  fireKind: () => scene.fireKind,
  step: (s) => scene.debugStep(s),
  resume: () => scene.debugResume(),
  stack: () => scene.debugStack(),
  layout: () => scene.debugLayout(),
  setRound: (n) => {
    state.round = n;
    applyLook();
    save();
  },
};
