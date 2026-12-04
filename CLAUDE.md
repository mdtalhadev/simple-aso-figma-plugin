# Simple ASO Figma plugin: start here

This repo is the **Figma plugin** for Simple ASO. It turns store screenshots designed in Figma into **image drafts** in the Simple ASO web app, for every language, in one action. Read this file first in every new session, then `docs/PROGRESS.md`.

## Read in this order

1. `docs/PROGRESS.md`: what is built, what's next, and decisions that **override** the spec. Always current.
2. `docs/Simple ASO Figma plugin — spec.md`: the full product spec (flows, slot rules, backend changes, build order).
3. `../uploading_to google_asc/docs/FIGMA_PLUGIN.md`: the backend side (pairing, tokens, route status).
4. `docs/postman/`: the existing backend API as a Postman collection. Plugin routes are not in it yet.

## Two repos

| Repo | Path | Holds |
|---|---|---|
| Plugin (this one) | `/Users/zeeshanjaved/Documents/GitHub/shared/simple-aso-figma-plugin` | `manifest.json` (written by `scripts/build.mjs`), sandbox `src/code.ts` + `src/sandbox.ts` (the UI shim is an inline script in `showUI`), `src/protocol.ts`, tests, docs |
| Web app + backend | `/Users/zeeshanjaved/Documents/GitHub/shared/uploading_to google_asc` (the spec calls it `store_meta_update_web`) | Next.js web app (`src/`), Supabase Edge Function `api` (`supabase/functions/_shared/app.ts`, logic in `_shared/core/`), migrations, the `/figma-plugin` and `/connect-figma` pages |

The backend is Supabase (Postgres, Auth, Storage, one Edge Function). **We add new API routes there whenever the plugin needs them.** Follow that repo's `AGENTS.md`: core logic in `core/` with unit tests, a migration with RLS on and no grants, and updates to `docs/API.md`, `DATA_MODEL.md`, `ARCHITECTURE.md` and the Postman collection in the same change.

## How it works (one paragraph)

The plugin's sandbox (`code.ts`) does all canvas work and renders frames to PNG bytes in memory with `exportAsync`. Nothing goes to disk and the Figma REST API is never called. The plugin window loads a **hosted page of the web app** (`/figma-plugin`), which talks to the sandbox through `postMessage`. That page sends the bytes to the `api` Edge Function, which stores them in Supabase Storage and as `app_images` rows. They then show up as drafts in the web app, where the user reviews and pushes. The plugin **never** writes to Google Play or App Store Connect.

## Working rules

- **Git:** one branch per spec step, commits local only. **Never push.** The user pushes and opens PRs. This repo has its own git. The backend repo needs a branch plus a PR per step and never commits to `main`.
- **Testing:** use `LOCAL_DEV=1` and fake data only. Anything against the real database, deploys or live stores is run by the user (backend `AGENTS.md` section 2).
- **Secrets:** never commit or log tokens, keys or `.env` values.
- **Keep docs current:** after finishing a step, update `docs/PROGRESS.md` here and the route status in the backend's `docs/FIGMA_PLUGIN.md`.
- When the spec and a decision in `PROGRESS.md` disagree, `PROGRESS.md` wins. Fix the spec text when convenient.
