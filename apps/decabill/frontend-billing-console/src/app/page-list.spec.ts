import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describePages } from '@forepath/shared/frontend/util-access';

import { createAppRoutes } from './app.routes';

// Jest cannot load the JSON file with the names of the countries.
jest.mock('i18n-iso-countries/langs/en.json', () => ({ locale: 'en', countries: {} }), { virtual: true });

// Jest cannot load the bundle of the editor.
jest.mock('monaco-editor', () => ({ editor: { setModelLanguage: jest.fn() } }));

const LIST = join(__dirname, '../../page-list.txt');

describe('pages of the console', () => {
  // Every difference has to be intended. The README of util-access says how to write the list again.
  it('have the same address and the same guards as in page-list.txt', async () => {
    const pages = await describePages(createAppRoutes({ parts: [], problems: new Map() }));

    if (process.env['UPDATE_PAGE_LIST'] === 'true' && !process.env['CI']) writeFileSync(LIST, `${pages.join('\n')}\n`);

    expect(pages.length).toBeGreaterThan(150);
    expect(pages).toEqual(existsSync(LIST) ? readFileSync(LIST, 'utf8').trim().split('\n') : []);
  });
});
