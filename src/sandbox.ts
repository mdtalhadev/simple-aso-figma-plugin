// The plugin sandbox's side of protocol.ts: answers the /figma-plugin page's requests and sends it events.
// `figma` is passed in (not read from the global) so this file can be unit-tested with a fake.
// Security: only messages from the web app's origin are answered, replies are posted only to that origin,
// openExternal only opens pages on that origin, and the token is never logged.

import {
  PROTOCOL_VERSION, TAG_KEY, TAG_NAMESPACE,
  type FrameInfo, type PluginEvent, type Reply, type Requests, type RequestType, type SlotTag,
} from './protocol.ts';
import { createMakeSizes } from './makeSizes.ts';
import { createScaffold } from './scaffold.ts';
import { parseTag, readTags, writeTags } from './tags.ts';

export { parseTag, readTags, writeTags };

export const PRODUCT_NAME = 'AppCrest';
export const UI_SIZE = { width: 560, height: 560 }; // the page asks for the size the person last chose right after it opens
export const TOKEN_KEY = 'token'; // figma.clientStorage key
export const MAX_EXPORT = 500; // nodes per export request
export const MAX_SCALE = 4;
const SIZE_LIMITS = { minW: 240, maxW: 1200, minH: 240, maxH: 1200 };
const TOKEN_RE = /^sap_[A-Za-z0-9_-]{43}$/;

type FrameLike = FrameNode | ComponentNode | InstanceNode;
export const FRAME_TYPES: FrameLike['type'][] = ['FRAME', 'COMPONENT', 'INSTANCE'];

// An error whose message is meant for the person using the plugin.
export class PluginError extends Error {}

// The UI shim: the plugin window immediately navigates to the hosted page, passing our plugin id.
export function uiBootstrap(webOrigin: string, pluginId: string | undefined): string {
  const url = `${webOrigin}/figma-plugin?pid=${encodeURIComponent(pluginId ?? '')}`;
  return `<p style="font:13px sans-serif;padding:16px">Loading ${PRODUCT_NAME}…</p>`
    + `<script>location.href=${JSON.stringify(url).replace(/</g, '\\u003c')}</script>`;
}

export function isFrameLike(n: BaseNode | null | undefined): n is FrameLike {
  return !!n && (FRAME_TYPES as string[]).includes(n.type);
}

const str = (x: unknown, max = 200): x is string => typeof x === 'string' && x.length > 0 && x.length <= max;

export function frameInfo(n: FrameLike): FrameInfo {
  const info: FrameInfo = {
    id: n.id, name: n.name,
    w: Math.round(n.width), h: Math.round(n.height),
    x: Math.round(n.absoluteTransform[0][2]), y: Math.round(n.absoluteTransform[1][2]),
  };
  const tags = readTags(n);
  if (tags.length) info.tags = tags;
  return info;
}

const clamp = (v: unknown, lo: number, hi: number) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new PluginError('Invalid size.');
  return Math.min(hi, Math.max(lo, Math.round(v)));
};

type Handlers = { [T in RequestType]: (req: Requests[T]['req'], requestId: number) => Promise<Requests[T]['res']> };

export function createSandbox(figma: PluginAPI, webOrigin: string) {
  const send = (m: Reply | PluginEvent) => figma.ui.postMessage(m, { origin: webOrigin });

  async function frame(id: unknown): Promise<FrameLike> {
    if (!str(id)) throw new PluginError('Invalid frame id.');
    const n = await figma.getNodeByIdAsync(id);
    if (!isFrameLike(n)) throw new PluginError('A frame was deleted or is no longer a frame. Select it again.');
    return n;
  }

  const onProgress = (requestId: number, done: number, total: number, label?: string) => send({ v: PROTOCOL_VERSION, event: 'progress', requestId, done, total, label });
  const scaffold = createScaffold(figma, onProgress);
  const makeSizes = createMakeSizes(figma, onProgress);

  const handlers: Handlers = {
    async hello() {
      return { version: PROTOCOL_VERSION, fileKey: figma.fileKey ?? null, editorType: figma.editorType };
    },
    async 'token.get'() {
      const t: unknown = await figma.clientStorage.getAsync(TOKEN_KEY);
      return { token: typeof t === 'string' && TOKEN_RE.test(t) ? t : null };
    },
    async 'token.set'(req) {
      if (typeof req?.token !== 'string' || !TOKEN_RE.test(req.token)) throw new PluginError('Invalid token.');
      await figma.clientStorage.setAsync(TOKEN_KEY, req.token);
      return {};
    },
    async 'token.clear'() {
      await figma.clientStorage.deleteAsync(TOKEN_KEY);
      return {};
    },
    async openExternal(req) {
      // Only our own web app's pages (the approval page), never an arbitrary URL.
      if (typeof req?.url !== 'string' || !req.url.startsWith(`${webOrigin}/`)) throw new PluginError('That link can’t be opened.');
      figma.openExternal(req.url);
      return {};
    },
    async resize(req) {
      figma.ui.resize(clamp(req?.width, SIZE_LIMITS.minW, SIZE_LIMITS.maxW), clamp(req?.height, SIZE_LIMITS.minH, SIZE_LIMITS.maxH));
      return {};
    },
    async getSelection() {
      return { frames: selection() };
    },
    async pageFrames() {
      return { frames: framesIn(figma.currentPage.children) };
    },
    async select(req) {
      const ids: unknown = req?.nodeIds;
      if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_EXPORT) throw new PluginError('Nothing to select.');
      const found: FrameLike[] = [];
      for (const id of ids) found.push(await frame(id));
      const here = found.filter((n) => onThisPage(n)); // a selection holds nodes of the open page only
      figma.currentPage.selection = here;
      if (here.length) figma.viewport.scrollAndZoomIntoView(here);
      return { count: here.length };
    },
    async export(req, requestId) {
      const list: unknown = req?.nodes;
      if (!Array.isArray(list) || list.length === 0) throw new PluginError('Nothing to export.');
      if (list.length > MAX_EXPORT) throw new PluginError(`Export at most ${MAX_EXPORT} frames at a time.`);
      // Find every frame first, so a missing one fails before anything is sent.
      const jobs: { node: FrameLike; scale: number }[] = [];
      for (const item of list as { id?: unknown; scale?: unknown }[]) {
        const scale = item?.scale;
        if (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0 || scale > MAX_SCALE) throw new PluginError('Invalid export scale.');
        jobs.push({ node: await frame(item?.id), scale });
      }
      // One at a time, to keep memory low on large frames.
      let done = 0;
      for (const { node, scale } of jobs) {
        const bytes = await node.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: scale } });
        send({ v: PROTOCOL_VERSION, event: 'exported', requestId, nodeId: node.id, bytes });
        done++;
        send({ v: PROTOCOL_VERSION, event: 'progress', requestId, done, total: jobs.length, label: node.name });
      }
      return { count: done };
    },
    async tag(req) {
      const node = await frame(req?.nodeId);
      if (req.tag === null) { writeTags(node, []); return {}; }
      const tag = parseTag(req.tag);
      if (!tag) throw new PluginError('Invalid slot tag.');
      writeTags(node, [...readTags(node).filter((t) => t.appId !== tag.appId), tag]); // one tag per app
      return {};
    },
    async findTagged(req) {
      const ids: unknown = req?.appIds;
      if (!Array.isArray(ids) || ids.length > 100 || !ids.every((x) => str(x))) throw new PluginError('Invalid app list.');
      const wanted = new Set(ids as string[]);
      await figma.loadAllPagesAsync(); // dynamic-page: other pages aren't loaded until asked
      const nodes = figma.root.findAllWithCriteria({ types: FRAME_TYPES, sharedPluginData: { namespace: TAG_NAMESPACE, keys: [TAG_KEY] } });
      const frames: FrameInfo[] = [];
      for (const f of nodes.map(frameInfo)) {
        const tags = (f.tags ?? []).filter((t) => wanted.has(t.appId));
        if (tags.length) frames.push({ ...f, tags });
      }
      return { frames };
    },
    scaffold: (req) => scaffold.scaffold(req),
    generate: (req, requestId) => scaffold.generate(req, requestId),
    addLanguages: (req, requestId) => scaffold.addLanguages(req, requestId),
    copyToAll: (req) => scaffold.copyToAll(req),
    openScaffold: (req) => scaffold.openScaffold(req),
    makeSizes: (req, requestId) => makeSizes(req, requestId),
  };

  function onThisPage(n: BaseNode): boolean {
    for (let p: BaseNode | null = n; p; p = p.parent) if (p === figma.currentPage) return true;
    return false;
  }

  // The selected frames. A selected section or group stands for the frames inside it (not frames nested inside
  // frames: those are part of their parent's picture). At most MAX_EXPORT, in no particular order.
  const selection = (): FrameInfo[] => framesIn(figma.currentPage.selection);
  function framesIn(list: readonly SceneNode[]): FrameInfo[] {
    const found = new Map<string, FrameLike>();
    const walk = (n: SceneNode) => {
      if (found.size >= MAX_EXPORT) return;
      if (isFrameLike(n)) found.set(n.id, n);
      else if (n.type === 'SECTION' || n.type === 'GROUP') n.children.forEach(walk);
    };
    list.forEach(walk);
    return [...found.values()].map(frameInfo);
  }

  async function onMessage(msg: unknown, props: { origin: string } | undefined) {
    if (props?.origin !== webOrigin) return; // not our page: ignore silently
    if (!msg || typeof msg !== 'object') return;
    const { v, id, type, req } = msg as { v?: unknown; id?: unknown; type?: unknown; req?: unknown };
    if (typeof id !== 'number') return;
    const fail = (error: string) => send({ v: PROTOCOL_VERSION, id, ok: false, error });
    if (v !== PROTOCOL_VERSION) return fail(`This plugin is out of date for the ${PRODUCT_NAME} page. Close it and run it again; if that doesn’t help, update the plugin.`);
    if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(handlers, type)) return fail(`Unknown request: ${String(type).slice(0, 40)}`);
    try {
      const handler = handlers[type as RequestType] as (r: unknown, rid: number) => Promise<unknown>;
      send({ v: PROTOCOL_VERSION, id, ok: true, res: await handler(req ?? {}, id) });
    } catch (e) {
      fail(e instanceof Error && e.message ? e.message : 'Something went wrong in the plugin.');
    }
  }

  const sendSelection = () => send({ v: PROTOCOL_VERSION, event: 'selection', frames: selection() });

  return { onMessage, sendSelection };
}
