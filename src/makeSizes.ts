// Make sizes (protocol 4): a scaled copy of each selected design at other store sizes, made right next to it.
// Nothing is deleted or replaced, and the current page never changes. For each parent (page, section or group) the
// copies go below its sources, one row per target size, in the order the sources were sent (the page sends canvas
// order). Each copy is a new frame at the exact target size holding a clone of the source, scaled to fit and centred,
// on the source's background. Shapes differ (iPhone about 19.5:9, Play 9:16, iPad about 4:3), so a copy is a starting
// point to adjust, not a finished layout.

import { writeTags } from './tags.ts';
import { MADE_FROM_KEY, TAG_KEY, TAG_NAMESPACE, type SizeTarget, type SlotTag } from './protocol.ts';

export class SizesError extends Error {}

const GAP = 100; // between frames in a row
const ROW_GAP = 300; // between rows
const PAD = 200; // inside a section, when it grows to fit
const MAX_FRAMES = 500; // per call
const LOCALE_RE = /^[A-Za-z0-9-]{2,20}$/;

type FrameLike = FrameNode | ComponentNode | InstanceNode;
type Parent = BaseNode & ChildrenMixin;
const isFrameLike = (n: BaseNode | null): n is FrameLike => !!n && (n.type === 'FRAME' || n.type === 'COMPONENT' || n.type === 'INSTANCE');
export const madeFromKey = (sourceId: string, t: Pick<SizeTarget, 'appId' | 'type' | 'group'>) => `${sourceId}|${t.appId}|${t.type}|${t.group}`;

function checkTargets(targets: unknown): SizeTarget[] {
  if (!Array.isArray(targets) || targets.length === 0 || targets.length > 50) throw new SizesError('Pick at least one size.');
  for (const t of targets as SizeTarget[]) {
    const ok = t && typeof t.appId === 'string' && (t.store === 'play' || t.store === 'asc') && typeof t.type === 'string' && typeof t.group === 'string'
      && typeof t.device === 'string' && /^[a-z0-9-]{1,20}$/.test(t.device) && typeof t.label === 'string'
      && Number.isInteger(t.width) && Number.isInteger(t.height) && t.width >= 1 && t.height >= 1 && t.width <= 8000 && t.height <= 8000
      && typeof t.numbered === 'boolean';
    if (!ok) throw new SizesError('Invalid size.');
  }
  return targets as SizeTarget[];
}

export function createMakeSizes(figma: PluginAPI, progress: (requestId: number, done: number, total: number, label?: string) => void) {
  return async function makeSizes(req: { sources: string[]; targets: SizeTarget[]; locale: string | null }, requestId: number) {
    if (!Array.isArray(req?.sources) || req.sources.length === 0 || req.sources.length > 100) throw new SizesError('Select the designs to copy first.');
    const targets = checkTargets(req.targets);
    const locale = req.locale ?? null;
    if (locale !== null && (typeof locale !== 'string' || !LOCALE_RE.test(locale))) throw new SizesError('Invalid language.');
    if (req.sources.length * targets.length > MAX_FRAMES) throw new SizesError(`That is ${req.sources.length * targets.length} frames; make at most ${MAX_FRAMES} at a time.`);

    // Every source first, so a deleted one fails before anything is made.
    const sources: FrameLike[] = [];
    for (const id of req.sources) {
      const n = typeof id === 'string' ? await figma.getNodeByIdAsync(id) : null;
      if (!isFrameLike(n) || !n.parent) throw new SizesError('A selected frame was deleted or is no longer a frame. Select it again.');
      if (!sources.includes(n)) sources.push(n);
    }
    const byParent = new Map<Parent, FrameLike[]>();
    for (const s of sources) byParent.set(s.parent as Parent, [...(byParent.get(s.parent as Parent) ?? []), s]);

    const total = sources.length * targets.length;
    const made: SceneNode[] = [];
    let skipped = 0, done = 0;
    for (const [parent, list] of byParent) {
      const copies = (parent.children as readonly SceneNode[]).filter((c) => !!c.getSharedPluginData(TAG_NAMESPACE, MADE_FROM_KEY));
      const have = new Set(copies.map((c) => c.getSharedPluginData(TAG_NAMESPACE, MADE_FROM_KEY)));
      const mine = copies.filter((c) => list.some((s) => c.getSharedPluginData(TAG_NAMESPACE, MADE_FROM_KEY).startsWith(`${s.id}|`)));
      const left = Math.min(...list.map((s) => s.x));
      let y = Math.max(...[...list, ...mine].map((n) => n.y + n.height)) + ROW_GAP;
      for (const t of targets) {
        let x = left, rowMade = false;
        for (const [i, src] of list.entries()) {
          done++;
          const key = madeFromKey(src.id, t);
          if (have.has(key)) { skipped++; continue; }
          const f = copyAt(src, t, sources.indexOf(src) + 1, locale);
          parent.appendChild(f);
          f.x = x; f.y = y;
          f.setSharedPluginData(TAG_NAMESPACE, MADE_FROM_KEY, key);
          made.push(f);
          x += t.width + GAP; rowMade = true;
          progress(requestId, done, total, `${t.label} ${i + 1}`);
        }
        if (rowMade) y += t.height + ROW_GAP;
      }
      if (parent.type === 'SECTION') {
        const kids = parent.children as readonly SceneNode[];
        const sec = parent as SectionNode;
        sec.resizeWithoutConstraints(Math.max(sec.width, ...kids.map((k) => k.x + k.width + PAD)), Math.max(sec.height, ...kids.map((k) => k.y + k.height + PAD)));
      }
    }
    if (made.length) {
      figma.currentPage.selection = made;
      figma.viewport.scrollAndZoomIntoView(made);
    }
    return { made: made.length, skipped, nodeIds: made.map((n) => n.id) };
  };

  // A new frame at the target size holding the source, scaled to fit and centred, on the source's background.
  function copyAt(src: FrameLike, t: SizeTarget, position: number, locale: string | null): FrameNode {
    const f = figma.createFrame();
    f.resize(t.width, t.height);
    f.clipsContent = true;
    f.fills = src.fills !== figma.mixed ? src.fills : [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
    const inner = src.type === 'COMPONENT' ? src.createInstance() : src.clone();
    inner.setSharedPluginData(TAG_NAMESPACE, TAG_KEY, ''); // the copy isn't the source's slot
    inner.setSharedPluginData(TAG_NAMESPACE, MADE_FROM_KEY, '');
    f.appendChild(inner);
    const scale = Math.min(t.width / src.width, t.height / src.height);
    if (Math.abs(scale - 1) > 1e-6) inner.rescale(scale);
    inner.x = Math.round((t.width - inner.width) / 2);
    inner.y = Math.round((t.height - inner.height) / 2);
    const platform = t.store === 'asc' ? 'ios' : 'android';
    if (locale) {
      f.name = `${platform}/${t.device}/${locale}${t.numbered ? `/${String(position).padStart(2, '0')}` : ''}`;
      const tag: SlotTag = { appId: t.appId, store: t.store, type: t.type, group: t.group, locale, position: t.numbered ? position : null };
      writeTags(f, [tag]);
    } else {
      f.name = `${src.name} · ${t.label}`;
    }
    return f;
  }
}
