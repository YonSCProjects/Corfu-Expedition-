# The Durrell Expedition 🦎

*A family literary adventure for a five-day Corfu trip, inspired by Gerald
Durrell's* **My Family and Other Animals**.

This is **not a quiz app**. It is meant to feel like opening an old explorer's
notebook that gently sends the family back outside to **observe, read, wonder,
and talk together**. Each day you read a little from your *own copy* of the
book, then go out to look, listen, ask, care, and protect.

The app is an **offline-first Progressive Web App** built with plain
HTML, CSS, and JavaScript — no frameworks, no build step, no accounts, no
tracking, and no paid services.

---

## Quick start (run it locally)

A Progressive Web App needs to be served over `http://` (service workers and
`fetch()` do not work when you double-click the file). Any tiny static server
works. The simplest, using Python (already on most Macs/Linux):

```bash
# from inside this project folder
python3 -m http.server 8000
```

Then open **http://localhost:8000/app/** in your browser.

Other one-line options:

```bash
npx serve .        # Node
php -S localhost:8000   # PHP
```

On your phone: install the app from the browser menu ("Add to Home Screen").
After the first load it works **completely offline** — ideal for olive groves
and beaches with no signal.

---

## Deploy it (free, no server needed)

Because it is just static files, you can host it anywhere:

- **GitHub Pages:** push this repo, enable Pages on the default branch (root).
  The root `index.html` forwards to `app/`, so the site works at your Pages URL.
- **Netlify / Vercel / Cloudflare Pages:** drag-and-drop this folder, or point
  it at the repo. No build command is needed; the publish directory is the repo
  root.

After deploying over **HTTPS**, the install prompt and full offline caching
become available.

---

## File structure

```
.
├── index.html              # forwards to app/ (handy for hosting)
├── README.md               # this file
├── WHAT_CHANGED.md         # summary of the v2 → PWA upgrade
├── app/                    # ← the Progressive Web App
│   ├── index.html          # app shell (header, view area, tab bar)
│   ├── manifest.webmanifest# install metadata (name, icons, colours)
│   ├── sw.js               # service worker (offline cache)
│   ├── css/
│   │   └── style.css       # the whole "field notebook" look — edit colours up top
│   ├── js/
│   │   └── app.js          # all app logic (routing, storage, missions)
│   ├── data/
│   │   └── game.json       # ★ ALL GAME CONTENT lives here — edit this ★
│   └── assets/
│       ├── svg/            # gecko, Nikos, map, and the five key stamps
│       └── icons/          # PNG app icons (192, 512, maskable)
├── printables/             # printable passports, envelopes, journal, certificate
├── docs/                   # parent guide, GPS routes, field guide, plans
├── actionbound/            # optional Actionbound builder notes
└── image_prompts/          # prompts for generating a fuller art pack
```

---

## Editing the content (for teachers & parents — no coding)

Almost everything you would want to change lives in **`app/data/game.json`**.
It is a plain text file. Open it in any editor, change the words between the
quote marks, and save. Then reload the app.

What you can edit there:

- **`days[]`** — each day's `title`, `theme`, `key`, `suggested_location`,
  `reading` (the section to read from your own book), `morning_question`,
  `nikos_letter`, the list of `missions`, the `puzzle`, the `reflection`
  sentence, and the `notebook` reward text.
- **`days[].gps`** — the suggested map point for "I'm here". Set real
  `lat`/`lng` numbers, or `null` to keep a day fully flexible. This is
  **optional and never blocks progress**.
- **`field_guide[]`** — the creatures in the Field Guide tab.

**Tips for editing JSON safely:**

- Keep every `"key": "value"` pair wrapped in double quotes.
- Put a comma between items, but **not** after the last item in a list.
- For a line break inside text (like Nikos' letters), use `\n`.
- After editing, paste the file into <https://jsonlint.com> if you want to
  check it is still valid before reloading.

To change the **look**, open `app/css/style.css` — the colour palette is right
at the top under `:root` with comments. You usually only need to touch those.

To change the **app icon**, replace the PNGs in `app/assets/icons/`.

---

## Features

- **Offline-first PWA** — installable, with a service worker that caches the
  whole app and the game content after the first visit.
- **Six sections** with proper routing (bookmarkable URLs):
  Notebook (home), Day overview, each Mission, Field Guide, Family Journal,
  Settings.
- **Persistent progress** in your browser (`localStorage` + `IndexedDB`):
  current day, completed missions, unlocked keys (LOOK · LISTEN · ASK · CARE ·
  PROTECT), all journal answers, and uploaded photos/recordings.
- **Optional GPS** — each day shows a suggested place and an "I'm here" button.
  If GPS is unavailable or denied, you can still confirm and continue. **It
  never blocks the adventure.**
- **Camera & audio missions** — take/choose a photo, or record/upload a sound.
  Files are stored **only on the device** (IndexedDB).
- **Printable Family Journal** — gathers every reflection, note and photo into a
  keepsake titled *"Our Family and Other Animals"*, ready to **Print → Save as
  PDF**.
- **Built for outdoors** — large tap targets, big readable type, a high-contrast
  mode and a larger-text mode in Settings.
- **Gentle, not gamified** — missions are noted, not graded; wandering counts.

---

## Privacy

No accounts, no analytics, no tracking, no network calls to any third party.
Everything you write, photograph or record stays on your own device. The
"Reset" button in Settings erases it all.

## Copyright

This app contains **no text** from *My Family and Other Animals*. It only points
you to short sections to read from **your own copy** of the book.

---

## Credits & sources

- Gerald Durrell, *My Family and Other Animals* — the inspiration (read your own copy).
- Durrell family Corfu locations (Kalami / the White House, Kouloura, Agni,
  Corfu Old Town) are commonly identified in travel and literary sources.
- Art (gecko, Nikos, map, stamps) is original SVG included in `app/assets/`.
