import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  CODE_EDITOR,
  CONTRIBUTOR_OFFERS,
  HAS_ACCOUNT_PASSWORD,
  PAGE_TABS,
} from '@forepath/decabill/frontend/util-contributor-host';
import { IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));
jest.mock('../monaco-editor-wrapper/monaco-editor-wrapper.component', () => ({
  MonacoEditorWrapperComponent: 'editor',
}));

import { CONTRIBUTOR_HOST_PROVIDERS } from './contributor-host.providers';
import { ContributorOffersService } from './contributor-offers.service';
import { ContributorPageTabComponent } from './contributor-page-tab/contributor-page-tab.component';
import { CONTRIBUTOR_UI_MODULES } from './contributor-ui.tokens';
import { CONTRIBUTOR_PAGE_TABS } from './contributor-ui.types';

@Component({ selector: 'framework-sample-tab', template: '' })
class SampleTabComponent {}

describe('CONTRIBUTOR_HOST_PROVIDERS', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ...CONTRIBUTOR_HOST_PROVIDERS,
        { provide: CONTRIBUTOR_UI_MODULES, useValue: [] },
        {
          provide: CONTRIBUTOR_PAGE_TABS,
          useValue: {
            swarms: [
              {
                id: 'apps',
                label: 'Applications',
                lazy: { ui: { key: 'sample' }, load: async () => SampleTabComponent },
              },
            ],
          },
        },
      ],
    });
  });

  it('gives the code editor, which is loaded on demand', async () => {
    expect(await TestBed.inject(CODE_EDITOR)()).toBe('editor');
  });

  it('gives the tabs that others add to a page', () => {
    const tabs = TestBed.inject(PAGE_TABS);

    expect(tabs.list('swarms').map(({ id, label }) => [id, label])).toEqual([['apps', 'Applications']]);
    expect(tabs.list('networks')).toEqual([]);
    expect(tabs.view).toBe(ContributorPageTabComponent);
  });

  it('gives what contributors offer to each other', () => {
    expect(TestBed.inject(CONTRIBUTOR_OFFERS)).toBe(TestBed.inject(ContributorOffersService));
  });

  it.each([
    ['users', true],
    ['keycloak', false],
    ['api-key', false],
  ])('knows whether accounts have a password of their own (%s)', (type, expected) => {
    TestBed.overrideProvider(IDENTITY_AUTH_ENVIRONMENT, { useValue: { authentication: { type } } });

    expect(TestBed.inject(HAS_ACCOUNT_PASSWORD)).toBe(expected);
  });
});
