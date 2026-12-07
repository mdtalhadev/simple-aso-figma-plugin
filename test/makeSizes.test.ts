import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createMakeSizes } from '../src/makeSizes.ts';
import { MADE_FROM_KEY, TAG_KEY, TAG_NAMESPACE, type SizeTarget } from '../src/protocol.ts';

// A small stand-in for Figma's document: nodes with children, shared plugin data, clone and rescale.
let ids = 0;
class Node {
  id = `n:${++ids}`; name = ''; x = 0; y = 0; width = 100; height = 100; fills: unknown = []; parent: Node | null = null;
  children: Node[] = []; data = new Map<string, string>(); clipsContent = false; type: string;
  constructor(type: string, props: Partial<Node> = {}) { this.type = type; Object.assign(this, props); }
  getSharedPluginData(ns: string, k: string) { return this.data.get(`${ns}/${k}`) ?? ''; }
  setSharedPluginData(ns: string, k: string, v: string) { this.data.set(`${ns}/${k}`, v); }
  appendChild(c: Node) { c.parent?.children.splice(c.parent.children.indexOf(c), 1); c.parent = this; this.children.push(c); }
  resize(w: number, h: number) { this.width = w; this.height = h; }
  resizeWithoutConstraints(w: number, h: number) { this.resize(w, h); }
  rescale(s: number) { this.width *= s; this.height *= s; }
  clone(): Node {
    const c = Object.assign(new Node(this.type), { ...this, id: `n:${++ids}`, parent: null, data: new Map(this.data), children: [] as Node[] });
    this.children.forEach((k) => c.appendChild(k.clone()));
    this.parent?.appendChild(c);
    return c;
  }
}

let page: Node, selection: Node[], progress: string[];
let make: ReturnType<typeof createMakeSizes>;
beforeEach(() => {
  page = new Node('PAGE'); selection = []; progress = [];
  const figma = {
    mixed: Symbol('mixed'),
    createFrame: () => new Node('FRAME'),
    getNodeByIdAsync: async (id: string) => find(page, id),
    currentPage: { set selection(s: Node[]) { selection = s; } },
    viewport: { scrollAndZoomIntoView: () => {} },
  };
  make = createMakeSizes(figma as unknown as PluginAPI, (_id, done, total) => progress.push(`${done}/${total}`));
});
function find(n: Node, id: string): Node | null {
  if (n.id === id) return n;
  for (const c of n.children) { const f = find(c, id); if (f) return f; }
  return null;
}
const frame = (parent: Node, props: Partial<Node>) => { const f = new Node('FRAME', props); parent.appendChild(f); return f; };

const PHONE: SizeTarget = { appId: 'play', store: 'play', type: 'phoneScreenshots', group: '', device: 'phone', label: 'Phone screenshot', width: 1080, height: 1920, numbered: true };
const TAB10: SizeTarget = { ...PHONE, type: 'tenInchScreenshots', device: 'tablet10', label: '10-inch tablet', width: 1920, height: 1200 };

describe('makeSizes', () => {
  it('makes a scaled, centred, tagged copy of each source per size, one row per size below the sources', async () => {
    const a = frame(page, { name: 'Shot 1', width: 1320, height: 2868, x: 0, y: 0, fills: ['red'] });
    const b = frame(page, { name: 'Shot 2', width: 1320, height: 2868, x: 1500, y: 0 });
    a.setSharedPluginData(TAG_NAMESPACE, TAG_KEY, '[{"appId":"ios"}]');
    const r = await make({ sources: [a.id, b.id], targets: [PHONE, TAB10], locale: 'en-US' }, 1);
    assert.deepEqual([r.made, r.skipped], [4, 0]);
    const made = r.nodeIds.map((id) => find(page, id)!);
    assert.deepEqual(made.map((f) => f.name), ['android/phone/en-US/01', 'android/phone/en-US/02', 'android/tablet10/en-US/01', 'android/tablet10/en-US/02']);
    assert.deepEqual(made.map((f) => [f.x, f.y, f.width, f.height]), [[0, 3168, 1080, 1920], [1180, 3168, 1080, 1920], [0, 5388, 1920, 1200], [2020, 5388, 1920, 1200]]);
    assert.deepEqual(JSON.parse(made[1].getSharedPluginData(TAG_NAMESPACE, TAG_KEY)), [{ appId: 'play', store: 'play', type: 'phoneScreenshots', group: '', locale: 'en-US', position: 2 }]);
    assert.equal(made[0].fills, a.fills, 'the copy keeps the source background');
    const inner = made[0].children[0];
    assert.equal(inner.getSharedPluginData(TAG_NAMESPACE, TAG_KEY), '', 'the clone drops the source tag');
    assert.ok(Math.abs(inner.height - 1920) < 1e-6 && inner.x > 0, 'scaled to fit the height, centred across');
    assert.equal(made[0].getSharedPluginData(TAG_NAMESPACE, MADE_FROM_KEY), `${a.id}|play|phoneScreenshots|`);
    assert.deepEqual(selection, made);
    assert.equal(page.children.filter((c) => c.name.startsWith('Shot')).length, 2, 'the sources stay put');
  });

  it('skips copies that already exist and puts new rows below them', async () => {
    const a = frame(page, { width: 1320, height: 2868 });
    await make({ sources: [a.id], targets: [PHONE], locale: null }, 1);
    const r = await make({ sources: [a.id], targets: [PHONE, TAB10], locale: null }, 2);
    assert.deepEqual([r.made, r.skipped], [1, 1]);
    const tab = find(page, r.nodeIds[0])!;
    assert.equal(tab.name, ' · 10-inch tablet');
    assert.equal(tab.y, 2868 + 300 + 1920 + 300);
  });

  it('grows a section to hold the copies', async () => {
    const sec = new Node('SECTION', { width: 1720, height: 3268 });
    page.appendChild(sec);
    const a = frame(sec, { width: 1320, height: 2868, x: 200, y: 200 });
    await make({ sources: [a.id], targets: [PHONE], locale: 'de-DE' }, 1);
    assert.equal(sec.children.length, 2);
    assert.equal(sec.height, 200 + 2868 + 300 + 1920 + 200);
  });

  it('refuses bad input before making anything', async () => {
    const a = frame(page, {});
    await assert.rejects(make({ sources: [], targets: [PHONE], locale: null }, 1), /Select/);
    await assert.rejects(make({ sources: [a.id], targets: [], locale: null }, 1), /Pick at least one size/);
    await assert.rejects(make({ sources: [a.id, 'gone'], targets: [PHONE], locale: null }, 1), /deleted/);
    await assert.rejects(make({ sources: [a.id], targets: [PHONE], locale: 'x y' }, 1), /language/);
    assert.equal(page.children.length, 1);
  });
});
