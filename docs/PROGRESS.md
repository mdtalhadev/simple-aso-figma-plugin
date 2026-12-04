# Build progress

The current state of the Figma plugin build. Update it at the end of every step. "Backend" means the repo `../uploading_to google_asc`.

**Next action:** spec step 2. In backend `app.ts`, add the plugin routes, accept `sap_` tokens on allowlisted routes only, re-check the role in the `X-Workspace` team, add `GET /plugin/context` and audit entries, write the tests, and update `API.md` and the Postman collection. Work on the same backend branch `feat/plugin-auth`, or a new one if that branch was already merged.

## Steps

| # | Repo | Step | Status | Where |
|---|---|---|---|---|
| 1 | backend | Migration + `core/pluginAuth.ts` (pairing start/approve/poll, token hash check, revoke) + tests | ✅ Done 2026-12-04 | branch `feat/plugin-auth`, commits `bb90b89` (code), `c804833` (docs). Not pushed |
| 2 | backend | Wire plugin auth into `app.ts`: route allowlist, live role and app access check, `GET /plugin/context`, pair and token routes, audit | ⏳ Next | |
| 3 | backend | Staged uploads + `replace-slot` + cron cleanup of staged rows | ⏳ | |
| 4 | backend | `/connect-figma` page, Settings → Connected plugins, docs + SRS FR-39 + Privacy text | ⏳ | |
| 5 | backend | Move the size matcher to `src/lib/slots.ts`, add the name parser, `/figma-plugin` page shell (Connect, app and language picker) | ⏳ | |
| 6 | plugin | Manifest, sandbox, shim, protocol; selection + export + token storage | ⏳ | |
| 7 | both | Quick send end to end | ⏳ | |
| 8 | both | Generate, Copy to all languages, Add missing languages | ⏳ | |
| 9 | both | Sync with skip-unchanged | ⏳ | |
| 10 | plugin | Community listing, review submission | ⏳ | |

## Decisions (these override the spec)

| Date | Decision | Why / effect |
|---|---|---|
| 2026-12-04 | **One plugin token covers all of the person's teams**, not one team as the spec says | The user chose it. `plugin_tokens` has no `team_id`. The plugin shows a team picker and sends `X-Workspace`. Every request re-checks the person's current role (editor or higher) and app access in that team. The approve page picks no team. Audit `plugin.pair` and `plugin.revoke` have no single team (decide in step 2 where they are logged; the personal team is the likely choice) |
| 2026-12-04 | Build the backend first (steps 1–3), then the plugin | The plugin has nothing to connect to until the routes exist |
| 2026-12-04 | The plugin UI is a hosted web app page (`/figma-plugin`), as in the spec | It reuses the web app's image code and can be fixed without republishing. Risk: Figma Community review of a fully remote UI is unverified |
| 2026-12-04 | Git: a branch per step, local commits only; the user pushes and opens PRs | |
| 2026-12-04 | Uploads go through the `api` Edge Function, never straight to Supabase Storage | Storage and tables deny browser access (backend invariant 5). The function checks size, format, slot limits, role and app access, and records `sha256` |
| 2026-12-04 | Add a `POST /plugin/pair/describe` route (not in the spec) | The approve page shows the plugin's label and expiry before the person clicks Approve |

## Step 1 details (for reference)

- Tables: `plugin_pairings` (`code_hash`, `secret_hash`, `label`, `status` pending/approved/used, `user_id`, `expires_at`) and `plugin_tokens` (`token_hash`, `user_id`, `label`, `last_used_at`, `revoked_at`). Only hashes are stored.
- The code is 8 characters, shown as `ABCD-2345`, from an alphabet without 0/O/1/I. The code and secret expire after 10 minutes. The token is `sap_` plus 43 base64url characters and is handed out once.
- Caps: 1,000 pending pairings across everyone (429 `RATE_LIMITED`) and 25 tokens per person (409 `TOO_MANY_TOKENS`).
- Error codes: 404 `PAIRING_NOT_FOUND` (approve or describe), 410 `PAIRING_EXPIRED` (poll), 401 `unauthenticated` (any bad token, always the same answer).
- Tests: `backend/test/pluginAuth.test.ts`, the plugin cases in `repo.contract.test.ts` (memory and Postgres), and `schema.test.ts`. Full suite on 2026-12-04: 326 backend and 120 web tests passing.

## Already known about the backend

- `app_images.sha256` already exists and is returned by `GET /apps/:appId/images`, so Sync's skip-unchanged needs no new hash field.
- An App Store upload also needs `group` (the placement group key from `POST /asc/images/groups`). The Postman example only shows `locale` and `type`.
- Image types for Play: `phoneScreenshots`, `sevenInchScreenshots`, `tenInchScreenshots`, `featureGraphic`. For Apple: placement types such as `APP_SCREENSHOT` and `PRODUCT_PAGE_HEADER_ASSET`, from reference data.

## Open questions

- With "both stores" and one picked language, how does one language map to Apple and Play codes (`zh-Hans` vs `zh-CN`)? It could be answered by `/plugin/context`.
- Where are `plugin.pair` and `plugin.revoke` audited, now that a token has no team?
- Does Figma Community review accept a plugin whose whole UI is remote? (The fallback is in the spec.)
- Does the same frame always export to the same bytes? If not, Sync re-uploads everything: slower, but still correct.
- Does the Edge Function accept a 20 MB upload (the 5244×2950 universal asset)?
