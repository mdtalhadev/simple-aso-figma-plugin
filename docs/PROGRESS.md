# Build progress

The current state of the Figma plugin build. Update it at the end of every step. "Backend" means the repo `../uploading_to google_asc`.

**Next action:** follow `docs/RELEASE.md`: the owner tries the tools in the Figma desktop app, creates the plugin in Figma to get `PLUGIN_ID`, runs `npm run build:prod` with it and the API origin, adds the icon and thumbnail, and submits for review. The live web app is `https://appcrest.bugbittle.com` (confirmed 20 Dec 2026).

**Supabase needs two migrations from branch `feat/plugin-auth`:** `20261204000000_plugin_tokens.sql` and `20261205000000_staged_images.sql`. The second needs Postgres 15 or later.

## Steps

| # | Repo | Step | Status | Where |
|---|---|---|---|---|
| 1 | backend | Migration + `core/pluginAuth.ts` (pairing start/approve/poll, token hash check, revoke) + tests | ✅ Done 2026-12-04 | branch `feat/plugin-auth`, commits `bb90b89` (code), `c804833` (docs). Not pushed |
| 2 | backend | Wire plugin auth into `app.ts`: route allowlist, live role and app access check, `GET /plugin/context`, pair and token routes, audit | ✅ Done 2026-12-04 | branch `feat/plugin-auth`, commit `32f3ff7`. Not pushed |
| 3 | backend | Staged uploads + `replace-slot` + cron cleanup of staged rows | ✅ Done 2026-12-04 | branch `feat/plugin-auth`, commit `a1dba4c`. Not pushed |
| 4 | backend | `/connect-figma` page, Settings → Connected plugins, docs + SRS FR-39 + Privacy text | ✅ Done 2026-12-04 | branch `feat/plugin-auth`, commit `a0f4b93`. Not pushed. Not checked in a browser yet |
| 5 | backend | Move the size matcher to `src/lib/slots.ts`, add the name parser, `/figma-plugin` page shell (Connect, app and language picker) | ✅ Done 2026-12-04 | branch `feat/plugin-auth`, commit `320ea33`. Not pushed. The page can't be tried end to end until step 6 |
| 6 | plugin | Manifest, sandbox, shim, protocol; selection + export + token storage | ✅ Built 2026-12-04, not yet tried in Figma | branch `feat/step6-plugin` (this repo), commit `fb65f8c`. Not pushed |
| 7 | both | Quick send end to end | ✅ Built 2026-12-05, not yet tried in Figma | backend branch `feat/plugin-quick-send` (from `feat/plugin-auth`), commit `7a0d79f`; plugin branch `feat/step7-quick-send` (from `feat/step6-plugin`). Not pushed |
| 8 | both | Generate, Copy to all languages, Add missing languages | ✅ Built 2026-12-05, not yet tried in Figma | backend branch `feat/plugin-generate` (from `feat/plugin-quick-send`); plugin branch `feat/step8-generate` (from `feat/step7-quick-send`). Not pushed |
| 9 | both | Sync with skip-unchanged | ✅ Built 2026-12-05, not yet tried in Figma | backend branch `feat/plugin-sync` (from `feat/plugin-generate`); plugin branch `feat/step9-sync` (from `feat/step8-generate`). Not pushed |
| 10 | plugin | Community listing, review submission | ⏳ Ready for the owner (20 Dec 2026) | `docs/RELEASE.md`: checklist, release build command, listing text. Release builds default to `https://appcrest.bugbittle.com`. Left: try it in Figma, get `PLUGIN_ID`, images, submit |
| UX | both | "Send as" slot picker in Quick send; Make sizes from selection | ✅ Built 2026-12-07, not yet tried in Figma | backend PR 92 (branch `claude/project-thread-2wnprq`); plugin branch `claude/project-thread-2wnprq` (`src/makeSizes.ts`), local commit |

## Decisions (these override the spec)

| Date | Decision | Why / effect |
|---|---|---|
| 2026-12-04 | **One plugin token covers all of the person's teams**, not one team as the spec says | The user chose it. `plugin_tokens` has no `team_id`. The plugin shows a team picker and sends `X-Workspace`. Every request re-checks the person's current role (editor or higher) and app access in that team. The approve page picks no team. `plugin.pair` and `plugin.revoke` are audited in the person's **personal** team |
| 2026-12-04 | Build the backend first (steps 1–3), then the plugin | The plugin has nothing to connect to until the routes exist |
| 2026-12-04 | The plugin UI is a hosted web app page (`/figma-plugin`), as in the spec | It reuses the web app's image code and can be fixed without republishing. Risk: Figma Community review of a fully remote UI is unverified |
| 2026-12-04 | Git: a branch per step, local commits only; the user pushes and opens PRs | |
| 2026-12-04 | Uploads go through the `api` Edge Function, never straight to Supabase Storage | Storage and tables deny browser access (backend invariant 5). The function checks size, format, slot limits, role and app access, and records `sha256` |
| 2026-12-04 | Plugin calls need **editor** in the `X-Workspace` team, except `GET /plugin/context` (viewer), which reports `canUpload` per team so the picker can grey out viewer teams | A viewer can still connect and see their teams |
| 2026-12-04 | Add `DELETE /plugin/token` (not in the spec): the plugin's Disconnect revokes its own token on the server | Forgetting the token locally isn't enough if a copy exists |
| 2026-12-04 | `/connect-figma` can't be framed (`X-Frame-Options: DENY`, `frame-ancestors 'none'`) | Prevents clickjacking of Approve. `/figma-plugin` must stay frameable |
| 2026-12-04 | Play tablet slots come only from a name or tag, never from size | The server accepts the same sizes for phone and tablet screenshots (320 to 3,840 px). The spec's "1,080 to 7,680" is only Google's recommendation |
| 2026-12-04 | `manifest.json` is written by `scripts/build.mjs`. The dev manifest has `allowedDomains ["none"]` plus `devAllowedDomains` (localhost:3000, :8080, ws://localhost:3000). `npm run build:prod` writes `release/` with the real domains from `WEB_ORIGIN` and `API_ORIGIN` | The production web app domain isn't decided yet. Release builds stop if the domains or `PLUGIN_ID` are missing or not https |
| 2026-12-04 | The sandbox answers only messages whose origin is `WEB_ORIGIN`, and `openExternal` opens only `WEB_ORIGIN` pages | Another page loaded in the window can't read the token or export frames |
| 2026-12-05 | Quick send takes its store from the apps picked (iOS, Android or both), not a separate store switch | The app picker already holds one iOS and one Android app at most |
| 2026-12-05 | A frame's tag counts only for the app it names. A tag or name for another language makes the frame red, not re-labelled | Sending German frames as English drafts by mistake is worse than a red line |
| 2026-12-05 | Order can be changed by dragging, or with ‹ › buttons for keyboard users | The spec only says dragging |
| 2026-12-05 | ~~"Remember these" doesn't tag a frame that went to both stores~~ Replaced in step 9: a frame keeps **one tag per app** (protocol 3, a JSON array) | Sync can then re-send a frame to both stores |
| 2026-12-05 | Generate makes frames at the store's **exact pixel size**, not at 1/3 or 1/2 for a 3x or 2x export | A 360×640 frame is also a valid Play size at 1x, so Quick send and Sync would upload it small |
| 2026-12-05 | One AppCrest page per set of apps. Generate refuses a second page; you delete the page to start over | The page is found by shared plugin data, whatever it's called |
| 2026-12-05 | iPad isn't ticked by default | The API doesn't say whether the app supports iPad |
| 2026-12-05 | Copy to all languages runs a dry run first, then offers "Replace all", "Only fill the empty ones" or Cancel | The spec says to ask before overwriting |
| 2026-12-05 | Protocol version 2 | New requests: `scaffold`, `generate`, `addLanguages`, `copyToAll` |
| 2026-12-05 | Sync works on demand (a "Check for changes" button) and only for the ticked languages. Every changed slot is ticked, and you can untick some before uploading | Exporting and hashing a large file takes time, so it shouldn't run on every open |
| 2026-12-05 | A slot counts as unchanged only when the hashes match **in order** | A reordered slot is a different listing |
| 2026-12-07 | Make sizes puts copies **below the source on the same page** and never switches page | The owner chose it. Today's Generate jumps to a new page, which looked like the file was cleared |
| 2026-12-07 | Quick send's "Send as" pick beats tag, name and size; "Remember these" is on by default | Play phone and tablet accept the same sizes, so only a pick (or a hand-written name) can make a tablet screenshot |
| 2026-12-07 | Generate no longer switches to the new page; an "Open the page" button (`openScaffold`, also added to protocol 3) does | The jump looked like the file had been cleared |
| 2026-12-07 | `makeSizes` was added to protocol 3 without a bump | An older plugin answers "Unknown request" instead of refusing every message |
| 2026-12-04 | Add a `POST /plugin/pair/describe` route (not in the spec) | The approve page shows the plugin's label and expiry before the person clicks Approve |
| 2026-12-07 | Product renamed from Simple ASO to AppCrest: plugin name, UI text, page names and docs | Kept on purpose: the plugin `id` (`simple-aso-dev`, or the id Figma assigned), the tag namespace `simpleaso` (renaming it would orphan every tagged frame), the package and repository names. Pages made before the rename keep their old name; they are found by shared plugin data, so they still work |

## Step 1 details (for reference)

- Tables: `plugin_pairings` (`code_hash`, `secret_hash`, `label`, `status` pending/approved/used, `user_id`, `expires_at`) and `plugin_tokens` (`token_hash`, `user_id`, `label`, `last_used_at`, `revoked_at`). Only hashes are stored.
- The code is 8 characters, shown as `ABCD-2345`, from an alphabet without 0/O/1/I. The code and secret expire after 10 minutes. The token is `sap_` plus 43 base64url characters and is handed out once.
- Caps: 1,000 pending pairings across everyone (429 `RATE_LIMITED`) and 25 tokens per person (409 `TOO_MANY_TOKENS`).
- Error codes: 404 `PAIRING_NOT_FOUND` (approve or describe), 410 `PAIRING_EXPIRED` (poll), 401 `unauthenticated` (any bad token, always the same answer).
- Tests: `backend/test/pluginAuth.test.ts`, the plugin cases in `repo.contract.test.ts` (memory and Postgres), and `schema.test.ts`. Full suite on 2026-12-04: 326 backend and 120 web tests passing.

## Step 2 details (for reference)

- Plugin allowlist (`core/pluginAccess.ts`): `GET /plugin/context`, `POST /asc/images/groups`, `GET /apps/:appId/images`, `POST /apps/:appId/images`. Anything else is 403 `forbidden_plugin`.
- A `sap_` bearer is checked before the Supabase JWT, even with `LOCAL_DEV=1`, so the dev plugin can pair against the local server.
- `GET /plugin/context` returns `{ email, label, teams: [{ workspaceId, name, role, personal, canUpload }], workspaceId, role, canUpload, apps: [{ id, store, displayName, packageOrBundleId, iconUrl, languages }] }`. `languages` is the union of draft and live locales. There is no "primary language" field yet: Generate's default base language needs one, or it picks `en-US` or the first language.
- Tests: `backend/test/pluginRoutes.test.ts` (HTTP, Postgres via PGlite). Full suite: 332 backend and 120 web tests passing.
- Docs updated: backend `docs/API.md`, `ARCHITECTURE.md`, `FIGMA_PLUGIN.md`, and the Postman "Figma plugin" folder (copied to `docs/postman/` here too, so keep both in sync).

## Step 3 details (for reference)

- Sending a slot: pick an `importId` (uuid), upload each frame with `?staged=<importId>&figmaFile=&nodeId=`, then `POST /apps/:appId/images/replace-slot { locale, type, group?, importId, ids }` with the ids in display order. It's all or nothing: 409 `STAGED_NOT_FOUND` if any id isn't a staged image of that import and slot. If an upload fails, don't call replace-slot; the slot keeps its old drafts.
- Staged rows are hidden from `GET /apps/:appId/images`, diffs and pushes, and don't count toward the slot limit (only inside their own import). `/cron/sync` deletes them after 24 hours.
- Images now carry `source: { figmaFile, nodeId }` when sent by the plugin.
- The server's `sha256` is the hash of the stored bytes, after the browser's `prepareImage` flatten. Sync must hash the same bytes it would upload.
- Tests: `backend/test/stagedImages.test.ts`, the contract cases, and the last test in `pluginRoutes.test.ts`. Full suite: 342 backend and 120 web tests passing.

## Step 4 details (for reference)

- `/connect-figma?code=…` (`src/app/connect-figma/page.tsx`) sits outside the app shell on purpose. A signed-out visitor's code is kept in `localStorage` for 10 minutes (`src/lib/connectFigma.ts`), and the login page's redirects return them there after sign-in.
- Settings → Security → Connected plugins: `src/components/settings/ConnectedPlugins.tsx`.
- Images show "· from Figma" when they have a `source`. The Privacy Policy describes what the plugin stores.
- Verified: typecheck, 122 web and 342 backend tests, `next build`. **Not checked in a browser yet.** The owner should try the approve page and Disconnect with `LOCAL_DEV=1`.

## Step 5 details (for reference)

- Shared logic in the backend's `src/lib/`:
  - `slots.ts`: placements by size, Play rules, `slotMax`, `pickScale`, the 9:16 warning
  - `frameName.ts`: `parseFrameName` and `frameName`
  - `figmaProtocol.ts` and `figmaBridge.ts`: the page ↔ sandbox messages
  - `pluginApi.ts`
- Protocol transport (Figma docs, read 2026-12-04):
  - The page sends `parent.postMessage({ pluginMessage, pluginId }, 'https://www.figma.com')`.
  - The sandbox sends `figma.ui.postMessage(msg, { origin })`.
  - The page reads `event.data.pluginMessage`, only from `window.parent`.
- `figma.fileKey` is only available to private plugins, so `hello.fileKey` may be null.
- Verified: 133 web and 343 backend tests pass, typecheck is clean, and `/figma-plugin` and `/connect-figma` return 200 on the dev server, with framing headers on `/connect-figma`.

## Step 6 details (for reference)

- Files: `src/code.ts` (entry), `src/sandbox.ts` (every request in `Requests` plus `selection` events), `src/protocol.ts` (copy of the backend file; `npm run check:protocol` compares them), `scripts/build.mjs`, `test/sandbox.test.ts`.
- Checked against `@figma/plugin-typings`: `figma.ui.postMessage(msg, { origin })`, `onmessage(msg, { origin })`, and `findAllWithCriteria({ sharedPluginData })`. The manifest fields were checked against Figma's manifest docs (2026-12-04). `api` is `1.0.0`, the only version the docs show.
- Behavior:
  - The token is stored under `clientStorage` key `token`. Only a `sap_` + 43-character token is accepted.
  - `export` finds every node first, so a missing frame fails before anything is sent. It then exports PNGs one at a time (scale > 0 and ≤ 4, at most 500 nodes), sending `exported` and then `progress` for each one.
  - `findTagged` calls `loadAllPagesAsync` and returns only tags for the listed `appIds`.
  - Only FRAME, COMPONENT and INSTANCE nodes count as frames.
- Verified: typecheck, 13 unit tests, dev and release builds. **Not run in Figma yet.** The owner checks: Import from manifest, run with the backend's dev servers up, then Connect, approve, and see the apps listed.
- If Figma refuses `id: "simple-aso-dev"` on import, create a new plugin in Figma to get an id and build with `PLUGIN_ID=<id>`.

## Step 7 details (for reference)

- Backend repo:
  - `src/lib/quickSend.ts` (plan: slot by tag, then name, then size; red and yellow checks; canvas order) and `src/lib/quickSendRun.ts` (export once, flatten, staged upload, `replace-slot` per slot, tags). Tests: `src/lib/quickSend.test.ts`.
  - `figmaBridge.stream()`: request events restart the timeout, so long exports don't fail.
  - `pluginApi.uploadStaged` and `replaceSlot`.
  - The tab: `src/components/figma/QuickSend.tsx`, with thumbnails exported at 72 px.
  - No new routes, so API.md and Postman are unchanged. SRS FR-39 and `FIGMA_PLUGIN.md` are updated.
- Plugin repo: a selected section or group stands for the frames inside it (not frames nested inside frames).
- Verified: 145 web, 343 backend and 14 plugin tests; typecheck in both repos; `next build`. **Not run in Figma yet.**
- Owner check in Figma, with the backend's dev servers up:
  1. Select an iPhone-sized frame (for example 440×956) and a 1024×500 frame.
  2. Pick one iOS and one Android app, then open Quick send. You should see App Store screenshots, Play phone screenshots (yellow, not 9:16) and the feature graphic.
  3. Send, then check the drafts in the web app.
  4. Send again with a frame renamed `android/phone/xx-XX/01`. It should be red.
- If the App Store sizes fail to load, `POST /asc/images/groups` needs the app's store connection, which the local dev server may not have. Try a Play-only app first.

## Step 8 details (for reference)

- Backend repo:
  - `src/lib/generatePlan.ts` (slot options, sections per language, request) with tests in `generatePlan.test.ts`. One test checks that generated frames map back to the same slot at 1x through Quick send.
  - `src/components/figma/Generate.tsx`, plus `useAscGroups.ts`, which it shares with Quick send.
  - Protocol v2 in `figmaProtocol.ts`. `FIGMA_PLUGIN.md` and SRS FR-39 are updated. No new API routes.
- Plugin repo:
  - `src/scaffold.ts` (generate, add languages, copy to all, find the page) with tests in `test/scaffold.test.ts`. One test builds a 33-language scaffold.
  - `src/protocol.ts` is copied from the backend.
- Verified: 151 web, 343 backend and 20 plugin tests; typecheck in both repos; `next build`. **Not run in Figma yet.**
- Owner check in Figma:
  1. Pick an app with several languages. In Generate, keep the defaults and click Generate. You should get one new page with a section per language.
  2. Draw something in the base frames, then use Copy to all languages.
  3. Edit one German frame, then copy again. It should ask before replacing.
  4. Add a language to the app in the web app, reopen the plugin, and use Add missing languages.
  5. Select a section and use Quick send. Every frame should match at 1x.
- Unverified in Figma: whether a clone keeps its position when it's moved into another frame (`appendChild`). If copied designs land in the wrong place, set each clone's `x` and `y` from its source.

## Step 9 details (for reference)

- Backend repo:
  - `src/lib/syncRun.ts` (`checkSync`, `sendChanged`, `sha256Hex`) with tests in `syncRun.test.ts`.
  - `quickSendRun.ts` is split into `exportAll` and `sendSlot`, which Sync reuses.
  - `planQuickSend` has a `tagsOnly` option.
  - `src/components/figma/Sync.tsx`, plus `pluginDeps.ts`, which it shares with Quick send.
  - `ImageRec.sha256` added to the type (the server already returned it).
  - Protocol 3. SRS FR-39 and `FIGMA_PLUGIN.md` are updated. No new routes.
- Plugin repo: `src/tags.ts` (read, write and parse tags; still reads a single old tag). `tag` now replaces only that app's tag, and `findTagged` returns only the asked apps' tags.
- Verified: 157 web, 343 backend and 21 plugin tests; typecheck in both repos; `next build`. **Not run in Figma yet.**
- Owner check in Figma:
  1. After Generate or a Quick send with "Remember these", open Sync and click Check for changes.
  2. The first time, every slot shows as changed.
  3. Upload, then check again. Every slot should now show as unchanged. If not, the export or the JPEG encoding isn't byte-for-byte stable (see Open questions): still correct, just slower.
  4. Change one frame and check again. Only its slot should be listed.

## Already known about the backend

- `app_images.sha256` already exists and is returned by `GET /apps/:appId/images`, so Sync's skip-unchanged needs no new hash field.
- An App Store upload also needs `group` (the placement group key from `POST /asc/images/groups`). The Postman example only shows `locale` and `type`.
- Image types for Play: `phoneScreenshots`, `sevenInchScreenshots`, `tenInchScreenshots`, `featureGraphic`. For Apple: placement types such as `APP_SCREENSHOT` and `PRODUCT_PAGE_HEADER_ASSET`, from reference data.

## Open questions

- ~~The App Store universal (hero) asset's placement type name~~ Answered 2026-12-20: there is no such placement type. Apple's "Discovering asset specifications" says universal is a property of an image specification (`universalAsset: true`), which then fits several placement types at once (`compatiblePlacementTypes`). The hero image is `PRODUCT_PAGE_HEADER_ASSET`. `ios/universal` frames still work: with no name match, Quick send falls back to every non-screenshot group and picks by size. Placing one universal file into each compatible type is a possible later improvement.
- Does `allowedDomains: ["none"]` with `devAllowedDomains` let the dev plugin window navigate to localhost? The docs don't say whether navigation counts as network access. If the window stays blank, add the localhost origins to `allowedDomains` in the dev manifest. Figma then requires `reasoning`, which is already set.

- ~~With "both stores" and one picked language, how does one language map to Apple and Play codes?~~ Answered 2026-12-20: already handled. Quick send converts the picked code per store with `storeLocale` (backend `core/storeLocales.ts`): zh-CN goes to Play as zh-CN and to Apple as zh-Hans, zh-TW as zh-TW and zh-Hant, he as iw-IL and he, es-419 as es-419 and es-MX.
- Does Figma Community review accept a plugin whose whole UI is remote? Partly answered 2026-12-20: Figma's "Creating UI" docs describe this pattern ("Non-null origin iframes": `showUI` then a `window.location.href` redirect) and ask for a specific `pluginId` and `https://www.figma.com` as the `postMessage` target, which `/figma-plugin` already does. Neither that page nor the publishing guide says anything about review, so only the review itself answers it. The fallback is in the spec.
- Does the same frame always export to the same bytes, and is the browser's JPEG encoding of them deterministic? If not, Sync sees every slot as changed: slower, but still correct. Step 9's owner check answers this.
- Does the Edge Function accept a 20 MB upload (the 5244×2950 universal asset)? Partly answered 2026-12-20: our `POST /apps/:appId/images` route accepts up to 20 MB. Supabase's Edge Functions limits page lists 256 MB of memory, 2 s of CPU per request and a 150 s (Free) or 400 s (Pro) wall clock, and no request body limit. Frames export as PNG (`sandbox.ts`), so a busy 5244×2950 design could pass 20 MB. Check it with a real file in the Figma test.
