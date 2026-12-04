// Checks that src/protocol.ts is the same as the backend's src/lib/figmaProtocol.ts (they must stay in sync).
// BACKEND_DIR overrides where the backend repo is (default: ../uploading_to google_asc).
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const backend = resolve(process.env.BACKEND_DIR || '../uploading_to google_asc', 'src/lib/figmaProtocol.ts');
if (!existsSync(backend)) { console.log(`Skipped: ${backend} not found.`); process.exit(0); }
if (readFileSync(backend, 'utf8') !== readFileSync('src/protocol.ts', 'utf8')) {
  console.error(`src/protocol.ts differs from ${backend}. Copy the backend file over it (and bump PROTOCOL_VERSION there if a message changed).`);
  process.exit(1);
}
console.log('src/protocol.ts matches the backend.');
