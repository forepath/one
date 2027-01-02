import { Component, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';
import { consoleOffer } from '@forepath/shared/shared/util-contributor-contract';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

import { ContributorOffersService } from './contributor-offers.service';
import { CONTRIBUTOR_UI_MODULES } from './contributor-ui.tokens';

class Drafts {}

// Without `context`: with a signal input the mock above would come after the imports.
@Component({ selector: 'framework-sample-dialog', template: '' })
class SampleDialogComponent {}

const DRAFTS = consoleOffer<Drafts>('sample', 'drafts');
const DIALOG = consoleOffer<string>('sample', 'dialog');

describe('ContributorOffersService', () => {
  const ui = { key: 'sample', state: async () => [Drafts] };
  const service = jest.fn(async () => Drafts);
  const dialog = jest.fn(async () => SampleDialogComponent);
  let offers: ContributorOffersService;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        ContributorInjectorsService,
        ContributorOffersService,
        {
          provide: CONTRIBUTOR_UI_MODULES,
          useValue: [
            {},
            {
              offers: [
                { offer: DRAFTS, service, ui },
                { offer: DIALOG, dialog, ui },
              ],
            },
          ],
        },
      ],
    });
    offers = TestBed.inject(ContributorOffersService);
  });

  it('gives the service from the state of its contributor, always the same one', async () => {
    expect([service.mock.calls, dialog.mock.calls]).toEqual([[], []]);

    const drafts = await offers.find(DRAFTS);

    expect(drafts).toBeInstanceOf(Drafts);
    expect(await offers.find(DRAFTS)).toBe(drafts);
  });

  it('gives the dialog with the injector of its contributor', async () => {
    const loaded = await offers.findDialog(DIALOG);

    expect(loaded?.component).toBe(SampleDialogComponent);
    expect(loaded?.environmentInjector).toBe(await TestBed.inject(ContributorInjectorsService).load(ui));
    expect(loaded?.environmentInjector).not.toBe(TestBed.inject(EnvironmentInjector));
  });

  it('answers with nothing when nobody offers it, or something else under that name', async () => {
    expect([
      await offers.find(consoleOffer('missing', 'drafts')),
      await offers.findDialog(consoleOffer('a', 'b')),
    ]).toEqual([null, null]);
    expect([await offers.find(DIALOG), await offers.findDialog(DRAFTS)]).toEqual([null, null]);
  });
});
