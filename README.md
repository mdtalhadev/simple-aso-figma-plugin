# AppCrest Figma plugin

> Formerly **Simple ASO**. The plugin id, the frame tag namespace `simpleaso`, and the package and repository names keep the old name on purpose (see `docs/PROGRESS.md`, 2026-12-07).

A Figma plugin that sends store screenshots designed in Figma to AppCrest as **image drafts**, for every language, in one action. Users review and push them to Google Play and the App Store from the AppCrest web app. The plugin itself never writes to a store.

- Spec: [docs/AppCrest Figma plugin — spec.md](docs/AppCrest%20Figma%20plugin%20—%20spec.md)
- Build status and decisions: [docs/PROGRESS.md](docs/PROGRESS.md)
- Backend side (in the web app repo): `docs/FIGMA_PLUGIN.md`
- Backend API (Postman): [docs/postman/](docs/postman/)

## Layout

| File | Does |
|---|---|
| `src/code.ts` | Entry point. Opens the plugin window on the hosted `/figma-plugin` page and wires up `sandbox.ts` |
| `src/sandbox.ts` | Answers the page's requests: token storage, selection, PNG export, tags, opening the approval page |
| `src/tags.ts` | A frame's hidden slot tags, one per app |
| `src/scaffold.ts` | Generate, Add missing languages, Copy to all languages: the AppCrest page and its language sections |
| `src/protocol.ts` | The message types. **A copy of the backend's `src/lib/figmaProtocol.ts`**: `npm run check:protocol` compares them |
| `scripts/build.mjs` | Bundles `dist/code.js` and writes `manifest.json` |
| `test/` | Unit tests with a fake `figma` object (`node --test`) |

## Run it locally (development plugin)

1. In the backend repo, start the API (`npm run dev -w backend`, port 8080, local dev mode) and the web app (`npm run dev`, port 3000).
2. Here: `npm install`, then `npm run build` (or `npm run watch`).
3. Figma **desktop app** → Plugins → Development → Import plugin from manifest → pick this folder's `manifest.json`.
4. Run it. The window loads `http://localhost:3000/figma-plugin`. Connect, approve in the browser, and the apps should be listed.

Other origins: `WEB_ORIGIN=… API_ORIGIN=… npm run build`.

## Release build

```
WEB_ORIGIN=https://<web app> API_ORIGIN=https://<project-ref>.supabase.co PLUGIN_ID=<id from Figma> npm run build:prod
```

This writes `release/manifest.json` and `release/dist/code.js` (git-ignored). Publish from that folder.

## Checks

`npm run typecheck`, `npm test`, `npm run check:protocol`.
