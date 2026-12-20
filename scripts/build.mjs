// Builds the plugin: bundles src/code.ts and writes its manifest.
//   npm run build        dev: manifest.json + dist/code.js in the repo root (Figma desktop → Import plugin from manifest)
//   npm run watch        the same, rebuilding on change
//   npm run build:prod   release: release/manifest.json + release/dist/code.js, for publishing
// Settings (environment):
//   WEB_ORIGIN   the web app, which hosts /figma-plugin   (dev default http://localhost:3000; release default https://appcrest.bugbittle.com)
//   API_ORIGIN   the api Edge Function's origin           (dev default http://localhost:8080; required for --prod,
//                e.g. https://<project-ref>.supabase.co)
//   PLUGIN_ID    the id Figma assigned to the plugin       (dev default simple-aso-dev; required for --prod)
import * as esbuild from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const prod = process.argv.includes('--prod');
const watch = process.argv.includes('--watch');
const env = (k, dev) => process.env[k] || (prod ? fail(`${k} is required for a release build.`) : dev);
function fail(msg) { console.error(msg); process.exit(1); }
const origin = (k, v) => {
  if (!/^https?:\/\/[^/]+$/.test(v)) fail(`${k} must be an origin like https://example.com (no path, no trailing slash). Got: ${v}`);
  if (prod && !v.startsWith('https://')) fail(`${k} must use https for a release build.`);
  return v;
};

// The live web app (confirmed 20 Dec 2026). A release build uses it unless WEB_ORIGIN is set.
const LIVE_WEB = 'https://appcrest.bugbittle.com';
const WEB_ORIGIN = origin('WEB_ORIGIN', process.env.WEB_ORIGIN || (prod ? LIVE_WEB : 'http://localhost:3000'));
const API_ORIGIN = origin('API_ORIGIN', env('API_ORIGIN', 'http://localhost:8080'));
const PLUGIN_ID = env('PLUGIN_ID', 'simple-aso-dev');
const outDir = prod ? 'release' : '.';

const reasoning = 'The plugin window is the AppCrest web app page, which sends the frames you choose to your AppCrest account '
  + 'through its API. Nothing is sent anywhere else.';
// Docs (developers.figma.com/docs/plugins/manifest): devAllowedDomains is for local servers and only applies
// to development plugins; a release lists the real domains.
const networkAccess = prod
  ? { allowedDomains: [WEB_ORIGIN, API_ORIGIN], reasoning }
  : { allowedDomains: ['none'], devAllowedDomains: [WEB_ORIGIN, API_ORIGIN, WEB_ORIGIN.replace(/^http/, 'ws')], reasoning };

const manifest = {
  name: 'AppCrest',
  id: PLUGIN_ID,
  api: '1.0.0',
  main: 'dist/code.js',
  editorType: ['figma'],
  documentAccess: 'dynamic-page',
  networkAccess,
};

mkdirSync(join(outDir, 'dist'), { recursive: true });
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

const options = {
  entryPoints: ['src/code.ts'],
  bundle: true,
  outfile: join(outDir, 'dist/code.js'),
  target: 'es2017',
  format: 'iife',
  minify: prod,
  define: { WEB_ORIGIN: JSON.stringify(WEB_ORIGIN) },
  logLevel: 'info',
};
if (watch) await (await esbuild.context(options)).watch();
else await esbuild.build(options);
console.log(`${prod ? 'Release' : 'Dev'} build: ${join(outDir, 'manifest.json')}, web app ${WEB_ORIGIN}, API ${API_ORIGIN}`);
