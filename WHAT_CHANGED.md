# What changed — MVP → polished offline-first PWA

This is a short summary of how the v2.0 MVP became a finished Progressive Web App.

## In one line

The 42-line single-screen prototype became a routed, installable, offline-first
field-notebook PWA — while **all original game content was preserved** in
`app/data/game.json`.

## Kept exactly as before

- **All game content** in `app/data/game.json` (5 days, missions, puzzles,
  Nikos' letters, reflections, 8-creature field guide). Only *additive* `gps`
  fields were added per day — nothing was removed or reworded.
- The original SVG art (gecko, Nikos, map, five stamps) and all the
  `printables/`, `docs/`, `actionbound/`, and `image_prompts/` material.
- Plain HTML/CSS/JS. No framework, no build step, no dependencies.

## What's new

**Look & feel — a vintage Mediterranean field notebook**
- Aged-paper background (self-contained SVG grain, works offline), warm serif +
  handwritten typography, taped notebook cards, hand-drawn Corfu map on the cover.
- Notebook "page-turn" transition between screens.
- A friendly gecko mascot that offers a gentle, context-aware tip on each screen.
- A stamp/reward system: each day earns an animated stamp and unlocks one key
  (LOOK · LISTEN · ASK · CARE · PROTECT).

**Routing (6 sections, bookmarkable)**
- Home/Notebook, Day overview, individual Missions, Field Guide, Family Journal,
  Settings (plus an About page). Hash-based router, so it works on static hosts
  and offline.

**Persistent progress** (`localStorage` + `IndexedDB`)
- Current day, completed missions, unlocked keys, every journal/mission answer,
  puzzle reveals, and GPS confirmations. Photos and audio are stored as blobs in
  IndexedDB. A "Continue" button returns the family to where they left off.

**Installable PWA / offline**
- Rewritten `manifest.webmanifest` with real PNG icons (192, 512, maskable).
- A real `sw.js` service worker (the original was empty): pre-caches the app
  shell + assets + `game.json`, then serves cache-first with runtime caching and
  a navigation fallback. Bump `CACHE_VERSION` in `sw.js` to push updates.
- An "Install" button appears when the browser allows it.

**Mobile usability**
- Large tap targets (52px minimum), big readable type, bottom tab bar, safe-area
  insets for notched phones. Settings include **Larger text** and **High
  contrast** (for bright sunshine), tuned for Android Chrome outdoors.

**Optional GPS** (`requirement 8`)
- Each day shows its suggested location and an "I'm here" button that can compare
  your position to the suggested point — but **never blocks progress** if GPS is
  denied, missing, or far away. A map link opens the spot in OpenStreetMap.

**Camera & audio** (`requirement 9`)
- Photo missions accept a camera capture or file upload. Audio missions record
  via `MediaRecorder` (with a file-upload fallback). Media is saved locally and
  shown inline; capturing media auto-marks the mission done.

**Printable / exportable Family Journal** (`requirement 10`)
- One button assembles every reflection, note and photo into a self-contained
  printable page titled *"Our Family and Other Animals"* and opens the print
  dialog (Save as PDF). Falls back to a file download if pop-ups are blocked.

**Safety & constraints honoured**
- No book text reproduced (reading is from the family's own copy).
- No paid APIs, no analytics, no tracking; everything stays on the device.
- Content stays easy for a non-developer to edit — see the README's editing guide.

## How it was verified

- JSON and JS validated; the app served and route-tested in a headless browser:
  all 6 sections render, key unlocking persists, and text autosaves, with zero
  console errors.
- Mobile screenshots (412×915) confirmed the notebook look on a phone-sized
  viewport.

## Notes / possible next steps

- The handwritten/serif feel uses system fonts to stay dependency-free and
  offline; you could bundle a web font if you want identical type on every device.
- Icons are generated original art; swap the PNGs in `app/assets/icons/` to
  rebrand.
