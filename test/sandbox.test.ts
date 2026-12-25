import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createSandbox, parseTag, TOKEN_KEY, uiBootstrap } from '../src/sandbox.ts';
import { PROTOCOL_VERSION, TAG_KEY, TAG_NAMESPACE, type SlotTag } from '../src/protocol.ts';

const WEB = 'http://localhost:3000';
const TOKEN = 'sap_' + 'a'.repeat(43);
const TAG: SlotTag = { appId: 'app1', store: 'play', type: 'phoneScreenshots', group: '', locale: 'en-US', position: 0 };

function fakeNode(id: string, type = 'FRAME', x = 0, y = 0) {
  const data = new Map<string, string>();
  return {
    id, type, name: `Frame ${id}`, width: 1080.4, height: 1920, absoluteTransform: [[1, 0, x], [0, 1, y]],
    getSharedPluginData: (ns: string, k: string) => data.get(`${ns}/${k}`) ?? '',
    setSharedPluginData: (ns: string, k: string, v: string) => { if (v) data.set(`${ns}/${k}`, v); else data.delete(`${ns}/${k}`); },
    exportAsync: async (o: { constraint: { value: number } }) => new Uint8Array([o.constraint.value, 1, 2]),
  };
}

let sent: { m: any; origin?: string }[];
let storage: Map<string, unknown>;
let nodes: Map<string, ReturnType<typeof fakeNode>>;
let opened: string[];
let sizes: number[][];
let selection: ReturnType<typeof fakeNode>[];
let shown = 0;
let box: ReturnType<typeof createSandbox>;

beforeEach(() => {
  sent = []; storage = new Map(); opened = []; sizes = [];
  nodes = new Map([['1:1', fakeNode('1:1', 'FRAME', 10, 20)], ['1:2', fakeNode('1:2', 'COMPONENT')], ['1:3', fakeNode('1:3', 'TEXT')]]);
  selection = [nodes.get('1:1')!, nodes.get('1:3')!];
  shown = 0;
  const page = { type: 'PAGE', parent: null, children: [...nodes.values(), { type: 'SECTION', children: [fakeNode('2:1')] }], get selection() { return selection; }, set selection(l) { selection = l; } };
  for (const n of nodes.values()) Object.assign(n, { parent: page });
  nodes.set('8:8', Object.assign(fakeNode('8:8'), { parent: { type: 'PAGE', parent: null } })); // on another page
  const figma = {
    fileKey: undefined, editorType: 'figma',
    ui: { postMessage: (m: unknown, o?: { origin?: string }) => sent.push({ m, origin: o?.origin }), resize: (w: number, h: number) => sizes.push([w, h]) },
    clientStorage: {
      getAsync: async (k: string) => storage.get(k), setAsync: async (k: string, v: unknown) => { storage.set(k, v); }, deleteAsync: async (k: string) => { storage.delete(k); },
    },
    getNodeByIdAsync: async (id: string) => nodes.get(id) ?? null,
    currentPage: page, viewport: { scrollAndZoomIntoView: (l: unknown[]) => { shown = l.length; } },
    openExternal: (u: string) => opened.push(u),
    loadAllPagesAsync: async () => {},
    root: { findAllWithCriteria: () => [...nodes.values()].filter((n) => n.type !== 'TEXT' && n.getSharedPluginData(TAG_NAMESPACE, TAG_KEY)) },
  };
  box = createSandbox(figma as unknown as PluginAPI, WEB);
});

let nextId = 1;
async function call(type: string, req: unknown = {}, origin = WEB) {
  const id = nextId++;
  await box.onMessage({ v: PROTOCOL_VERSION, id, type, req }, { origin });
  return sent.find((s) => s.m.id === id)?.m;
}

describe('sandbox', () => {
  it('answers hello, always to the web origin only', async () => {
    const r = await call('hello');
    assert.deepEqual(r, { v: PROTOCOL_VERSION, id: r.id, ok: true, res: { version: PROTOCOL_VERSION, fileKey: null, editorType: 'figma' } });
    assert.ok(sent.every((s) => s.origin === WEB));
  });

  it('ignores messages from any other origin', async () => {
    assert.equal(await call('hello', {}, 'https://evil.example'), undefined);
    assert.equal(sent.length, 0);
  });

  it('rejects a protocol version mismatch and unknown requests', async () => {
    await box.onMessage({ v: PROTOCOL_VERSION + 1, id: 99, type: 'hello', req: {} }, { origin: WEB });
    assert.equal(sent[0].m.ok, false);
    assert.match(sent[0].m.error, /out of date/);
    const r = await call('toString');
    assert.equal(r.ok, false);
  });

  it('stores, returns and clears the token, and refuses a malformed one', async () => {
    assert.deepEqual((await call('token.get')).res, { token: null });
    assert.equal((await call('token.set', { token: 'nope' })).ok, false);
    assert.equal((await call('token.set', { token: TOKEN })).ok, true);
    assert.equal(storage.get(TOKEN_KEY), TOKEN);
    assert.deepEqual((await call('token.get')).res, { token: TOKEN });
    await call('token.clear');
    assert.deepEqual((await call('token.get')).res, { token: null });
  });

  it('lists the frames of the open page, also those inside a section', async () => {
    const r = await call('pageFrames');
    assert.deepEqual(r.res.frames.map((f: any) => f.id), ['1:1', '1:2', '2:1']);
  });

  it('selects frames of the open page and shows them, and refuses anything else', async () => {
    assert.deepEqual((await call('select', { nodeIds: ['1:2', '8:8'] })).res, { count: 1 });
    assert.deepEqual(selection.map((n) => n.id), ['1:2']); assert.equal(shown, 1);
    assert.equal((await call('select', { nodeIds: ['1:3'] })).ok, false, 'a text is not a frame');
    assert.equal((await call('select', { nodeIds: [] })).ok, false);
    assert.equal((await call('select', { nodeIds: 'x' })).ok, false);
    assert.deepEqual(selection.map((n) => n.id), ['1:2'], 'a refused request changes nothing');
  });

  it('opens only pages of the web app', async () => {
    assert.equal((await call('openExternal', { url: `${WEB}/connect-figma?code=ABCD-2345` })).ok, true);
    assert.equal((await call('openExternal', { url: `${WEB}.evil.example/x` })).ok, false);
    assert.equal((await call('openExternal', { url: 'https://evil.example/' })).ok, false);
    assert.deepEqual(opened, [`${WEB}/connect-figma?code=ABCD-2345`]);
  });

  it('clamps resize', async () => {
    await call('resize', { width: 10, height: 5000 });
    assert.deepEqual(sizes, [[240, 1200]]);
  });

  it('lists only frame-like nodes in the selection, with tags', async () => {
    nodes.get('1:1')!.setSharedPluginData(TAG_NAMESPACE, TAG_KEY, JSON.stringify(TAG));
    const r = await call('getSelection');
    assert.deepEqual(r.res.frames, [{ id: '1:1', name: 'Frame 1:1', w: 1080, h: 1920, x: 10, y: 20, tags: [TAG] }], 'a pre-version-3 single tag still reads');
    box.sendSelection();
    assert.deepEqual(sent[sent.length - 1].m, { v: PROTOCOL_VERSION, event: 'selection', frames: r.res.frames });
  });

  it('streams exported events and progress, then resolves with the count', async () => {
    const r = await call('export', { nodes: [{ id: '1:1', scale: 2 }, { id: '1:2', scale: 1 }] });
    assert.deepEqual(r.res, { count: 2 });
    const events = sent.filter((s) => s.m.event).map((s) => s.m);
    assert.deepEqual(events.filter((e) => e.event === 'exported').map((e) => [e.requestId, e.nodeId, [...e.bytes]]), [[r.id, '1:1', [2, 1, 2]], [r.id, '1:2', [1, 1, 2]]]);
    assert.deepEqual(events.filter((e) => e.event === 'progress').map((e) => e.done), [1, 2]);
  });

  it('fails an export before sending anything when a node is missing or the scale is bad', async () => {
    assert.equal((await call('export', { nodes: [{ id: '1:1', scale: 1 }, { id: '9:9', scale: 1 }] })).ok, false);
    assert.equal((await call('export', { nodes: [{ id: '1:3', scale: 1 }] })).ok, false); // a TEXT node
    assert.equal((await call('export', { nodes: [{ id: '1:1', scale: 9 }] })).ok, false);
    assert.equal((await call('export', { nodes: [] })).ok, false);
    assert.equal(sent.filter((s) => s.m.event).length, 0);
  });

  it('keeps one tag per app: tagging for one app keeps the other app’s tag', async () => {
    const IOS_TAG = { ...TAG, appId: 'ios1', store: 'asc' as const, type: 'APP_SCREENSHOT', group: 'APP_IPHONE_69' };
    await call('tag', { nodeId: '1:1', tag: TAG });
    await call('tag', { nodeId: '1:1', tag: IOS_TAG });
    await call('tag', { nodeId: '1:1', tag: { ...TAG, position: 3 } });
    assert.deepEqual((await call('getSelection')).res.frames[0].tags, [IOS_TAG, { ...TAG, position: 3 }]);
    assert.deepEqual((await call('findTagged', { appIds: ['ios1'] })).res.frames.map((f: any) => f.tags), [[IOS_TAG]], 'only the asked apps’ tags');
  });

  it('tags, finds by app and untags frames', async () => {
    assert.equal((await call('tag', { nodeId: '1:2', tag: TAG })).ok, true);
    assert.equal((await call('tag', { nodeId: '1:1', tag: { ...TAG, appId: 'other' } })).ok, true);
    assert.equal((await call('tag', { nodeId: '1:1', tag: { ...TAG, store: 'x' } })).ok, false);
    assert.deepEqual((await call('findTagged', { appIds: ['app1'] })).res.frames.map((f: any) => f.id), ['1:2']);
    await call('tag', { nodeId: '1:2', tag: null });
    assert.deepEqual((await call('findTagged', { appIds: ['app1'] })).res.frames, []);
  });
});

describe('selection of sections and groups', () => {
  it('lists the frames inside a selected section or group, once each, and not frames inside frames', async () => {
    const inner = fakeNode('2:1');
    const outer = { ...fakeNode('2:2'), children: [inner] };
    const group = { id: '3:1', type: 'GROUP', children: [nodes.get('1:2')!, nodes.get('1:3')!] };
    const section = { id: '4:1', type: 'SECTION', children: [outer, group, nodes.get('1:1')!] };
    selection = [section as any, nodes.get('1:1')!];
    const r = await call('getSelection');
    assert.deepEqual(r.res.frames.map((f: any) => f.id), ['2:2', '1:2', '1:1']);
  });
});

describe('parseTag', () => {
  it('accepts a valid tag and drops extra fields', () => {
    assert.deepEqual(parseTag({ ...TAG, extra: 1 }), TAG);
    assert.deepEqual(parseTag({ ...TAG, store: 'asc', group: 'g1', position: null }), { ...TAG, store: 'asc', group: 'g1', position: null });
  });
  it('rejects bad shapes', () => {
    for (const bad of [null, 'x', { ...TAG, appId: '' }, { ...TAG, position: -1 }, { ...TAG, position: 1.5 }, { ...TAG, group: 3 }]) assert.equal(parseTag(bad), null);
  });
});

describe('uiBootstrap', () => {
  it('navigates to the hosted page with the plugin id, escaping it', () => {
    const html = uiBootstrap(WEB, 'a b</script>');
    assert.ok(html.includes('location.href="http://localhost:3000/figma-plugin?pid=a%20b%3C%2Fscript%3E"'));
    assert.ok(!html.slice(html.indexOf('<script>') + 8).includes('</script><'));
  });
});
