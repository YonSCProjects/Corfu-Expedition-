/* ====================================================================
   THE DURRELL EXPEDITION — application logic
   --------------------------------------------------------------------
   Plain JavaScript, no frameworks, no build step, no tracking.
   Content lives in app/data/game.json — edit that file to change the
   story. You should rarely need to touch this file.

   Sections:
     1. Helpers
     2. State (localStorage)
     3. Media store (IndexedDB — photos & audio)
     4. Game data loading
     5. Router
     6. Views
     7. Mission helpers (GPS, camera, audio, text)
     8. Family Journal export
     9. Boot
   ==================================================================== */
(function () {
"use strict";

/* ============================ 1. HELPERS ============================ */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// Escape user/content text before putting it in HTML.
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
// Turn line breaks in content (e.g. Nikos' letters) into paragraphs.
function paras(s) {
  return esc(s).split(/\n\n+/).map(p => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
}

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

/* ============================ 2. STATE ============================ */
const STORE_KEY = "durrell_state_v2";

const DEFAULT_STATE = {
  schema: 2,
  started: false,
  currentDay: 1,
  completedMissions: {},   // "day-index" -> true
  unlockedKeys: [],        // ["LOOK", ...]
  earnedStamps: [],        // [1,2,...] day numbers
  answers: {},             // arbitrary key -> text
  puzzleRevealed: {},      // "day" -> true
  gpsConfirmed: {},        // "day" -> true
  media: {},               // mediaKey -> {kind, mime, name, ts}
  settings: { largeText: false, highContrast: false, familyNames: "" },
  updatedAt: null,
};

let state = structuredCloneSafe(DEFAULT_STATE);

function structuredCloneSafe(o) { return JSON.parse(JSON.stringify(o)); }

function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      state = Object.assign(structuredCloneSafe(DEFAULT_STATE), saved);
      state.settings = Object.assign({}, DEFAULT_STATE.settings, saved.settings || {});
    }
  } catch (e) { /* corrupt storage -> start fresh */ }
}

function saveState() {
  state.updatedAt = new Date().toISOString();
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (e) { toast("Could not save — storage may be full."); }
}

function setAnswer(key, value) {
  if (value && value.trim()) state.answers[key] = value;
  else delete state.answers[key];
  saveState();
}

/* ============================ 3. MEDIA STORE (IndexedDB) ============================ */
/* Photos and audio recordings are too big for localStorage, so they live
   in IndexedDB as Blobs. A light reference is kept in state.media so we
   know a file exists for a given mission. */
const DB_NAME = "durrell_media";
const DB_STORE = "blobs";
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("no-idb")); return; }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(DB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}
async function mediaPut(key, blob) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, "readwrite");
    tx.objectStore(DB_STORE).put(blob, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
async function mediaGet(key) {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readonly");
      const r = tx.objectStore(DB_STORE).get(key);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => reject(r.error);
    });
  } catch (e) { return null; }
}
async function mediaDelete(key) {
  try {
    const db = await openDB();
    await new Promise((resolve) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).delete(key);
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });
  } catch (e) { /* ignore */ }
}
async function mediaClearAll() {
  try {
    const db = await openDB();
    await new Promise((resolve) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).clear();
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });
  } catch (e) { /* ignore */ }
}
function blobToDataURL(blob) {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => resolve(null);
    r.readAsDataURL(blob);
  });
}

/* ============================ 4. GAME DATA ============================ */
let GAME = null;

async function loadGame() {
  const res = await fetch("data/game.json", { cache: "no-cache" });
  if (!res.ok) throw new Error("game.json failed to load");
  GAME = await res.json();
}

const STAMP_SVG = {
  LOOK: "assets/svg/stamp_look.svg",
  LISTEN: "assets/svg/stamp_listen.svg",
  ASK: "assets/svg/stamp_ask.svg",
  CARE: "assets/svg/stamp_care.svg",
  PROTECT: "assets/svg/stamp_protect.svg",
};
const MISSION_ICON = {
  timer: "⏳", photo: "📷", audio: "🎙️", text: "✏️", family: "👪",
  observation: "👁️", imagination: "💭", writing: "✍️", quiet: "🤫",
  science: "🔬", question: "❓", game: "🎯", slow: "🐌", drawing: "🖍️",
  estimation: "📏", micro: "🔎", kindness: "💚", freewalk: "🧭",
  leader: "⭐", place: "📍", circle: "⭕",
};

const dayByNum = (n) => GAME.days.find(d => d.day === Number(n));

/* ============================ 5. ROUTER ============================ */
/* Hash routes keep the app working offline and on static hosts.
   Examples: #/  #/day/2  #/day/2/mission/0  #/field-guide  #/journal */
function parseHash() {
  const h = (location.hash || "#/").replace(/^#/, "");
  const parts = h.split("/").filter(Boolean); // ["day","2","mission","0"]
  return parts;
}

// Ordered flow of a single day, used for in-page Back/Next.
function dayFlow(n) {
  const d = dayByNum(n);
  const steps = [
    { hash: `#/day/${n}`, label: "Overview" },
    { hash: `#/day/${n}/reading`, label: "Reading" },
    { hash: `#/day/${n}/letter`, label: "Nikos' letter" },
  ];
  d.missions.forEach((m, i) => steps.push({ hash: `#/day/${n}/mission/${i}`, label: m.title }));
  steps.push({ hash: `#/day/${n}/puzzle`, label: "Puzzle" });
  steps.push({ hash: `#/day/${n}/reflection`, label: "Reflection" });
  steps.push({ hash: `#/day/${n}/reward`, label: "Notebook page" });
  return steps;
}

async function render() {
  const parts = parseHash();
  const view = $("#view");
  let result;

  try {
    if (parts.length === 0) result = viewHome();
    else if (parts[0] === "day" && parts[1]) {
      const n = Number(parts[1]);
      if (!dayByNum(n)) result = viewNotFound();
      else if (parts[2] === "reading") result = viewReading(n);
      else if (parts[2] === "letter") result = viewLetter(n);
      else if (parts[2] === "mission") result = viewMission(n, Number(parts[3]));
      else if (parts[2] === "puzzle") result = viewPuzzle(n);
      else if (parts[2] === "reflection") result = viewReflection(n);
      else if (parts[2] === "reward") result = viewReward(n);
      else result = viewDay(n);
    }
    else if (parts[0] === "field-guide") result = viewFieldGuide();
    else if (parts[0] === "journal") result = viewJournal();
    else if (parts[0] === "settings") result = viewSettings();
    else if (parts[0] === "about") result = viewAbout();
    else result = viewNotFound();
  } catch (e) {
    result = { html: `<h1 class="page-title">Something slipped</h1><p>${esc(e.message)}</p>` };
    console.error(e);
  }

  view.innerHTML = result.html;
  view.classList.remove("page--enter");
  void view.offsetWidth;             // restart animation
  view.classList.add("page--enter");
  view.focus({ preventScroll: true });
  window.scrollTo(0, 0);

  highlightTab(parts);
  if (typeof result.mount === "function") result.mount(view);
  showGeckoTip(parts);
}

function go(hash) { location.hash = hash; }

function highlightTab(parts) {
  const top = parts[0] || "home";
  $$(".tabbar__item").forEach(a => {
    const tab = a.dataset.tab;
    const active = (tab === "home" && (top === "home" || top === "day")) || tab === top;
    a.classList.toggle("is-active", active);
  });
}

/* ============================ 6. VIEWS ============================ */

function progressStats() {
  let total = 0, done = 0;
  GAME.days.forEach(d => d.missions.forEach((m, i) => {
    total++;
    if (state.completedMissions[`${d.day}-${i}`]) done++;
  }));
  return { total, done, pct: total ? Math.round(done / total * 100) : 0 };
}

function dayMissionStats(n) {
  const d = dayByNum(n);
  let done = 0;
  d.missions.forEach((m, i) => { if (state.completedMissions[`${n}-${i}`]) done++; });
  return { done, total: d.missions.length };
}

/* ---- HOME / NOTEBOOK COVER ---- */
function viewHome() {
  const stats = progressStats();
  const keysHtml = GAME.daily_keys.map(k => {
    const got = state.unlockedKeys.includes(k);
    return `<span class="badge ${got ? "" : "badge--muted"}">${got ? "✓ " : ""}${esc(k)}</span>`;
  }).join("");

  const dayList = GAME.days.map(d => {
    const ds = dayMissionStats(d.day);
    const earned = state.earnedStamps.includes(d.day);
    const cls = earned ? "choice__num--done" : "";
    return `<a class="choice" href="#/day/${d.day}">
        <span class="choice__num ${cls}">${earned ? "★" : d.day}</span>
        <span class="choice__body">
          <span class="choice__title">Day ${d.day}: ${esc(d.title)}</span>
          <span class="choice__meta">${esc(d.theme)} · <span class="tag-key">${esc(d.key)}</span> · ${ds.done}/${ds.total} missions</span>
        </span>
        <span class="choice__check">${earned ? "🏅" : "›"}</span>
      </a>`;
  }).join("");

  const stampsHtml = GAME.daily_keys.map((k, i) => {
    const day = i + 1;
    const earned = state.earnedStamps.includes(day);
    return `<div class="stamp ${earned ? "stamp--earned" : "stamp--locked"}">
        <img src="${STAMP_SVG[k]}" alt="${esc(k)} stamp">
        <span class="stamp__name">${earned ? esc(k) : "locked"}</span>
      </div>`;
  }).join("");

  const continueHash = nextIncompleteHash();

  return {
    html: `
      <section class="cover">
        <img class="cover__map" src="assets/svg/map_corfu_symbolic.svg" alt="Hand-drawn map of Corfu">
        <p class="eyebrow">A family field notebook</p>
        <h1 class="page-title">The Durrell Expedition</h1>
        <p class="cover__rule">${esc(GAME.meta.subtitle)}</p>
      </section>

      <div class="card card--taped">
        <p class="card__label">House rule</p>
        <p><b>Books before apps.</b> Each day begins by reading a little from your
        <em>own copy</em> of <em>My Family and Other Animals</em>. This notebook only
        sends you back outside to look, listen, wonder and talk together.</p>
      </div>

      <a class="btn btn--block btn--gold" href="${continueHash}">
        ${state.started ? "Continue the expedition" : "Begin Day 1"}
      </a>

      <h2>The five days</h2>
      ${dayList}

      <hr class="divider">

      <h2>Your keys</h2>
      <p class="small muted">Unlock one each day: the Naturalist's Code.</p>
      <p>${keysHtml}</p>

      <h2>Stamp collection</h2>
      <div class="stamps">${stampsHtml}</div>

      <div class="progress" aria-hidden="true"><div class="progress__bar" style="width:${stats.pct}%"></div></div>
      <p class="progress__label">${stats.done} of ${stats.total} field missions noted (${stats.pct}%)</p>

      <hr class="divider">
      <p class="center small muted">No accounts. No tracking. Everything stays on this device.
        <br><a href="#/about">About this notebook</a></p>
    `,
    mount() {
      state.started = true; saveState();
    }
  };
}

// Find where the family "left off" so Continue is meaningful.
function nextIncompleteHash() {
  for (const d of GAME.days) {
    for (let i = 0; i < d.missions.length; i++) {
      if (!state.completedMissions[`${d.day}-${i}`]) {
        // Land on the day overview for a gentle re-entry, not mid-mission.
        return `#/day/${d.day}`;
      }
    }
  }
  return `#/day/${GAME.days[GAME.days.length - 1].day}/reward`;
}

/* ---- DAY OVERVIEW ---- */
function viewDay(n) {
  const d = dayByNum(n);
  const ds = dayMissionStats(n);
  const gps = d.gps || {};
  const missionList = d.missions.map((m, i) => {
    const done = state.completedMissions[`${n}-${i}`];
    return `<a class="choice" href="#/day/${n}/mission/${i}">
        <span class="choice__num ${done ? "choice__num--done" : ""}">${MISSION_ICON[m.type] || "•"}</span>
        <span class="choice__body">
          <span class="choice__title">${esc(m.title)}</span>
          <span class="choice__meta">${esc(m.type)}</span>
        </span>
        <span class="choice__check">${done ? "✓" : "›"}</span>
      </a>`;
  }).join("");

  return {
    html: `
      <p class="eyebrow">Day ${d.day} · ${esc(d.theme)}</p>
      <h1 class="page-title">${esc(d.title)}</h1>
      <p><span class="badge">Key of the day: ${esc(d.key)}</span></p>

      <div class="card">
        <p class="card__label">Suggested place</p>
        <p>${esc(d.suggested_location)}</p>
        ${gpsBlock(n)}
      </div>

      <div class="flownav">
        <a class="btn btn--sea btn--block" href="#/day/${n}/reading">Start with the reading →</a>
      </div>

      <h2>Today's path</h2>
      <a class="choice" href="#/day/${n}/reading">
        <span class="choice__num">📖</span>
        <span class="choice__body"><span class="choice__title">Morning reading & question</span>
        <span class="choice__meta">from your own copy</span></span><span class="choice__check">›</span>
      </a>
      <a class="choice" href="#/day/${n}/letter">
        <span class="choice__num">✉️</span>
        <span class="choice__body"><span class="choice__title">A letter from Nikos</span>
        <span class="choice__meta">today's invitation</span></span><span class="choice__check">›</span>
      </a>

      <h2>Field missions <span class="small muted">(${ds.done}/${ds.total})</span></h2>
      ${missionList}

      <a class="choice" href="#/day/${n}/puzzle">
        <span class="choice__num">🧩</span>
        <span class="choice__body"><span class="choice__title">${esc(d.puzzle.title)}</span>
        <span class="choice__meta">puzzle</span></span><span class="choice__check">›</span>
      </a>
      <a class="choice" href="#/day/${n}/reflection">
        <span class="choice__num">🌙</span>
        <span class="choice__body"><span class="choice__title">Evening reflection</span>
        <span class="choice__meta">${esc(d.reflection)}</span></span><span class="choice__check">›</span>
      </a>
      <a class="choice" href="#/day/${n}/reward">
        <span class="choice__num ${state.earnedStamps.includes(n) ? "choice__num--done" : ""}">🏅</span>
        <span class="choice__body"><span class="choice__title">Notebook page & stamp</span>
        <span class="choice__meta">unlock ${esc(d.key)}</span></span><span class="choice__check">›</span>
      </a>

      ${dayJumpNav(n)}
    `,
    mount(root) { mountGps(root, n); }
  };
}

function dayJumpNav(n) {
  const prev = n > 1 ? `<a class="btn btn--ghost" href="#/day/${n - 1}">← Day ${n - 1}</a>` : "";
  const next = dayByNum(n + 1) ? `<a class="btn btn--ghost" href="#/day/${n + 1}">Day ${n + 1} →</a>` : "";
  if (!prev && !next) return "";
  return `<hr class="divider"><div class="flownav">${prev}${next}</div>`;
}

/* In-page Back/Next that follows the day's natural flow. */
function flowNav(n, currentHash) {
  const steps = dayFlow(n);
  const idx = steps.findIndex(s => s.hash === currentHash);
  const prev = idx > 0 ? steps[idx - 1] : { hash: `#/`, label: "Notebook" };
  const next = idx >= 0 && idx < steps.length - 1 ? steps[idx + 1] : null;
  return `<div class="flownav">
      <a class="btn btn--ghost" href="${prev.hash}">← Back</a>
      ${next ? `<a class="btn" href="${next.hash}">Next →</a>` : `<a class="btn btn--gold" href="#/day/${n}/reward">Finish day →</a>`}
    </div>`;
}

/* ---- READING ---- */
function viewReading(n) {
  const d = dayByNum(n);
  const key = `reading-${n}`;
  return {
    html: `
      <p class="eyebrow">Day ${d.day} · Morning reading</p>
      <h1 class="page-title">Read first</h1>
      <div class="card card--taped">
        <p class="card__label">From your own copy of <em>My Family and Other Animals</em></p>
        <p>${esc(d.reading)}</p>
      </div>
      <div class="card">
        <h3>Morning question</h3>
        <p>${esc(d.morning_question)}</p>
        <label class="field" for="ans">Talk it over, then jot a family answer</label>
        <textarea id="ans" placeholder="What we thought...">${esc(state.answers[key] || "")}</textarea>
        <p class="save-hint">Saved automatically on this device.</p>
      </div>
      ${flowNav(n, `#/day/${n}/reading`)}
    `,
    mount(root) {
      autosave($("#ans", root), key);
    }
  };
}

/* ---- NIKOS LETTER ---- */
function viewLetter(n) {
  const d = dayByNum(n);
  return {
    html: `
      <p class="eyebrow">Day ${d.day}</p>
      <h1 class="page-title">A letter from Nikos</h1>
      <img src="assets/svg/nikos.svg" alt="Nikos, the old naturalist" style="width:120px;display:block;margin:6px auto" >
      <blockquote class="letter">${paras(d.nikos_letter)}</blockquote>
      ${flowNav(n, `#/day/${n}/letter`)}
    `
  };
}

/* ---- MISSION ---- */
function viewMission(n, i) {
  const d = dayByNum(n);
  const m = d.missions[i];
  if (!m) return viewNotFound();
  const doneKey = `${n}-${i}`;
  const noteKey = `mission-${n}-${i}`;
  const mediaKey = `media-${n}-${i}`;
  const done = !!state.completedMissions[doneKey];

  let interaction = "";
  if (m.type === "photo") interaction = mediaPickerHtml(mediaKey, "photo");
  else if (m.type === "audio") interaction = mediaPickerHtml(mediaKey, "audio");
  else if (m.type === "timer") interaction = timerHtml();

  return {
    html: `
      <p class="eyebrow">Day ${d.day} · Mission ${i + 1} of ${d.missions.length}</p>
      <h1 class="page-title">${MISSION_ICON[m.type] || "•"} ${esc(m.title)}</h1>
      <div class="card card--taped">
        <p>${esc(m.text)}</p>
      </div>

      ${interaction}

      <label class="field" for="note">Field notes</label>
      <textarea id="note" placeholder="Notes, answers, what you saw...">${esc(state.answers[noteKey] || "")}</textarea>
      <p class="save-hint">Saved automatically on this device.</p>

      <button id="doneBtn" class="btn btn--block ${done ? "btn--gold" : ""}" type="button">
        ${done ? "✓ Marked done — tap to undo" : "Mark this mission done"}
      </button>

      ${flowNav(n, `#/day/${n}/mission/${i}`)}
    `,
    mount(root) {
      autosave($("#note", root), noteKey);

      const btn = $("#doneBtn", root);
      btn.addEventListener("click", () => {
        if (state.completedMissions[doneKey]) delete state.completedMissions[doneKey];
        else { state.completedMissions[doneKey] = true; toast("Noted in the notebook ✓"); }
        saveState();
        render();
      });

      if (m.type === "photo" || m.type === "audio") {
        mountMediaPicker(root, mediaKey, m.type, () => {
          // auto-mark done when media is captured
          if (!state.completedMissions[doneKey]) {
            state.completedMissions[doneKey] = true; saveState();
          }
        });
      }
      if (m.type === "timer") mountTimer(root);
    }
  };
}

/* ---- PUZZLE ---- */
function viewPuzzle(n) {
  const d = dayByNum(n);
  const key = `puzzle-${n}`;
  const revealed = !!state.puzzleRevealed[n];
  return {
    html: `
      <p class="eyebrow">Day ${d.day} · Puzzle</p>
      <h1 class="page-title">${esc(d.puzzle.title)}</h1>
      <div class="card card--taped"><p>${esc(d.puzzle.question)}</p></div>
      <label class="field" for="pz">Your family's answer</label>
      <input type="text" id="pz" placeholder="Talk it through..." value="${esc(state.answers[key] || "")}">
      <p class="save-hint">Saved automatically.</p>
      <button id="revealBtn" class="btn btn--ghost btn--block" type="button">
        ${revealed ? "Hide Nikos' answer" : "Reveal Nikos' answer"}
      </button>
      <div id="reveal">${revealed ? `<div class="card"><p class="card__label">Nikos says</p><p>${esc(d.puzzle.answer)}</p></div>` : ""}</div>
      ${flowNav(n, `#/day/${n}/puzzle`)}
    `,
    mount(root) {
      autosave($("#pz", root), key);
      $("#revealBtn", root).addEventListener("click", () => {
        state.puzzleRevealed[n] = !state.puzzleRevealed[n];
        saveState(); render();
      });
    }
  };
}

/* ---- REFLECTION ---- */
function viewReflection(n) {
  const d = dayByNum(n);
  const key = `reflection-${n}`;
  return {
    html: `
      <p class="eyebrow">Day ${d.day} · Evening</p>
      <h1 class="page-title">Evening reflection</h1>
      <div class="card card--taped">
        <p class="card__label">Finish the sentence together</p>
        <p style="font-family:var(--hand);font-size:1.2rem">${esc(d.reflection)}</p>
        <textarea id="ref" placeholder="...">${esc(state.answers[key] || "")}</textarea>
        <p class="save-hint">This goes into your printable Family Journal.</p>
      </div>
      ${flowNav(n, `#/day/${n}/reflection`)}
    `,
    mount(root) { autosave($("#ref", root), key); }
  };
}

/* ---- REWARD / STAMP ---- */
function viewReward(n) {
  const d = dayByNum(n);
  const earned = state.earnedStamps.includes(n);
  const ds = dayMissionStats(n);
  return {
    html: `
      <p class="eyebrow">Day ${d.day} · Notebook page</p>
      <h1 class="page-title">${earned ? "Page complete" : "Today's page"}</h1>
      <div class="card card--taped center">
        <div class="stamp ${earned ? "stamp--earned" : "stamp--locked"}" style="margin:0 auto;max-width:160px">
          <img src="${STAMP_SVG[d.key]}" alt="${esc(d.key)} stamp">
        </div>
        <p>${esc(d.notebook)}</p>
        <p class="small muted">${ds.done}/${ds.total} missions noted today (no pressure — wandering counts).</p>
        <button id="unlockBtn" class="btn btn--gold btn--block" type="button">
          ${earned ? "✓ Key earned: " + esc(d.key) : "Stamp the page & unlock " + esc(d.key)}
        </button>
      </div>
      ${n < GAME.days.length
        ? `<a class="btn btn--sea btn--block" href="#/day/${n + 1}">On to Day ${n + 1} →</a>`
        : `<a class="btn btn--block" href="#/journal">See your Family Journal →</a>`}
      ${flowNav(n, `#/day/${n}/reward`)}
    `,
    mount(root) {
      $("#unlockBtn", root).addEventListener("click", () => {
        if (!state.earnedStamps.includes(n)) state.earnedStamps.push(n);
        if (!state.unlockedKeys.includes(d.key)) state.unlockedKeys.push(d.key);
        state.currentDay = Math.max(state.currentDay, Math.min(n + 1, GAME.days.length));
        saveState();
        toast(`Key unlocked: ${d.key} 🏅`);
        render();
      });
    }
  };
}

/* ---- FIELD GUIDE ---- */
function viewFieldGuide() {
  const cards = GAME.field_guide.map(f => `
    <div class="card guide-card">
      <div class="guide-card__mark">🦎</div>
      <div>
        <h3 style="margin-top:0">${esc(f.name)}</h3>
        <p class="dl"><b>Where to look:</b> ${esc(f.spot)}</p>
        <p class="dl"><b>Did you know:</b> ${esc(f.kid_fact)}</p>
        <p class="dl"><b>Durrell link:</b> ${esc(f.durrell_link)}</p>
      </div>
    </div>`).join("");
  return {
    html: `
      <p class="eyebrow">Pocket reference</p>
      <h1 class="page-title">Field Guide</h1>
      <p class="muted">Creatures and characters you may meet. Observe gently — never chase or touch.</p>
      ${cards}
      <hr class="divider">
      <p class="center small muted">Spot something not here? Add it in <code>app/data/game.json</code>.</p>
    `
  };
}

/* ---- FAMILY JOURNAL ---- */
function viewJournal() {
  const rows = [];
  GAME.days.forEach(d => {
    const r = state.answers[`reading-${d.day}`];
    const ref = state.answers[`reflection-${d.day}`];
    if (r || ref) {
      rows.push(`<div class="card">
        <p class="card__label">Day ${d.day}: ${esc(d.title)}</p>
        ${r ? `<p><b>${esc(d.morning_question)}</b><br>${esc(r)}</p>` : ""}
        ${ref ? `<p><b>${esc(d.reflection)}</b><br>${esc(ref)}</p>` : ""}
      </div>`);
    }
  });
  const empty = rows.length === 0;

  return {
    html: `
      <p class="eyebrow">Collected reflections</p>
      <h1 class="page-title">Family Journal</h1>
      <p class="muted">Everything your family wrote, gathered into one keepsake you can print
      or save. Photos and recordings are included in the printable page.</p>

      <label class="field" for="names">Family / explorer names (appear on the cover)</label>
      <input type="text" id="names" placeholder="e.g. The Durrell-Smith expedition" value="${esc(state.settings.familyNames || "")}">

      <div class="flownav">
        <button id="exportBtn" class="btn btn--gold btn--block" type="button">📖 Open printable journal</button>
      </div>
      <p class="center small muted">Titled “Our Family and Other Animals”. Use your browser's
      <b>Print → Save as PDF</b> to keep it.</p>

      <hr class="divider">
      <h2>Preview</h2>
      ${empty ? `<div class="card"><p class="muted">No reflections yet. Visit a day's reading and evening
        reflection, and they will appear here.</p></div>` : rows.join("")}
    `,
    mount(root) {
      const namesInput = $("#names", root);
      namesInput.addEventListener("input", () => {
        state.settings.familyNames = namesInput.value;
        saveState();
      });
      $("#exportBtn", root).addEventListener("click", exportJournal);
    }
  };
}

/* ---- SETTINGS ---- */
function viewSettings() {
  const s = state.settings;
  return {
    html: `
      <p class="eyebrow">The notebook's workings</p>
      <h1 class="page-title">Settings</h1>

      <div class="card">
        <h3 style="margin-top:0">Reading comfort</h3>
        <label class="field"><input type="checkbox" id="setLarge" ${s.largeText ? "checked" : ""}> Larger text</label>
        <label class="field"><input type="checkbox" id="setContrast" ${s.highContrast ? "checked" : ""}> High contrast (bright sunshine)</label>
      </div>

      <div class="card">
        <h3 style="margin-top:0">This device</h3>
        <p class="small muted">All progress, notes, photos and recordings are stored only on this
        device. Nothing is uploaded.</p>
        <p id="storageInfo" class="small muted">Checking storage…</p>
        <button id="installNow" class="btn btn--ghost btn--block" type="button" hidden>Install app to home screen</button>
      </div>

      <div class="card">
        <h3 style="margin-top:0">Start again</h3>
        <p class="small muted">This clears all answers, stamps, photos and recordings on this device.</p>
        <button id="resetBtn" class="btn btn--ghost btn--block" type="button">Reset the whole expedition</button>
      </div>

      <p class="center small muted"><a href="#/about">About & credits</a></p>
    `,
    mount(root) {
      $("#setLarge", root).addEventListener("change", e => {
        s.largeText = e.target.checked; applySettings(); saveState();
      });
      $("#setContrast", root).addEventListener("change", e => {
        s.highContrast = e.target.checked; applySettings(); saveState();
      });
      $("#resetBtn", root).addEventListener("click", async () => {
        if (confirm("Erase all progress, notes, photos and recordings on this device?")) {
          await mediaClearAll();
          localStorage.removeItem(STORE_KEY);
          state = structuredCloneSafe(DEFAULT_STATE);
          applySettings();
          toast("A fresh notebook.");
          go("#/");
        }
      });
      // storage estimate
      if (navigator.storage && navigator.storage.estimate) {
        navigator.storage.estimate().then(({ usage, quota }) => {
          const mb = (n) => (n / 1048576).toFixed(1);
          $("#storageInfo", root).textContent = `Using about ${mb(usage)} MB of ${mb(quota)} MB available.`;
        });
      } else {
        $("#storageInfo", root).textContent = "Stored locally in your browser.";
      }
      // install button if available
      const inst = $("#installNow", root);
      if (deferredInstall) {
        inst.hidden = false;
        inst.addEventListener("click", promptInstall);
      }
    }
  };
}

/* ---- ABOUT ---- */
function viewAbout() {
  return {
    html: `
      <p class="eyebrow">Colophon</p>
      <h1 class="page-title">About this notebook</h1>
      <div class="card">
        <p>This is a family literary adventure for a five-day Corfu trip, inspired by
        Gerald Durrell's <em>My Family and Other Animals</em>.</p>
        <p><b>Copyright:</b> this app contains <em>no</em> text from the book. It only points you
        to short sections to read from your <em>own copy</em>.</p>
        <p><b>Privacy:</b> no accounts, no analytics, no tracking. Everything lives on your device.</p>
        <p><b>Offline:</b> after the first visit it works with no signal — perfect for olive groves.</p>
      </div>
      <p class="center"><a class="btn btn--ghost" href="#/">← Back to the notebook</a></p>
    `
  };
}

function viewNotFound() {
  return { html: `<h1 class="page-title">Lost the trail</h1>
    <p>That page isn't in the notebook.</p>
    <p><a class="btn" href="#/">Back to the cover</a></p>` };
}

/* ============================ 7. MISSION HELPERS ============================ */

/* Autosave a text field to state.answers */
function autosave(el, key) {
  if (!el) return;
  let t;
  el.addEventListener("input", () => {
    clearTimeout(t);
    t = setTimeout(() => setAnswer(key, el.value), 250);
  });
}

/* ---- GPS ---- */
function gpsBlock(n) {
  const d = dayByNum(n);
  const g = d.gps || {};
  const confirmed = !!state.gpsConfirmed[n];
  const hasCoords = typeof g.lat === "number" && typeof g.lng === "number";
  return `
    <div class="gps" data-day="${n}">
      <span class="gps__icon">📍</span>
      <div class="gps__body">
        <div><b>${esc(g.label || d.suggested_location)}</b></div>
        <div class="gps__status ${confirmed ? "gps__status--here" : ""}" id="gpsStatus">
          ${confirmed ? "You marked: we're here ✓" : "Optional — GPS never blocks your adventure."}
        </div>
      </div>
      <button class="btn btn--small btn--sea" id="gpsBtn" type="button">
        ${confirmed ? "Here again" : "I'm here"}
      </button>
    </div>
    ${hasCoords ? `<p class="small"><a href="https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lng}#map=15/${g.lat}/${g.lng}" target="_blank" rel="noopener">Open suggested spot in a map ↗</a></p>` : ""}
  `;
}
function mountGps(root, n) {
  const btn = $("#gpsBtn", root);
  if (!btn) return;
  btn.addEventListener("click", () => {
    const status = $("#gpsStatus", root);
    const d = dayByNum(n);
    const g = d.gps || {};
    // Always allow confirmation, even if GPS is unavailable — it never blocks.
    const markHere = (extra) => {
      state.gpsConfirmed[n] = true; saveState();
      status.textContent = "You marked: we're here ✓" + (extra || "");
      status.classList.add("gps__status--here");
      btn.textContent = "Here again";
      toast("Marked — we're here ✓");
    };
    if (!navigator.geolocation) { markHere(" (GPS not available)"); return; }
    status.textContent = "Finding you…";
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (typeof g.lat === "number") {
          const km = distanceKm(pos.coords.latitude, pos.coords.longitude, g.lat, g.lng);
          const near = km * 1000 <= (g.radius_m || 1000);
          markHere(near ? " — right on the spot!" : ` — about ${km.toFixed(1)} km from the suggested place, but anywhere works.`);
        } else {
          markHere();
        }
      },
      () => markHere(" (couldn't read GPS — that's fine)"),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  });
}
function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371, toRad = x => x * Math.PI / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/* ---- TIMER (for "stand still and look" missions) ---- */
function timerHtml() {
  return `
    <div class="card center">
      <p class="card__label">Quiet timer</p>
      <p id="timerDisplay" style="font-size:2.4rem;font-family:var(--hand);color:var(--olive-dark)">2:00</p>
      <div class="flownav">
        <button class="btn btn--sea" id="timerStart" type="button">Start 2 minutes</button>
        <button class="btn btn--ghost" id="timerReset" type="button">Reset</button>
      </div>
    </div>`;
}
function mountTimer(root) {
  const disp = $("#timerDisplay", root);
  let remaining = 120, handle = null;
  const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const tick = () => {
    remaining--;
    disp.textContent = fmt(Math.max(remaining, 0));
    if (remaining <= 0) {
      clearInterval(handle); handle = null;
      disp.textContent = "Look again 👀";
      toast("Two minutes — what appeared?");
      if (navigator.vibrate) navigator.vibrate(200);
    }
  };
  $("#timerStart", root).addEventListener("click", () => {
    if (handle) return;
    if (remaining <= 0) remaining = 120;
    handle = setInterval(tick, 1000);
  });
  $("#timerReset", root).addEventListener("click", () => {
    clearInterval(handle); handle = null; remaining = 120; disp.textContent = "2:00";
  });
}

/* ---- MEDIA PICKER (photo / audio) ---- */
function mediaPickerHtml(mediaKey, kind) {
  const has = !!state.media[mediaKey];
  if (kind === "photo") {
    return `
      <div class="media-drop" data-media="${mediaKey}">
        <p class="card__label">Photograph</p>
        <input type="file" id="fileInput" accept="image/*" capture="environment" hidden>
        <button class="btn btn--sea btn--block" id="pickBtn" type="button">📷 Take or choose a photo</button>
        <div id="mediaPreview" class="media-preview" ${has ? "" : "hidden"}></div>
        <button class="btn btn--ghost btn--small" id="clearMedia" type="button" ${has ? "" : "hidden"}>Remove photo</button>
      </div>`;
  }
  return `
    <div class="media-drop" data-media="${mediaKey}">
      <p class="card__label">Sound recording</p>
      <div class="flownav">
        <button class="btn btn--sea" id="recBtn" type="button">🎙️ Record</button>
        <button class="btn btn--ghost" id="pickBtn" type="button">Choose a file</button>
      </div>
      <input type="file" id="fileInput" accept="audio/*" hidden>
      <div id="mediaPreview" class="media-preview" ${has ? "" : "hidden"}></div>
      <button class="btn btn--ghost btn--small" id="clearMedia" type="button" ${has ? "" : "hidden"}>Remove recording</button>
    </div>`;
}

async function mountMediaPicker(root, mediaKey, kind, onSaved) {
  const wrap = root.querySelector(`[data-media="${mediaKey}"]`);
  if (!wrap) return;
  const fileInput = $("#fileInput", wrap);
  const pickBtn = $("#pickBtn", wrap);
  const preview = $("#mediaPreview", wrap);
  const clearBtn = $("#clearMedia", wrap);

  async function showExisting() {
    if (!state.media[mediaKey]) { preview.hidden = true; clearBtn.hidden = true; return; }
    const blob = await mediaGet(mediaKey);
    if (!blob) { preview.hidden = true; clearBtn.hidden = true; return; }
    renderPreview(blob);
  }
  function renderPreview(blob) {
    const url = URL.createObjectURL(blob);
    preview.innerHTML = kind === "photo"
      ? `<img src="${url}" alt="Your photo">`
      : `<audio controls src="${url}"></audio>`;
    preview.hidden = false;
    clearBtn.hidden = false;
  }
  async function saveBlob(blob) {
    try {
      await mediaPut(mediaKey, blob);
      state.media[mediaKey] = { kind, mime: blob.type, ts: Date.now() };
      saveState();
      renderPreview(blob);
      toast(kind === "photo" ? "Photo saved on this device 📷" : "Recording saved 🎙️");
      if (onSaved) onSaved();
    } catch (e) {
      toast("Couldn't save the file on this device.");
    }
  }

  pickBtn.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const f = fileInput.files && fileInput.files[0];
    if (f) saveBlob(f);
  });
  clearBtn.addEventListener("click", async () => {
    await mediaDelete(mediaKey);
    delete state.media[mediaKey];
    saveState();
    preview.hidden = true; clearBtn.hidden = true; preview.innerHTML = "";
    toast("Removed.");
  });

  // Audio recording via MediaRecorder, where supported.
  const recBtn = $("#recBtn", wrap);
  if (recBtn) {
    if (!(navigator.mediaDevices && window.MediaRecorder)) {
      recBtn.disabled = true;
      recBtn.title = "Recording not supported — use Choose a file";
    } else {
      let recorder = null, chunks = [];
      recBtn.addEventListener("click", async () => {
        if (recorder && recorder.state === "recording") {
          recorder.stop();
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          recorder = new MediaRecorder(stream);
          chunks = [];
          recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
          recorder.onstop = () => {
            stream.getTracks().forEach(t => t.stop());
            const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
            saveBlob(blob);
            recBtn.innerHTML = "🎙️ Record";
          };
          recorder.start();
          recBtn.innerHTML = `<span class="rec-dot"></span> Stop`;
          toast("Recording… tap Stop when done");
        } catch (e) {
          toast("Microphone permission denied — use Choose a file.");
        }
      });
    }
  }

  await showExisting();
}

/* ============================ 8. FAMILY JOURNAL EXPORT ============================ */
async function exportJournal() {
  toast("Gathering your journal…");
  const names = esc(state.settings.familyNames || "");
  const blocks = [];

  for (const d of GAME.days) {
    const parts = [];
    const reading = state.answers[`reading-${d.day}`];
    if (reading) parts.push(`<p class="q">${esc(d.morning_question)}</p><p>${esc(reading)}</p>`);

    for (let i = 0; i < d.missions.length; i++) {
      const m = d.missions[i];
      const note = state.answers[`mission-${d.day}-${i}`];
      const mediaKey = `media-${d.day}-${i}`;
      let mediaHtml = "";
      if (state.media[mediaKey]) {
        const blob = await mediaGet(mediaKey);
        if (blob) {
          const dataUrl = await blobToDataURL(blob);
          if (dataUrl && state.media[mediaKey].kind === "photo") {
            mediaHtml = `<img class="jphoto" src="${dataUrl}" alt="">`;
          } else if (dataUrl) {
            mediaHtml = `<audio controls src="${dataUrl}"></audio>`;
          }
        }
      }
      if (note || mediaHtml) {
        parts.push(`<div class="mission"><h4>${esc(m.title)}</h4>${note ? `<p>${esc(note)}</p>` : ""}${mediaHtml}</div>`);
      }
    }

    const puzzle = state.answers[`puzzle-${d.day}`];
    if (puzzle) parts.push(`<p class="q">${esc(d.puzzle.title)}</p><p>${esc(puzzle)}</p>`);

    const ref = state.answers[`reflection-${d.day}`];
    if (ref) parts.push(`<p class="q">${esc(d.reflection)}</p><p class="reflect">${esc(ref)}</p>`);

    if (parts.length) {
      blocks.push(`<section class="day">
        <h2>Day ${d.day}: ${esc(d.title)}</h2>
        <p class="theme">${esc(d.theme)} · Key: ${esc(d.key)}</p>
        ${parts.join("\n")}
      </section>`);
    }
  }

  const keys = state.unlockedKeys.length
    ? `<p class="code">${state.unlockedKeys.map(esc).join(" · ")}</p>` : "";

  const doc = `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Our Family and Other Animals</title>
  <style>
    body{font-family:"Iowan Old Style",Palatino,Georgia,serif;color:#2b3326;background:#f4e9cf;margin:0;padding:32px;line-height:1.55}
    .wrap{max-width:720px;margin:0 auto;background:#fffdf5;border:1px solid #cdb886;border-radius:14px;padding:36px;box-shadow:0 6px 24px rgba(0,0,0,.12)}
    h1{font-size:2.2rem;text-align:center;color:#44532f;margin:.2em 0}
    .sub{text-align:center;font-style:italic;color:#b15a36;margin-top:0}
    .names{text-align:center;font-size:1.1rem;margin:6px 0 0}
    .code{text-align:center;letter-spacing:2px;color:#b2862f;font-weight:700}
    .day{margin-top:28px;padding-top:18px;border-top:2px dashed #cdb886}
    h2{color:#44532f;margin-bottom:0}
    .theme{color:#5d6450;margin-top:2px;font-style:italic}
    .q{font-weight:700;color:#2c5a66;margin-bottom:0}
    .reflect{font-style:italic}
    .mission{margin:14px 0;padding:12px;border:1px solid #e3d2a6;border-radius:10px;background:#fbf4df}
    .mission h4{margin:0 0 6px;color:#44532f}
    .jphoto{display:block;max-width:100%;border-radius:8px;margin:8px 0}
    audio{width:100%;margin:8px 0}
    .foot{margin-top:30px;text-align:center;font-style:italic;color:#5d6450}
    @media print{body{background:#fff;padding:0}.wrap{box-shadow:none;border:0}}
  </style></head><body>
  <div class="wrap">
    <h1>Our Family and Other Animals</h1>
    <p class="sub">A Corfu field journal, after Gerald Durrell</p>
    ${names ? `<p class="names">${names}</p>` : ""}
    ${keys}
    ${blocks.length ? blocks.join("\n") : "<p style='text-align:center;color:#5d6450'>Your journal is waiting for its first reflection.</p>"}
    <p class="foot">The greatest explorers are not those who travel the farthest,<br>but those who never stop wondering.</p>
  </div>
  <script>setTimeout(function(){try{window.print();}catch(e){}},400);<\/script>
  </body></html>`;

  const win = window.open("", "_blank");
  if (win) {
    win.document.open();
    win.document.write(doc);
    win.document.close();
  } else {
    // Popup blocked — offer a download instead.
    const blob = new Blob([doc], { type: "text/html" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Our-Family-and-Other-Animals.html";
    a.click();
    toast("Journal downloaded as a web page.");
  }
}

/* ============================ GECKO HELPER ============================ */
const TIPS = {
  home: "Tap a day to begin. Books before apps!",
  day: "Read first, then go outside and wander.",
  "field-guide": "Observe gently — never chase or touch.",
  journal: "Print this as a keepsake at the end of the trip.",
  settings: "Everything stays on your device.",
};
let geckoHideTimer = null;
function hideGeckoTip() {
  const helper = $("#geckoHelper");
  helper.hidden = true;
  document.body.classList.remove("has-helper");
  clearTimeout(geckoHideTimer);
}
function showGeckoTip(parts) {
  const helper = $("#geckoHelper");
  const tip = $("#geckoTip");
  const key = parts[0] || "home";
  const text = TIPS[key];
  clearTimeout(geckoHideTimer);
  if (text) {
    tip.textContent = text;
    helper.hidden = false;
    // Reserve room so the tip never covers the Back/Next buttons.
    document.body.classList.add("has-helper");
    // Fade away on its own so it isn't in the way for long.
    geckoHideTimer = setTimeout(hideGeckoTip, 9000);
  } else {
    hideGeckoTip();
  }
}

/* ============================ SETTINGS APPLY ============================ */
function applySettings() {
  document.body.classList.toggle("large-text", !!state.settings.largeText);
  document.body.classList.toggle("high-contrast", !!state.settings.highContrast);
}

/* ============================ PWA INSTALL ============================ */
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstall = e;
  const btn = $("#installBtn");
  if (btn) {
    btn.hidden = false;
    btn.onclick = promptInstall;
  }
});
async function promptInstall() {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null;
  const btn = $("#installBtn");
  if (btn) btn.hidden = true;
}
window.addEventListener("appinstalled", () => {
  deferredInstall = null;
  const btn = $("#installBtn");
  if (btn) btn.hidden = true;
  toast("Installed — find it on your home screen 🦎");
});

/* ============================ 9. BOOT ============================ */
async function boot() {
  loadState();
  applySettings();
  try {
    await loadGame();
  } catch (e) {
    $("#view").innerHTML = `<h1 class="page-title">Could not open the notebook</h1>
      <div class="card"><p>The game content (<code>data/game.json</code>) didn't load.</p>
      <p class="small muted">If you opened the file directly, run a tiny local server instead:
      <br><code>python3 -m http.server</code> then visit <code>http://localhost:8000/app/</code>.</p></div>`;
    return;
  }
  window.addEventListener("hashchange", render);
  // Tap the gecko tip to dismiss it immediately.
  $("#geckoHelper").addEventListener("click", hideGeckoTip);
  if (!location.hash) location.hash = "#/";
  render();

  // Register the service worker for offline use. Done directly (not gated on
  // the window "load" event, which may already have fired by now).
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* app still runs without offline cache */ });
  }
}

boot();
})();
