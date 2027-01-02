import { DOCUMENT, inject, Injectable, signal } from '@angular/core';

/** Runtime API of the editor. Types only: a runtime import would load the editor with the importing route. */
export type MonacoApi = typeof import('monaco-editor');

export type MonacoLoadState = 'idle' | 'loading' | 'ready' | 'failed';

/** Same location `ngx-monaco-editor-v2` uses by default, relative to the base href of the locale. */
const MONACO_BASE_URL = './assets/monaco/min/vs';

interface AmdRequire {
  (modules: string[], onLoad: () => void, onError: (error: unknown) => void): void;
  config?: (options: { paths: Record<string, string> }) => void;
  reset?: () => void;
}

type MonacoWindow = Window & { monaco?: MonacoApi; require?: AmdRequire };

/**
 * Loads the bundled Monaco editor the first time an editor is displayed.
 *
 * Render `ngx-monaco-editor` only once {@link state} is `ready`: it then reuses the loaded `window.monaco`, so editors,
 * themes and languages share one instance.
 */
@Injectable({ providedIn: 'root' })
export class MonacoLoaderService {
  private readonly document = inject(DOCUMENT);

  private readonly stateSignal = signal<MonacoLoadState>('idle');
  private readonly monacoSignal = signal<MonacoApi | null>(null);

  readonly state = this.stateSignal.asReadonly();
  readonly monaco = this.monacoSignal.asReadonly();

  /** Starts loading; does nothing while loading or once loaded, and tries again after a failure. */
  load(): void {
    const state = this.stateSignal();

    if (state === 'loading' || state === 'ready') {
      return;
    }

    this.stateSignal.set('loading');
    this.loadApi(state === 'failed').then(
      (monaco) => {
        this.monacoSignal.set(monaco);
        this.stateSignal.set('ready');
      },
      (error: unknown) => {
        console.error('Monaco editor could not be loaded', error);
        this.stateSignal.set('failed');
      },
    );
  }

  private async loadApi(isRetry: boolean): Promise<MonacoApi> {
    const view = this.document.defaultView as unknown as MonacoWindow | null;

    if (!view) {
      throw new Error('No window');
    }

    if (view.monaco) {
      return view.monaco;
    }

    if (!view.require?.config) {
      await this.appendLoaderScript();
    } else if (isRetry) {
      // The AMD loader remembers failed modules; without a reset it would not request them again.
      view.require.reset?.();
    }

    const amdRequire = view.require;

    if (!amdRequire?.config) {
      throw new Error('AMD loader missing');
    }

    amdRequire.config({ paths: { vs: MONACO_BASE_URL } });
    await new Promise<void>((resolve, reject) => amdRequire(['vs/editor/editor.main'], resolve, reject));

    if (!view.monaco) {
      throw new Error('Monaco API missing');
    }

    return view.monaco;
  }

  private appendLoaderScript(): Promise<void> {
    return new Promise((resolve, reject) => {
      const script = this.document.createElement('script');

      script.src = `${MONACO_BASE_URL}/loader.js`;
      script.addEventListener('load', () => resolve());
      script.addEventListener('error', () => {
        script.remove();
        reject(new Error('AMD loader could not be loaded'));
      });
      this.document.body.appendChild(script);
    });
  }
}
