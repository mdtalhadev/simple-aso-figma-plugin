// Messages between the /figma-plugin page and the Figma plugin's sandbox code (SRS FR-39).
//
// KEEP IN SYNC: the plugin repo (simple-aso-figma-plugin) has a copy of this file as src/protocol.ts.
// Change both together and bump PROTOCOL_VERSION when a message changes shape.
//
// Transport (Figma docs "Creating a user interface", non-null origin iframes, read 2026-12-04):
//   page -> sandbox:  parent.postMessage({ pluginMessage: <Envelope>, pluginId }, 'https://www.figma.com')
//   sandbox -> page:  figma.ui.postMessage(<Reply | PluginEvent>, { origin: <web app origin> }); the page reads
//                     event.data.pluginMessage
// The page learns the pluginId from its own URL: the sandbox opens <web app>/figma-plugin?pid=<figma.pluginId>.

export const PROTOCOL_VERSION = 3; // 2: scaffold, generate, addLanguages, copyToAll (step 8). 3: a frame has `tags`, one per app (step 9)
// makeSizes, openScaffold, pageFrames and select were added to 3 without a bump: nothing else changed shape, and an older plugin answers "Unknown request".
export const FIGMA_ORIGIN = 'https://www.figma.com';

// The hidden tags on a frame: setSharedPluginData('simpleaso', 'slot', JSON array of SlotTag), at most one per app,
// so a frame sent to an iOS and an Android app remembers both. (Before version 3 it held one SlotTag object; the
// sandbox still reads that.) Shared (not private) data so it survives the move from the development plugin id to the
// published one.
export const TAG_NAMESPACE = 'simpleaso';
export const TAG_KEY = 'slot';
export interface SlotTag { appId: string; store: 'play' | 'asc'; type: string; group: string; locale: string; position: number | null }

// Generate (step 8). One slot to scaffold: frames are made at the slot's exact pixel size (export scale 1), named
// <platform>/<device>/<locale>[/<nn>] and tagged. `numbered`: the slot holds several images, so names get a position.
export interface GenSlot { appId: string; store: 'play' | 'asc'; type: string; group: string; device: string; label: string; width: number; height: number; count: number; numbered: boolean }
// One language section: the slots (indexes into the page's slot list) whose app has this language.
export interface GenSection { locale: string; slots: number[] }
// The scaffold page's own record, kept on the page as shared plugin data (key 'page').
export interface ScaffoldInfo { pageId: string; name: string; appIds: string[]; baseLocale: string; slots: GenSlot[]; locales: string[] }
export const PAGE_KEY = 'page';
export const SECTION_KEY = 'section';

// Make sizes: a scaled copy of each selected frame at another store size, made next to it on the same
// page. Each copy carries 'madeFrom' = "<source id>|<appId>|<type>|<group>" so running it again skips it.
export interface SizeTarget { appId: string; store: 'play' | 'asc'; type: string; group: string; device: string; label: string; width: number; height: number; numbered: boolean }
export const MADE_FROM_KEY = 'madeFrom';

export interface FrameInfo { id: string; name: string; w: number; h: number; x: number; y: number; tags?: SlotTag[] }

// Each request type and the result it resolves with.
export interface Requests {
  hello: { req: Record<string, never>; res: { version: number; fileKey: string | null; editorType: string } };
  'token.get': { req: Record<string, never>; res: { token: string | null } };
  'token.set': { req: { token: string }; res: Record<string, never> };
  'token.clear': { req: Record<string, never>; res: Record<string, never> };
  openExternal: { req: { url: string }; res: Record<string, never> };
  resize: { req: { width: number; height: number }; res: Record<string, never> };
  getSelection: { req: Record<string, never>; res: { frames: FrameInfo[] } };
  // Every frame on the open page that could be a picture for a store (the same frames a selection can hold), so the
  // page can say how many fit and offer to select them.
  pageFrames: { req: Record<string, never>; res: { frames: FrameInfo[] } };
  // Selects these frames on the open page, as if the person had clicked them, and shows them.
  select: { req: { nodeIds: string[] }; res: { count: number } };
  // Streams one 'exported' event per node, then resolves with how many were sent.
  export: { req: { nodes: { id: string; scale: number }[] }; res: { count: number } };
  // Sets the frame's tag for tag.appId (its tags for other apps stay). null removes all of the frame's tags.
  tag: { req: { nodeId: string; tag: SlotTag | null }; res: Record<string, never> };
  // Every frame in the file with a tag for one of these apps (on any page). Its `tags` keep only those apps' tags.
  findTagged: { req: { appIds: string[] }; res: { frames: FrameInfo[] } };
  // The AppCrest page for exactly these apps, if there is one.
  scaffold: { req: { appIds: string[] }; res: { page: ScaffoldInfo | null } };
  // Creates the page with one section per language (refused if the page exists), without switching to it. Streams 'progress'.
  generate: { req: { pageName: string; appIds: string[]; baseLocale: string; slots: GenSlot[]; sections: GenSection[] }; res: { page: ScaffoldInfo; frames: number } };
  // Switches Figma to the AppCrest page for exactly these apps and zooms to its first section. Generate itself
  // stays on the current page, so the person decides when to go there.
  openScaffold: { req: { appIds: string[] }; res: Record<string, never> };
  // Adds sections for languages the page doesn't have yet, with the page's own slots. Streams 'progress'.
  addLanguages: { req: { appIds: string[]; sections: GenSection[] }; res: { page: ScaffoldInfo; added: string[]; frames: number } };
  // Copies the base language's frame contents into the same frame (app, slot, position) of every other language.
  // A frame that already has content is only replaced with overwrite. dryRun counts without changing anything.
  copyToAll: { req: { appIds: string[]; baseLocale: string; overwrite: boolean; dryRun: boolean }; res: { copied: number; replaced: number; kept: number; noBase: number } };
  // For each source frame (in this order) and each target: a new frame at the target size, below the sources in the
  // same parent, one row per target, with the source scaled to fit and centred. With a locale, each copy is named
  // <platform>/<device>/<locale>[/<nn>] and tagged (nn = the source's place in `sources`). Existing copies are
  // skipped. The new frames are selected. Streams 'progress'.
  makeSizes: { req: { sources: string[]; targets: SizeTarget[]; locale: string | null }; res: { made: number; skipped: number; nodeIds: string[] } };
}
export type RequestType = keyof Requests;

// What the page posts (inside pluginMessage).
export interface Envelope<T extends RequestType = RequestType> { v: number; id: number; type: T; req: Requests[T]['req'] }
// What the sandbox answers.
export type Reply = { v: number; id: number; ok: true; res: unknown } | { v: number; id: number; ok: false; error: string };
// Things the sandbox sends without being asked.
export type PluginEvent =
  | { v: number; event: 'selection'; frames: FrameInfo[] }
  | { v: number; event: 'exported'; requestId: number; nodeId: string; bytes: Uint8Array }
  | { v: number; event: 'progress'; requestId: number; done: number; total: number; label?: string };

export const isReply = (m: unknown): m is Reply => !!m && typeof m === 'object' && typeof (m as Reply).id === 'number' && typeof (m as Reply).ok === 'boolean';
export const isEvent = (m: unknown): m is PluginEvent => !!m && typeof m === 'object' && typeof (m as PluginEvent).event === 'string';
