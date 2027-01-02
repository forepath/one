import { VERSION } from '@angular/core';
import { registerContributorUi } from '@forepath/shared/frontend/util-contributor-ui';
import { SHARED_MODULES_SLOT } from '@forepath/shared/shared/util-contributor-contract';

import { CONSOLE_PARTS_ELEMENT_ID } from '../constants/console-parts.constants';
import type { ConsolePartsOptions, ListedConsolePart } from '../types/console-parts.types';

import { loadConsoleParts } from './load-console-parts.utils';

describe('loadConsoleParts', () => {
  const angular = `${VERSION.major}.${VERSION.minor}`;
  const listed = (key: string, values: Partial<ListedConsolePart> = {}): ListedConsolePart => ({
    key,
    displayName: key,
    version: '1.0.0',
    angular,
    hostApi: { decabill: 1 },
    languages: ['de', 'en'],
    url: `/console-parts/${key}`,
    ...values,
  });
  const list = (...parts: ListedConsolePart[]): void => {
    const element = document.createElement('script');

    element.type = 'application/json';
    element.id = CONSOLE_PARTS_ELEMENT_ID;
    element.textContent = JSON.stringify(parts);
    document.head.replaceChildren(element);
  };
  const partOf = (key: string) => registerContributorUi('contributor', 1, { key, displayName: () => key });
  const loadSharedModules = jest.fn(async () => ({ rxjs: 'the copy of the console' }));
  const importModule = jest.fn(async (url: string): Promise<unknown> => ({ default: partOf(url.split('/')[4]) }));
  const options: ConsolePartsOptions = {
    application: 'decabill',
    apiVersions: [2, 1],
    language: 'de-DE',
    loadSharedModules,
    importModule,
  };

  beforeEach(() => {
    document.head.replaceChildren();
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('loads nothing when there are no packages with pages', async () => {
    await expect(loadConsoleParts(options)).resolves.toEqual({ parts: [], problems: new Map() });
    expect(loadSharedModules).not.toHaveBeenCalled();
  });

  it('loads the parts in the language of the console and gives them its modules', async () => {
    list(listed('acme'), listed('other', { languages: ['en'] }));

    const { parts, problems } = await loadConsoleParts(options);

    expect(parts.map(({ key }) => key)).toEqual(['acme', 'other']);
    expect(problems.size).toBe(0);
    expect(importModule.mock.calls).toEqual([
      ['http://localhost/console-parts/acme/de/index.js'],
      ['http://localhost/console-parts/other/en/index.js'],
    ]);
    expect((globalThis as Record<symbol, unknown>)[Symbol.for(SHARED_MODULES_SLOT)]).toEqual({
      rxjs: 'the copy of the console',
    });
  });

  it('leaves out what does not fit or fails, and loads the others', async () => {
    importModule.mockRejectedValueOnce(new Error('broken'));
    importModule.mockResolvedValueOnce({ default: partOf('foreign') });
    list(
      listed('broken'),
      listed('renamed'),
      listed('old', { angular: '1.0' }),
      listed('new', { hostApi: { decabill: 3 } }),
      listed('agents', { hostApi: { agenstra: 1 } }),
      listed('acme'),
    );

    const { parts, problems } = await loadConsoleParts(options);

    expect(parts.map(({ key }) => key)).toEqual(['acme']);
    expect([...problems]).toEqual([
      ['broken', 'failed'],
      ['renamed', 'failed'],
      ['old', 'angular'],
      ['new', 'version'],
      ['agents', 'version'],
    ]);
  });

  it('never imports from another address than that of the console', async () => {
    list(listed('antivirus', { url: 'https://example.com/antivirus' }));

    const { parts, problems } = await loadConsoleParts({ ...options, importModule: undefined });

    expect(parts).toEqual([]);
    expect(problems.get('antivirus')).toBe('failed');
    expect(console.error).toHaveBeenCalledWith(expect.any(String), new Error('the address is not one of the console'));
  });
});
