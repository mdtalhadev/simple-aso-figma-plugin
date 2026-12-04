// Plugin entry point (built to dist/code.js). The window loads the hosted /figma-plugin page; sandbox.ts answers it.
import { createSandbox, PRODUCT_NAME, uiBootstrap, UI_SIZE } from './sandbox.ts';

declare const WEB_ORIGIN: string; // set at build time by scripts/build.mjs

figma.showUI(uiBootstrap(WEB_ORIGIN, figma.pluginId), { ...UI_SIZE, title: PRODUCT_NAME });

const sandbox = createSandbox(figma, WEB_ORIGIN);
figma.ui.onmessage = (msg, props) => { void sandbox.onMessage(msg, props); };
figma.on('selectionchange', sandbox.sendSelection);
figma.on('currentpagechange', sandbox.sendSelection);
