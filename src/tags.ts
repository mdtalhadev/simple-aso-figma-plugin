// A frame's hidden slot tags (protocol.ts): shared plugin data holding a JSON array of SlotTag, one per app.

import { TAG_KEY, TAG_NAMESPACE, type SlotTag } from './protocol.ts';

const str = (x: unknown, max = 200): x is string => typeof x === 'string' && x.length > 0 && x.length <= max;

// Checks a slot tag's shape. Returns null when it isn't one.
export function parseTag(x: unknown): SlotTag | null {
  if (!x || typeof x !== 'object') return null;
  const t = x as Record<string, unknown>;
  if (!str(t.appId) || (t.store !== 'play' && t.store !== 'asc') || !str(t.type) || !str(t.locale, 40)) return null;
  if (typeof t.group !== 'string' || t.group.length > 200) return null; // Play slots have no group: ''
  if (t.position !== null && !(Number.isInteger(t.position) && (t.position as number) >= 0)) return null;
  return { appId: t.appId, store: t.store, type: t.type, group: t.group, locale: t.locale, position: t.position as number | null };
}

// A frame's tags: a JSON array since protocol 3, a single object before. Invalid entries are dropped, and only the
// last tag per app is kept.
export function readTags(n: BaseNode): SlotTag[] {
  const raw = n.getSharedPluginData(TAG_NAMESPACE, TAG_KEY);
  if (!raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return []; }
  const byApp = new Map<string, SlotTag>();
  for (const x of Array.isArray(parsed) ? parsed : [parsed]) { const t = parseTag(x); if (t) byApp.set(t.appId, t); }
  return [...byApp.values()];
}

export function writeTags(n: BaseNode, tags: SlotTag[]) {
  n.setSharedPluginData(TAG_NAMESPACE, TAG_KEY, tags.length ? JSON.stringify(tags) : '');
}

