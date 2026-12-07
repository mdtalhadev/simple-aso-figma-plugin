import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { createScaffold } from '../src/scaffold.ts';
import { TAG_KEY, TAG_NAMESPACE, type GenSlot } from '../src/protocol.ts';

// A small stand-in for Figma's document: nodes with children, shared plugin data, clone and remove.
let ids = 0;
class Node {
  id = `n:${++ids}`; name = ''; x = 0; y = 0; width = 100; height = 100; fills: unknown = []; parent: Node | null = null;
  children: Node[] = []; data = new Map<string, string>(); characters = ''; fontName: unknown; fontSize = 0;
  type: string;
  constructor(type: string) { this.type = type; }
  getSharedPluginData(ns: string, k: string) { return this.data.get(`${ns}/${k}`) ?? ''; }
  setSharedPluginData(ns: string, k: string, v: string) { this.data.set(`${ns}/${k}`, v); }
  appendChild(c: Node) { c.parent?.children.splice(c.parent.children.indexOf(c), 1); c.parent = this; this.children.push(c); }
  remove() { this.parent?.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  resize(w: number, h: number) { this.width = w; this.height = h; }
  resizeWithoutConstraints(w: number, h: number) { this.resize(w, h); }
  async loadAsync() {}
  clone(): Node {
    const c = Object.assign(new Node(this.type), { ...this, id: `n:${++ids}`, parent: null, data: new Map(this.data), children: [] as Node[] });
    this.children.forEach((k) => c.appendChild(k.clone()));
    this.parent?.appendChild(c);
    return c;
  }
}

let root: Node, current: Node | null, progress: string[], fontFails: boolean;
let sc: ReturnType<typeof createScaffold>;
beforeEach(() => {
  root = new Node('DOCUMENT'); root.appendChild(new Node('PAGE')); current = null; progress = []; fontFails = false;
  const figma = {
    root, mixed: Symbol('mixed'),
    createPage: () => { const p = new Node('PAGE'); root.appendChild(p); return p; },
    createSection: () => new Node('SECTION'), createFrame: () => new Node('FRAME'), createText: () => new Node('TEXT'),
    loadFontAsync: async () => { if (fontFails) throw new Error('no font'); },
    setCurrentPageAsync: async (p: Node) => { current = p; },
    viewport: { scrollAndZoomIntoView: () => {} },
  };
  sc = createScaffold(figma as unknown as PluginAPI, (_id, done, total, label) => progress.push(`${done}/${total} ${label}`));
});

const PHONE: GenSlot = { appId: 'play', store: 'play', type: 'phoneScreenshots', group: '', device: 'phone', label: 'Phone screenshot', width: 1080, height: 1920, count: 3, numbered: true };
const FG: GenSlot = { appId: 'play', store: 'play', type: 'featureGraphic', group: '', device: 'feature', label: 'Feature graphic', width: 1024, height: 500, count: 1, numbered: false };
const IPHONE: GenSlot = { appId: 'ios', store: 'asc', type: 'APP_SCREENSHOT', group: 'APP_IPHONE_69', device: 'iphone', label: 'iPhone', width: 1320, height: 2868, count: 2, numbered: true };
const APPS = ['play', 'ios'];
const gen = (sections = [{ locale: 'de-DE', slots: [0, 1] }, { locale: 'en-US', slots: [0, 1, 2] }]) =>
  sc.generate({ pageName: 'Simple ASO · Acme', appIds: APPS, baseLocale: 'en-US', slots: [PHONE, FG, IPHONE], sections }, 7);
const page = () => root.children.find((p) => p.getSharedPluginData(TAG_NAMESPACE, 'page'))!;
const frames = (locale: string) => page().children.find((s) => s.name === locale)!.children;
const tag = (n: Node) => JSON.parse(n.getSharedPluginData(TAG_NAMESPACE, TAG_KEY))[0];

describe('generate', () => {
  it('builds one page, base language first, sized, named and tagged frames, only the slots each language has', async () => {
    const r = await gen();
    assert.equal(r.frames, 4 + 6);
    assert.deepEqual(r.page.locales, ['en-US', 'de-DE']);
    assert.equal(current, null, 'Generate stays on the current page');
    assert.deepEqual(frames('en-US').map((f) => f.name), ['android/phone/en-US/01', 'android/phone/en-US/02', 'android/phone/en-US/03', 'android/feature/en-US', 'ios/iphone/en-US/01', 'ios/iphone/en-US/02']);
    assert.equal(frames('de-DE').map((f) => f.name).pop(), 'android/feature/de-DE');
    const f = frames('en-US')[4];
    assert.deepEqual([f.width, f.height], [1320, 2868]);
    assert.deepEqual(tag(f), { appId: 'ios', store: 'asc', type: 'APP_SCREENSHOT', group: 'APP_IPHONE_69', locale: 'en-US', position: 1 });
    assert.equal(tag(frames('en-US')[3]).position, null);
    assert.equal(frames('en-US')[0].children[0].type, 'TEXT', 'a placeholder label');
    const [en, de] = page().children;
    assert.ok(de.y >= en.y + en.height, 'sections do not overlap');
    assert.deepEqual(progress, ['1/2 en-US', '2/2 de-DE']);
  });

  it('refuses a second page for the same apps, bad slots and a base language outside the list', async () => {
    await gen();
    await assert.rejects(gen(), /already exists/);
    await assert.rejects(sc.generate({ pageName: 'x', appIds: ['other'], baseLocale: 'fr-FR', slots: [PHONE], sections: [{ locale: 'de-DE', slots: [0] }] }, 1), /base language/);
    await assert.rejects(sc.generate({ pageName: 'x', appIds: ['other'], baseLocale: 'de-DE', slots: [{ ...PHONE, count: 11 }], sections: [{ locale: 'de-DE', slots: [0] }] }, 1), /Invalid slot/);
    await assert.rejects(sc.generate({ pageName: 'x', appIds: ['other'], baseLocale: 'de-DE', slots: [PHONE], sections: [{ locale: 'de-DE', slots: [3] }] }, 1), /Invalid language/);
  });

  it('builds a 33-language scaffold on one page, with no overlapping sections', async () => {
    const locales = Array.from({ length: 33 }, (_, i) => `l${String(i).padStart(2, '0')}-XX`);
    const r = await sc.generate({ pageName: 'Big', appIds: ['big'], baseLocale: locales[0], slots: [PHONE, FG, IPHONE], sections: locales.map((locale) => ({ locale, slots: [0, 1, 2] })) }, 1);
    assert.equal(r.page.locales.length, 33);
    assert.equal(r.frames, 33 * 6);
    const sections = root.children.filter((p) => p.name === 'Big')[0].children;
    assert.equal(sections.length, 33);
    for (let i = 1; i < sections.length; i++) assert.ok(sections[i].y >= sections[i - 1].y + sections[i - 1].height);
  });

  it('works without the placeholder font', async () => {
    fontFails = true;
    await gen();
    assert.equal(frames('en-US')[0].children.length, 0);
  });
});

describe('scaffold and addLanguages', () => {
  it('finds the page whatever the app order, and adds only missing languages below the others', async () => {
    assert.deepEqual(await sc.scaffold({ appIds: APPS }), { page: null });
    await gen();
    const s = await sc.scaffold({ appIds: ['ios', 'play'] });
    assert.deepEqual([s.page!.name, s.page!.baseLocale, s.page!.slots.length], ['Simple ASO · Acme', 'en-US', 3]);
    const r = await sc.addLanguages({ appIds: APPS, sections: [{ locale: 'de-DE', slots: [0] }, { locale: 'fr-FR', slots: [1] }] }, 2);
    assert.deepEqual([r.added, r.frames, r.page.locales], [['fr-FR'], 1, ['en-US', 'de-DE', 'fr-FR']]);
    const [, de, fr] = page().children;
    assert.ok(fr.y >= de.y + de.height);
    await assert.rejects(sc.addLanguages({ appIds: ['nope'], sections: [] }, 3), /Generate first/);
  });
});

describe('copyToAll', () => {
  it('copies designed base frames into empty frames, asks before replacing designed ones', async () => {
    await gen();
    const design = (f: Node, text: string) => { const t = new Node('TEXT'); t.characters = text; f.appendChild(t); f.fills = ['blue'] as unknown; };
    design(frames('en-US')[0], 'Hello');                 // phone 01
    design(frames('de-DE')[0], 'Hallo');                 // de phone 01 already designed
    design(frames('en-US')[3], 'Feature');               // feature graphic
    const dry = await sc.copyToAll({ appIds: APPS, baseLocale: 'en-US', overwrite: false, dryRun: true });
    // de-DE: phone 01 kept (designed), feature copied; phone 02, 03 have no designed base frame.
    assert.deepEqual(dry, { copied: 1, replaced: 0, kept: 1, noBase: 2 });
    assert.equal(frames('de-DE')[3].children.length, 1, 'a dry run changes nothing (only the placeholder)');
    await sc.copyToAll({ appIds: APPS, baseLocale: 'en-US', overwrite: false, dryRun: false });
    assert.deepEqual(frames('de-DE')[3].children.map((c) => c.characters), ['Feature']);
    assert.deepEqual(frames('de-DE')[0].children.map((c) => c.characters).filter((c) => !c.includes('\n')), ['Hallo']);
    const all = await sc.copyToAll({ appIds: APPS, baseLocale: 'en-US', overwrite: true, dryRun: false });
    assert.equal(all.replaced, 2);
    assert.deepEqual(frames('de-DE')[0].children.map((c) => c.characters), ['Hello']);
    assert.deepEqual(frames('de-DE')[0].fills, ['blue']);
    assert.ok(!frames('en-US')[0].children.some((c) => c.parent !== frames('en-US')[0]), 'the base frame keeps its own children');
    assert.equal(frames('en-US')[0].children.length, 2);
  });
});

describe('openScaffold', () => {
  it('switches to the page for these apps, and refuses when there is none', async () => {
    await assert.rejects(sc.openScaffold({ appIds: APPS }), /Use Generate first/);
    await gen();
    await sc.openScaffold({ appIds: ['ios', 'play'] });
    assert.equal(current, page());
  });
});
