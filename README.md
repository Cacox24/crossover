# Crossover

A personal training app that shows how five sports (running, football,
tennis, bouldering, gym) affect each other: short-term fatigue on shared
capacities, and long-term fitness that carries over between sports. It runs on
my real Garmin and Fitbit data.

Built for the Palantir Product Design Show & Tell (Lens A).

## Read first

| File | What it decides |
|---|---|
| [`BUILD_PLAN.md`](BUILD_PLAN.md) | Architecture, data contract, pages, schedule |
| [`PROGRESSION_LOGIC.md`](PROGRESSION_LOGIC.md) | Every formula and parameter, with sources and assumptions |
| [`DESIGN.md`](DESIGN.md) | Every visual decision |
| [`PROCESS.md`](PROCESS.md) | How the build went, block by block, including where I overruled the AI |

## How it works

```
Garmin + Fitbit APIs ─► sync/ ─► data/*.json ─► engine/ ─► public/data.json ─► app/ (static, Vercel)
                                                  ▲                               │
                                                  └──────── same engine ◄─────────┘  (What if, in the browser)
```

- **`sync/`** fetches every activity, night and heart-rate sample, drops GPS,
  maps activity types, removes cross-device duplicates (Garmin wins) and
  writes `Session[]` / `Night[]`.
- **`engine/`** is plain TypeScript with no I/O: session load (TRIMP / sRPE),
  capacity split, fitness and fatigue stores, progression, attribution,
  learned effects and the what-if projection. All assumptions live in
  `engine/params.json`, mirrored in PROGRESSION_LOGIC §11.
- **`app/`** is Vite + React and reads the snapshot. The What if drawer imports
  the same engine, so no formula exists twice.

The live site is a snapshot: "today" is the sync date, and no keys or tokens
leave my laptop.

## Two people, and Hyrox

The app serves Can and Efe; the toggle in the top bar switches every page. `people.ts` lists both,
with their data file, `.env` prefix and secrets folder. The Hyrox tab shows both plans (`hyrox/*.json`)
crossed off by synced activities, how each sport feeds Hyrox fitness, the sessions done together, and the
daily squats + push-ups (also the Daily button in the top bar).

- **Efe's devices** (repo secrets; a missing one is skipped):
  - Garmin → `EFE_GARMIN_PERSONAL_API_KEY` (Garmin Connect → Personal API Key → Create Key).
  - Fitbit → `PERSON=efe node sync/test-google.mjs` once, then `secrets/efe/google_token.json` → `EFE_GOOGLE_TOKEN_JSON`.
  - Whoop (history only, no longer worn) → the Whoop data export .zip, imported once:
    `PERSON=efe npx tsx sync/whoop-import.ts <export.zip>`. It writes `history/efe-whoop.json`, encrypted because the
    repo is public, and `EFE_HISTORY_KEY` to `.env`; that key goes in the repo secret of the same name. The journal
    isn't imported.
- **Ticks** (daily, and plan items done without a device) are shared through `api/state.ts`, which keeps
  `state.json` on the `state` branch. The Vercel `GH_TOKEN` needs Contents read/write as well as Actions.
  Without it, ticks stay in the browser.
- **Sync** runs every morning (GitHub Action) and from the Sync button, for both people.

## Commands

```bash
npm install
npm run sync     # fetch Garmin + Fitbit, normalise, run the engine → public/data.json
npm test         # engine checks against the logic file
npm run dev      # local app; add ?fixture to use generated fake data
npm run build    # static site → dist/
```

`sync` needs `.env` (Garmin key) and `secrets/` (Google OAuth). Both are git-ignored.

## Privacy

No GPS, no raw heart-rate streams and no tokens are in the repo or on the site.
`public/data.json` holds only per-session load, duration and the derived
numbers the pages show.
