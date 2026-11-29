/** Runtime loader for untyped `@novnc/novnc` (no published typings). */

export type NovncRfbInstance = {
  scaleViewport: boolean;
  resizeSession: boolean;
  clipViewport: boolean;
  disconnect(): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
};

export type NovncRfbConstructor = new (
  target: HTMLElement,
  urlOrChannel: string | WebSocket,
  options?: {
    shared?: boolean;
    credentials?: { password?: string; username?: string; target?: string };
    repeaterID?: string;
    wsProtocols?: string | string[];
  },
) => NovncRfbInstance;

type NovncRfbModule = { default?: NovncRfbConstructor | { default?: NovncRfbConstructor } };

/**
 * Picks the RFB class out of the imported module. `lib/rfb.js` is CommonJS (`exports.default = RFB`):
 * depending on the bundler's interop, `default` is the class itself or the whole `module.exports`
 * (Angular 22's esbuild does the latter).
 */
export function resolveNovncRfb(mod: NovncRfbModule): NovncRfbConstructor {
  const candidate = mod.default;
  const rfb = typeof candidate === 'function' ? candidate : candidate?.default;

  if (typeof rfb !== 'function') {
    throw new Error('noVNC RFB class not found in @novnc/novnc/lib/rfb.js');
  }

  return rfb;
}

export async function loadNovncRfb(): Promise<NovncRfbConstructor> {
  // Package ships JS only; keep a local constructor type instead of ambient augmentation.
  // @ts-expect-error TS7016 - @novnc/novnc has no declaration file
  const mod = await import('@novnc/novnc/lib/rfb.js');

  return resolveNovncRfb(mod as NovncRfbModule);
}
