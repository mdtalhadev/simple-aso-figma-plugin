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

export const PROTOCOL_VERSION = 1;
export const FIGMA_ORIGIN = 'https://www.figma.com';

// The hidden tag on a frame: setSharedPluginData('simpleaso', 'slot', JSON). Shared (not private) data so it
// survives the move from the development plugin id to the published one.
export const TAG_NAMESPACE = 'simpleaso';
export const TAG_KEY = 'slot';
export interface SlotTag { appId: string; store: 'play' | 'asc'; type: string; group: string; locale: string; position: number | null }

export interface FrameInfo { id: string; name: string; w: number; h: number; x: number; y: number; tag?: SlotTag }

// Each request type and the result it resolves with.
export interface Requests {
  hello: { req: Record<string, never>; res: { version: number; fileKey: string | null; editorType: string } };
  'token.get': { req: Record<string, never>; res: { token: string | null } };
  'token.set': { req: { token: string }; res: Record<string, never> };
  'token.clear': { req: Record<string, never>; res: Record<string, never> };
  openExternal: { req: { url: string }; res: Record<string, never> };
  resize: { req: { width: number; height: number }; res: Record<string, never> };
  getSelection: { req: Record<string, never>; res: { frames: FrameInfo[] } };
  // Streams one 'exported' event per node, then resolves with how many were sent.
  export: { req: { nodes: { id: string; scale: number }[] }; res: { count: number } };
  tag: { req: { nodeId: string; tag: SlotTag | null }; res: Record<string, never> };
  findTagged: { req: { appIds: string[] }; res: { frames: FrameInfo[] } };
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
