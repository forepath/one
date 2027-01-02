import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { TestBed } from '@angular/core/testing';
import { describePages } from '@forepath/shared/frontend/util-access';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';

import { createAppRoutes } from './app.routes';

// Jest cannot load the JSON file with the names of the countries.
jest.mock('i18n-iso-countries/langs/en.json', () => ({ locale: 'en', countries: {} }), { virtual: true });

// Jest cannot load the bundle of the editor.
jest.mock('monaco-editor', () => ({ editor: { setModelLanguage: jest.fn() } }));

const LIST = join(__dirname, '../../page-list.txt');

describe('pages of the console', () => {
  // Every difference has to be intended. The README of util-access says how to write the list again.
  it('have the same address and the same guards as in page-list.txt', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: ContributorInjectorsService, useValue: { loadProviders: async () => [] } }],
    });

    const pages = await describePages(createAppRoutes({ parts: [], problems: new Map() }), (load) =>
      TestBed.runInInjectionContext(load),
    );

    if (process.env['UPDATE_PAGE_LIST'] === 'true' && !process.env['CI']) writeFileSync(LIST, `${pages.join('\n')}\n`);

    expect(pages.length).toBeGreaterThan(150);
    expect(pages).toEqual(existsSync(LIST) ? readFileSync(LIST, 'utf8').trim().split('\n') : []);
  });
});
