# Simple ASO Figma plugin — spec

Dec 3, 2026 · @Mhammad Talha

> **Decisions since this spec (2026-12-04):** a plugin token covers **all** of the person's teams, not one team. See `docs/PROGRESS.md`, which overrides this spec where they differ and tracks build status.

## Goal

A Figma plugin that puts store screenshots designed in Figma into a Simple ASO app as **drafts**, for every language, in one action. The plugin and the web app are connected: users pick their team, app and languages inside the plugin. It works on Figma's free plan because it exports locally (`exportAsync`) and never calls Figma's rate-limited REST API.

**Non-goals**

- The plugin never writes to Google Play or App Store Connect. Pushing stays in the web app behind the existing diff, confirm and snapshot steps (AGENTS.md invariant 1).
- No Figma REST API, OAuth app or Figma token.
- No app previews (video), icons or event cards in the first version. iPhone Duo screenshots come later (see Store rules).

## User flows

The plugin has a Connect step and three tabs: **Generate**, **Quick send** and **Sync**. Every import ends as drafts in Simple ASO, and the user pushes from the web app.

**Connect (once per Figma account)**

1. The user opens the plugin and clicks Connect. The plugin shows a short code and opens Simple ASO in the browser.
2. On Simple ASO (signed in), the user sees the same code, picks the team and clicks Approve.
3. The plugin receives an upload-only plugin token and keeps it in `figma.clientStorage`. The user can revoke it from Settings in the web app.

**Pick app and languages (every session)**

- The plugin lists the team's apps with their icons. The user picks one, or one iOS app plus one Android app for the same product.
- Languages come from the app's drafts and live listings. The user ticks the ones to work on (default: all).

**Generate (scaffold)**

1. The user picks slots. Required slots are pre-ticked, optional ones are off, and the slot list comes from Apple's live reference data and Google's rules (see Store rules).
2. The user sets a count per slot (default 5) and a base language (default the app's primary language).
3. Generate creates one page named `Simple ASO · <app name>`. It has one section per language, and inside each section one row per slot of correctly sized, correctly named, tagged frames.
4. **Copy to all languages** clones the base language's frame contents into the same frames of every other language. It asks before it overwrites a frame that already has content.
5. **Add missing languages** creates sections only for languages added to the app since the last Generate.

**Quick send (select and send)**

1. The user selects frames, groups or sections on the canvas.
2. The user picks one language and a store: iOS, Android or both.
3. The plugin detects each frame's slot from its size and shows thumbnails grouped by slot. Order defaults to the canvas layout (left to right, then top to bottom) and can be changed by dragging.
4. Send replaces that language's drafts in each slot shown. Frames that fit no slot show in red with the reason and are left out.
5. An optional **Remember these** box tags the frames so Sync picks them up next time.

**Sync (re-send everything tagged)**

1. The plugin finds every tagged frame in the file, exports it and computes a SHA-256 hash.
2. It compares the hashes with the app's current drafts and lists the changed slots per language.
3. Upload replaces only the changed slots. Unchanged slots are skipped, and slots that aren't tagged are never touched.

## Schema, tags and slot detection

A frame's slot comes from its **hidden tag** first, its **name** second and its **size** last. Users of Generate never type a name. The schema only matters for people who name frames by hand.

**Frame name: `platform/device/locale/position`**

| Slot | Example name |
| --- | --- |
| iPhone screenshots | `ios/iphone/de-DE/01` |
| iPad screenshots | `ios/ipad/de-DE/01` |
| App Store product page header | `ios/header/de-DE` |
| App Store search results image | `ios/search/de-DE` |
| App Store universal (hero) asset | `ios/universal/de-DE` |
| Android phone | `android/phone/de-DE/01` |
| Android 7" tablet | `android/tablet7/de-DE/01` |
| Android 10" tablet | `android/tablet10/de-DE/01` |
| Play feature graphic | `android/feature/de-DE` |
| iPhone Duo (later) | `ios/iphone-duo/de-DE/01` |

- Case is ignored and spaces around `/` are allowed.
- The locale is the store's own code, e.g. Apple `zh-Hans` and Play `zh-CN`. A code that isn't one of the app's languages is flagged.
- Position `01` to `10` sets the order (Play allows 8 per slot).
- `iphone` and `ipad` don't name a size: the exact Apple display class comes from the frame's pixels.

**Hidden tag**

Generate and "Remember these" write `setSharedPluginData('simpleaso', 'slot', …)` on each frame, holding `{ appId, store, type, group, locale, position }`. The data is shared (not private) so it survives the switch from the development plugin ID to the published one. Renaming a tagged frame changes nothing.

**Size to slot**

- The plugin tries export scales 1, 2 and 3 and accepts the first one where the frame's pixel size matches a slot. A 440×956 frame at 3x gives 1320×2868, which is iPhone 6.9".
- Apple slots are matched against the live placement list. An exact size wins over a range, which is the same rule the ZIP import uses today (FR-35); that matcher moves to a shared module.
- Google: phone screenshots are 320 to 3,840 px per side with the long side at most 2.3x the short side. Tablets are 1,080 to 7,680 px. The feature graphic is exactly 1024×500.
- A frame that fits several slots (e.g. an iPhone frame for both stores) is sent to each store the user picked.

**Validation shown in the plugin before anything is uploaded**

| Check | Result |
| --- | --- |
| Size fits no slot of the chosen store | Red, left out |
| More frames than the slot allows (10 Apple, 8 Play) | Red on the extras |
| Locale not in the app | Red, with an "add language in Simple ASO" hint |
| Android screenshot not 9:16 (e.g. sent from an iPhone frame) | Yellow: uploads, but may miss Play's large-format promotions |
| Duplicate position in one slot | Red on both |

## Store rules used

Generate pre-ticks the slots each store requires today. Apple's list is read live from its reference data at run time, so this table is the expected result, not hard-coded values.

| Store | Slot | Pre-ticked? | Size | Count |
| --- | --- | --- | --- | --- |
| Apple | iPhone, Dynamic Island medium display | Yes (required) | 1179×2556 or 1206×2622 | 1–10 |
| Apple | iPad 13" | Yes if the app supports iPad (required then) | 2064×2752 or 2048×2732 | 1–10 |
| Apple | iPhone Dynamic Island large, Face ID large, others | No (optional, Apple scales) | From reference data | 1–10 |
| Apple | Product page header | No (optional) | 3840×1646 (21:9), PNG only | 1 |
| Apple | Search results image | No (optional) | 1920×1280 to 3840×2560 (3:2), JPEG or PNG | 1 |
| Apple | Universal (hero) asset | No (optional) | 5244×2950 (16:9), PNG only | 1 |
| Apple | iPhone Duo | Later phase. Optional now, required from April 2027 for apps built with the iOS 27.1 SDK or later | From reference data | 1–10 |
| Google | Phone screenshots | Yes (at least 2 screenshots across device types needed) | 1080×1920 (9:16) generated | 2–8 |
| Google | Feature graphic | Yes (required) | 1024×500 | 1 |
| Google | 7" and 10" tablet | No | 1080×1920 or larger, 9:16 or 16:9 | up to 8 |

The three Apple creative assets already work in the web app (FR-25b): one image per placement, no transparency, and the sizes and formats are read from Apple's reference data, never hard-coded. For PNG-only placements the page saves an opaque RGB PNG with the existing `pngEncode`, the same as the web app does. A 5244×2950 PNG can come close to the 20 MB upload limit, and whether the Edge Function accepts that size is still unverified (see SRS FR-25b).

Both stores reject transparency. The plugin exports PNG, and the hosted UI runs the existing `prepareImage` flatten step, so the server checks stay as they are.

Sources: [Apple screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications), [Google Play preview assets](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en), both read 2026-12-03.

## Backend changes (needs your approval: touches auth)

The plugin authenticates with a **plugin token** issued through a code-pairing flow. The token ~~is scoped to one team~~ acts for the person in any of their teams (decision 2026-12-04; each request names the team with `X-Workspace`), can only read app info and write image drafts, and can be revoked. Supabase sign-in never happens inside Figma.

**Pairing flow**

1. `POST /plugin/pair/start` (no auth) returns `{ pairSecret, code, expiresAt }`. The code is 8 characters and both values expire after 10 minutes. Only hashes are stored.
2. The plugin opens `<web app>/connect-figma?code=XXXX-XXXX`. The signed-in user checks that the code matches, picks a team and approves: `POST /plugin/pair/approve { code, workspaceId }` (Supabase auth, editor role or higher).
3. The plugin polls `POST /plugin/pair/poll { pairSecret }` every 2 seconds. Once approved, it receives the token **once**, and the pairing row is used up.
4. The token is `sap_` plus 32 random bytes. Only its SHA-256 is stored. It is sent as `Authorization: Bearer sap_…`.

**What a plugin token can do**

- Every request re-checks the token owner's **current** role in the team (editor or higher) and per-app access (FR-29). Leaving the team or losing access stops the token without a separate revoke.
- Allowed routes only: `GET /plugin/context` (new: team name, apps, languages per app), `POST /asc/images/groups`, `GET /apps/:appId/images`, `POST /apps/:appId/images` (staged), and the new `POST /apps/:appId/images/replace-slot`. Everything else returns 403.
- Audit log entries `plugin.pair`, `plugin.import`, `plugin.revoke` with the token label, never the token.

**Replace a slot atomically**

Today an upload past the slot limit is refused, so replace can't be built from delete plus add without leaving a slot half-empty when something fails. New flow:

1. Each image is uploaded with `?staged=<importId>`. Staged rows don't count toward slot limits and aren't shown in the web app.
2. `POST /apps/:appId/images/replace-slot { locale, type, group, importId, ids }` swaps the slot's drafts for the staged ones in one transaction, in the given order, then deletes the old files.
3. Staged rows older than 24 hours are cleaned up by the existing cron.

**CORS**

The plugin UI is a page of the web app (see Plugin architecture), so requests come from the existing `ALLOWED_ORIGIN` and CORS doesn't change.

**Data model** (one migration, row level security on, no grants, per AGENTS.md invariant 5)

| Table or column | Fields |
| --- | --- |
| `plugin_pairings` | id, code\_hash, secret\_hash, uid, team\_id, status, expires\_at, created\_at |
| `plugin_tokens` | id, token\_hash, uid, team\_id, label (e.g. "Figma · MacBook"), created\_at, last\_used\_at, revoked\_at |
| `images.staged_import` | nullable uuid |
| `images.source` | nullable json `{ figmaFile, nodeId }`, shown as "from Figma" in the web app |

**Web app**

- `/connect-figma` approval page.
- Settings → Connected plugins: list, last used, Revoke.
- Docs (`API.md`, `DATA_MODEL.md`, `ARCHITECTURE.md`), an SRS entry (FR-39) and a Privacy page update, all in the same changes.

## Plugin architecture (new repo)

The plugin lives in **its own new repo**. It holds the Figma sandbox code, which does all canvas work, and a tiny UI shim. The plugin's screens are a page of the web app, so they reuse its image code and can be fixed without re-publishing the plugin.

| Piece | Repo | Does |
| --- | --- | --- |
| `manifest.json` | plugin repo | name, id, `api`, `editorType: ["figma"]`, `documentAccess: "dynamic-page"`, `networkAccess.allowedDomains` = web app domain + Supabase functions domain (`devAllowedDomains` = localhost), with a `reasoning` line for review |
| `src/code.ts` (sandbox) | plugin repo | Reads selection, walks pages (`loadAllPagesAsync`), creates the page, sections and frames, clones for Copy to all languages, reads and writes shared plugin data, runs `exportAsync` (PNG, SCALE 1–3), stores the token in `figma.clientStorage` |
| `ui.html` shim | plugin repo | Redirects the iframe to `<web app>/figma-plugin` and relays `postMessage` both ways |
| `/figma-plugin` page | store\_meta\_update\_web | All screens (Connect, app and languages, Generate, Quick send, Sync), API calls with the plugin token, `prepareImage` flatten, SHA-256 hashing, upload with progress (3 at a time) |
| Shared logic | store\_meta\_update\_web `src/lib/` | Name parser, size-to-slot matcher (moved out of the ZIP import), Android slot rules |

**Message protocol between sandbox and page** (typed in both repos; keep one copy as `protocol.ts` and copy it on change)

- page → sandbox: `getSelection`, `generate { slots, locales, counts, appId }`, `copyToAll { baseLocale }`, `findTagged`, `export { nodeIds, scale }`, `tag { nodeId, slot }`, `token.get`, `token.set`, `token.clear`
- sandbox → page: `selection { frames: [{ id, name, w, h, x, y, tag? }] }`, `exported { nodeId, bytes }` (streamed one by one), `progress`, `error`

**Build:** TypeScript and esbuild to `dist/code.js`. No framework in the sandbox.

**Publishing:** Phase 1 runs as a development plugin (desktop app, Import from manifest). For the public launch: Figma desktop app, 2FA on the publisher account, Community review (no fixed timeline, so submit a couple of weeks before the web app launch), plus a privacy note and screenshots for the listing. [Figma: publish plugins](https://help.figma.com/hc/en-us/articles/360042293394)

## Build order for Claude Code

Build order across the two repos. Each step is one PR, and the web app keeps working after every step. Give Claude Code this doc plus the step number.

| # | Repo | Step | Done when |
| --- | --- | --- | --- |
| 1 | store\_meta\_update\_web | Migration + `core/pluginAuth.ts`: pairing start, approve, poll, token hash check, revoke. Unit tests with a mocked repo | Tests pass. AGENTS.md says this needs your plan approval: this doc is that plan |
| 2 | store\_meta\_update\_web | Wire plugin auth into `app.ts`: route allowlist, live role and per-app access check, `GET /plugin/context`, audit entries | Tests for 403 on non-allowlisted routes and for a revoked token |
| 3 | store\_meta\_update\_web | Staged uploads + `replace-slot` + cron cleanup | Test: a failed swap leaves the old slot intact (invariant 6 spirit) |
| 4 | store\_meta\_update\_web | `/connect-figma` page, Settings → Connected plugins, docs + SRS FR-39 + Privacy text | Pair and revoke work locally with `LOCAL_DEV=1` |
| 5 | store\_meta\_update\_web | Move the size matcher to `src/lib/slots.ts`, add the name parser; build the `/figma-plugin` page shell (Connect, app and language picker) | Matcher and parser unit tests |
| 6 | plugin repo | Manifest, sandbox, shim, protocol; selection + export + token storage | Dev plugin connects to the local dev server |
| 7 | both | **Quick send** end to end | 6 English frames become 6 drafts in the right slot |
| 8 | both | **Generate**, Copy to all languages, Add missing languages | A 33-language scaffold builds on one page |
| 9 | both | **Sync** with skip-unchanged | The second Sync with no edits uploads nothing |
| 10 | plugin repo | Community listing, review submission | Approved before the web app launch |

**Where the new slots land:** the App Store header, search results and universal assets are included from step 7 onward. They are one image per language, so Quick send, Generate (optional slots) and Sync all cover them. iPhone Duo is a separate step after 10: add it as an optional slot once Apple's reference data lists it, before April 2027.

**Testing rules (from AGENTS.md):** the owner runs anything against the real database, deploys and live stores. Claude Code can use `LOCAL_DEV=1` and fake data. The plugin's `devAllowedDomains` points at `localhost` for steps 6–9.

## Open questions and risks

- **Hosted UI and Figma review (unverified):** Figma's own auth guide redirects the plugin iframe to the developer's server, so a hosted UI is a known pattern. Whether Community review accepts the whole UI being remote is unchecked. Fallback: bundle the page into the plugin repo and allow the `null` origin for plugin-token routes only.
- **Export determinism (unverified):** skip-unchanged assumes the same frame exports to the same bytes every time. If it doesn't, Sync re-uploads everything. That's slower but still correct.
- **File size:** 33 languages × about 16 frames is about 530 large frames. Fine for Figma on one page, but Copy to all languages may take a while, so it shows progress.
- **Free plan pages limit (unverified):** the Starter plan allows 3 design files; whether it also caps pages per file is unclear. Generate uses one page only.
- **Storage:** a full sync is about 530 images of roughly 1 MB each. Replaced files are deleted, but check the Supabase plan's storage cap.
- **Apple rule changes:** the required iPhone size has moved before. Slots are always read live, never hard-coded.
- ~~**One team per token:** a user in several teams connects once per team. Good enough for now?~~ Decided 2026-12-04: one token covers all of the person's teams.

Sources: [Figma exportAsync](https://developers.figma.com/docs/plugins/api/properties/nodes-exportasync), [Figma plugin auth guide](https://developers.figma.com/docs/plugins/oauth-with-plugins), [Figma REST rate limits](https://developers.figma.com/docs/rest-api/rate-limits), [Figma Starter plan](https://help.figma.com/hc/en-us/articles/13838684089751-Starter-plan-overview)
