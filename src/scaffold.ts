// Generate, Add missing languages and Copy to all languages (plugin spec step 8).
// One page per set of apps, named by the web page (e.g. "Simple ASO · Acme"). It holds one section per language,
// and in each section one row per slot of tagged frames at the slot's exact pixel size. The page and the sections
// carry shared plugin data so they can be found again whatever their names become.

import { readTags } from './tags.ts';
import {
  PAGE_KEY, SECTION_KEY, TAG_KEY, TAG_NAMESPACE,
  type GenSection, type GenSlot, type ScaffoldInfo, type SlotTag,
} from './protocol.ts';

export class ScaffoldError extends Error {}

const PAD = 200; // inside a section
const GAP = 100; // between frames in a row
const ROW_GAP = 300;
const SECTION_GAP = 800;
const MAX_FRAMES = 5000; // per call, a safety net
const PLACEHOLDER_KEY = 'placeholder';
const FONT: FontName = { family: 'Inter', style: 'Regular' };

type Stored = Omit<ScaffoldInfo, 'pageId' | 'name' | 'locales'>;
const pageKey = (appIds: string[]) => [...appIds].sort().join(',');

export function createScaffold(figma: PluginAPI, progress: (requestId: number, done: number, total: number, label?: string) => void) {
  function read(page: PageNode): Stored | null {
    try {
      const s = JSON.parse(page.getSharedPluginData(TAG_NAMESPACE, PAGE_KEY) || 'null') as Stored | null;
      return s && Array.isArray(s.appIds) && Array.isArray(s.slots) ? s : null;
    } catch { return null; }
  }
  function findPage(appIds: string[]): { page: PageNode; stored: Stored } | null {
    for (const page of figma.root.children) {
      const stored = read(page);
      if (stored && pageKey(stored.appIds) === pageKey(appIds)) return { page, stored };
    }
    return null;
  }
  const sectionsOf = (page: PageNode) => page.children.filter((n): n is SectionNode => n.type === 'SECTION' && !!n.getSharedPluginData(TAG_NAMESPACE, SECTION_KEY));
  const localeOf = (s: SectionNode) => s.getSharedPluginData(TAG_NAMESPACE, SECTION_KEY);
  const info = (page: PageNode, stored: Stored): ScaffoldInfo => ({ pageId: page.id, name: page.name, ...stored, locales: sectionsOf(page).map(localeOf) });

  function checkSlots(slots: unknown): GenSlot[] {
    if (!Array.isArray(slots) || slots.length === 0 || slots.length > 50) throw new ScaffoldError('Pick at least one slot.');
    for (const s of slots as GenSlot[]) {
      const ok = s && typeof s.appId === 'string' && (s.store === 'play' || s.store === 'asc') && typeof s.type === 'string' && typeof s.group === 'string'
        && typeof s.device === 'string' && /^[a-z0-9-]{1,20}$/.test(s.device) && typeof s.label === 'string'
        && Number.isInteger(s.width) && Number.isInteger(s.height) && s.width >= 1 && s.height >= 1 && s.width <= 8000 && s.height <= 8000
        && Number.isInteger(s.count) && s.count >= 1 && s.count <= 10 && typeof s.numbered === 'boolean';
      if (!ok) throw new ScaffoldError('Invalid slot.');
    }
    return slots as GenSlot[];
  }
  function checkSections(sections: unknown, slotCount: number): GenSection[] {
    if (!Array.isArray(sections) || sections.length > 200) throw new ScaffoldError('Invalid language list.');
    for (const s of sections as GenSection[]) {
      if (!s || typeof s.locale !== 'string' || !/^[A-Za-z0-9-]{2,20}$/.test(s.locale) || !Array.isArray(s.slots)
        || !s.slots.every((i) => Number.isInteger(i) && i >= 0 && i < slotCount)) throw new ScaffoldError('Invalid language list.');
    }
    return sections as GenSection[];
  }

  // The section for one language, placed at `y`. Returns its height.
  function buildSection(page: PageNode, slots: GenSlot[], sec: GenSection, y: number, withText: boolean): { height: number; frames: number } {
    const section = figma.createSection();
    section.name = sec.locale;
    section.setSharedPluginData(TAG_NAMESPACE, SECTION_KEY, sec.locale);
    page.appendChild(section);
    let rowY = PAD, width = 0, frames = 0;
    for (const i of sec.slots) {
      const slot = slots[i];
      let x = PAD;
      for (let n = 1; n <= slot.count; n++) {
        const f = figma.createFrame();
        const nn = String(n).padStart(2, '0');
        f.name = `${slot.store === 'asc' ? 'ios' : 'android'}/${slot.device}/${sec.locale}${slot.numbered ? `/${nn}` : ''}`;
        f.resize(slot.width, slot.height);
        f.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
        section.appendChild(f);
        f.x = x; f.y = rowY;
        const tag: SlotTag = { appId: slot.appId, store: slot.store, type: slot.type, group: slot.group, locale: sec.locale, position: slot.numbered ? n : null };
        f.setSharedPluginData(TAG_NAMESPACE, TAG_KEY, JSON.stringify([tag]));
        if (withText) {
          const t = figma.createText();
          t.fontName = FONT;
          t.fontSize = Math.max(12, Math.round(Math.min(slot.width, slot.height) / 16));
          t.characters = `${slot.label}${slot.numbered ? ` ${n}` : ''}\n${sec.locale}\n${slot.width} × ${slot.height}`;
          t.fills = [{ type: 'SOLID', color: { r: 0.55, g: 0.55, b: 0.55 } }];
          t.setSharedPluginData(TAG_NAMESPACE, PLACEHOLDER_KEY, '1');
          f.appendChild(t);
          t.x = Math.round(slot.width * 0.08); t.y = Math.round(slot.height * 0.08);
        }
        x += slot.width + GAP;
        frames++;
      }
      width = Math.max(width, x - GAP + PAD);
      rowY += slot.height + ROW_GAP;
    }
    const height = Math.max(rowY - ROW_GAP + PAD, PAD * 2);
    section.resizeWithoutConstraints(Math.max(width, PAD * 2), height);
    section.x = 0; section.y = y;
    return { height, frames };
  }

  async function addSections(page: PageNode, slots: GenSlot[], sections: GenSection[], requestId: number): Promise<{ added: string[]; frames: number }> {
    const total = sections.reduce((n, s) => n + s.slots.reduce((m, i) => m + slots[i].count, 0), 0);
    if (total > MAX_FRAMES) throw new ScaffoldError(`That is ${total} frames; make at most ${MAX_FRAMES} at a time.`);
    const withText = await figma.loadFontAsync(FONT).then(() => true, () => false); // placeholders are optional
    let y = Math.max(0, ...sectionsOf(page).map((s) => s.y + s.height + SECTION_GAP));
    const added: string[] = [];
    let frames = 0;
    for (const [i, sec] of sections.entries()) {
      if (!sec.slots.length) continue;
      const r = buildSection(page, slots, sec, y, withText);
      y += r.height + SECTION_GAP; frames += r.frames;
      added.push(sec.locale);
      progress(requestId, i + 1, sections.length, sec.locale);
    }
    return { added, frames };
  }

  // A frame has content when it holds anything other than Generate's placeholder text.
  const hasContent = (f: FrameNode) => f.children.some((c) => !c.getSharedPluginData(TAG_NAMESPACE, PLACEHOLDER_KEY));
  const slotOf = (t: SlotTag) => `${t.appId}|${t.type}|${t.group}|${t.position}`;
  const framesIn = (s: SectionNode) => s.children.filter((c): c is FrameNode => c.type === 'FRAME');

  return {
    async scaffold(req: { appIds: string[] }) {
      if (!Array.isArray(req?.appIds) || !req.appIds.length) throw new ScaffoldError('Pick an app.');
      const found = findPage(req.appIds);
      if (!found) return { page: null };
      await found.page.loadAsync();
      return { page: info(found.page, found.stored) };
    },

    async generate(req: { pageName: string; appIds: string[]; baseLocale: string; slots: GenSlot[]; sections: GenSection[] }, requestId: number) {
      if (typeof req?.pageName !== 'string' || !req.pageName.trim() || req.pageName.length > 200) throw new ScaffoldError('Invalid page name.');
      if (!Array.isArray(req.appIds) || !req.appIds.length || typeof req.baseLocale !== 'string') throw new ScaffoldError('Pick an app and a base language.');
      const slots = checkSlots(req.slots);
      const sections = checkSections(req.sections, slots.length);
      if (!sections.some((s) => s.locale === req.baseLocale)) throw new ScaffoldError('The base language must be one of the languages.');
      const existing = findPage(req.appIds);
      if (existing) throw new ScaffoldError(`The page "${existing.page.name}" already exists for this app. Use Add missing languages, or delete that page to start over.`);
      const page = figma.createPage();
      page.name = req.pageName.trim();
      const stored: Stored = { appIds: [...req.appIds].sort(), baseLocale: req.baseLocale, slots };
      page.setSharedPluginData(TAG_NAMESPACE, PAGE_KEY, JSON.stringify(stored));
      // The base language first, so it sits at the top.
      const ordered = [...sections.filter((s) => s.locale === req.baseLocale), ...sections.filter((s) => s.locale !== req.baseLocale)];
      const { frames } = await addSections(page, slots, ordered, requestId);
      // No page switch: jumping away made it look as if the person's file had been cleared. openScaffold goes there.
      return { page: info(page, stored), frames };
    },

    async openScaffold(req: { appIds: string[] }) {
      const found = Array.isArray(req?.appIds) ? findPage(req.appIds) : null;
      if (!found) throw new ScaffoldError('There is no Simple ASO page for this app yet. Use Generate first.');
      await found.page.loadAsync();
      await figma.setCurrentPageAsync(found.page);
      figma.viewport.scrollAndZoomIntoView(sectionsOf(found.page).slice(0, 1));
      return {};
    },

    async addLanguages(req: { appIds: string[]; sections: GenSection[] }, requestId: number) {
      const found = Array.isArray(req?.appIds) ? findPage(req.appIds) : null;
      if (!found) throw new ScaffoldError('There is no Simple ASO page for this app yet. Use Generate first.');
      await found.page.loadAsync();
      const have = new Set(sectionsOf(found.page).map(localeOf));
      const sections = checkSections(req.sections, found.stored.slots.length).filter((s) => !have.has(s.locale));
      const r = await addSections(found.page, found.stored.slots, sections, requestId);
      return { page: info(found.page, found.stored), ...r };
    },

    async copyToAll(req: { appIds: string[]; baseLocale: string; overwrite: boolean; dryRun: boolean }) {
      const found = Array.isArray(req?.appIds) ? findPage(req.appIds) : null;
      if (!found) throw new ScaffoldError('There is no Simple ASO page for this app yet. Use Generate first.');
      await found.page.loadAsync();
      const sections = sectionsOf(found.page);
      const base = sections.find((s) => localeOf(s) === req.baseLocale);
      if (!base) throw new ScaffoldError(`The page has no ${req.baseLocale} section.`);
      const sources = new Map<string, FrameNode>();
      for (const f of framesIn(base)) if (hasContent(f)) for (const t of readTags(f)) sources.set(slotOf(t), f);
      let copied = 0, replaced = 0, kept = 0, noBase = 0;
      for (const s of sections) {
        if (s === base) continue;
        for (const f of framesIn(s)) {
          const tags = readTags(f);
          if (!tags.length) continue;
          const src = tags.map((t) => sources.get(slotOf(t))).find(Boolean);
          if (!src) { noBase++; continue; }
          const full = hasContent(f);
          if (full && !req.overwrite) { kept++; continue; }
          if (full) replaced++; else copied++;
          if (req.dryRun) continue;
          for (const c of [...f.children]) c.remove();
          // Not the base's placeholder label: it names the base language.
          for (const c of src.children) if (!c.getSharedPluginData(TAG_NAMESPACE, PLACEHOLDER_KEY)) f.appendChild(c.clone());
          if (src.fills !== figma.mixed) f.fills = src.fills;
        }
      }
      return { copied, replaced, kept, noBase };
    },
  };
}
