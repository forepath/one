import { TestBed } from '@angular/core/testing';

import { MonacoLoaderService } from './monaco-loader.service';

type AmdCall = { resolve: () => void; reject: (error: unknown) => void };

const flush = () => new Promise((resolve) => setTimeout(resolve));

describe('MonacoLoaderService', () => {
  const view = window as unknown as Record<string, unknown>;
  const api = { editor: {} };
  let service: MonacoLoaderService;
  let calls: AmdCall[];
  let amdRequire: jest.Mock & { config: jest.Mock; reset: jest.Mock };
  const loaderScripts = () => Array.from(document.querySelectorAll<HTMLScriptElement>('script[src$="loader.js"]'));

  beforeEach(() => {
    calls = [];
    amdRequire = Object.assign(
      jest.fn((_modules: string[], resolve: () => void, reject: (error: unknown) => void) => {
        calls.push({ resolve, reject });
      }),
      { config: jest.fn(), reset: jest.fn() },
    );
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    service = TestBed.inject(MonacoLoaderService);
  });

  afterEach(() => {
    delete view['monaco'];
    delete view['require'];
    loaderScripts().forEach((script) => script.remove());
    jest.restoreAllMocks();
  });

  it('requests nothing until an editor asks for it', () => {
    expect(service.state()).toBe('idle');
    expect(loaderScripts()).toHaveLength(0);
  });

  it('loads the bundled editor once for several editors', async () => {
    service.load();
    service.load();

    expect(service.state()).toBe('loading');
    expect(loaderScripts()).toHaveLength(1);
    expect(loaderScripts()[0].getAttribute('src')).toBe('./assets/monaco/min/vs/loader.js');

    view['require'] = amdRequire;
    loaderScripts()[0].dispatchEvent(new Event('load'));
    await flush();

    expect(amdRequire.config).toHaveBeenCalledWith({ paths: { vs: './assets/monaco/min/vs' } });
    expect(amdRequire.mock.calls[0][0]).toEqual(['vs/editor/editor.main']);

    view['monaco'] = api;
    calls[0].resolve();
    await flush();
    service.load();

    expect(service.state()).toBe('ready');
    expect(service.monaco()).toBe(api);
    expect(amdRequire).toHaveBeenCalledTimes(1);
  });

  it('reuses an editor that is already on the page', async () => {
    view['monaco'] = api;
    service.load();
    await flush();

    expect(service.state()).toBe('ready');
    expect(loaderScripts()).toHaveLength(0);
  });

  it('tries again after the loader script failed', async () => {
    service.load();
    loaderScripts()[0].dispatchEvent(new Event('error'));
    await flush();

    expect(service.state()).toBe('failed');
    expect(loaderScripts()).toHaveLength(0);

    service.load();

    expect(service.state()).toBe('loading');
    expect(loaderScripts()).toHaveLength(1);
  });

  it('resets the AMD loader before requesting a failed module again', async () => {
    view['require'] = amdRequire;
    service.load();
    await flush();

    expect(amdRequire.reset).not.toHaveBeenCalled();

    calls[0].reject(new Error('offline'));
    await flush();

    expect(service.state()).toBe('failed');

    service.load();
    await flush();

    expect(amdRequire.reset).toHaveBeenCalledTimes(1);

    view['monaco'] = api;
    calls[1].resolve();
    await flush();

    expect(service.state()).toBe('ready');
  });
});
