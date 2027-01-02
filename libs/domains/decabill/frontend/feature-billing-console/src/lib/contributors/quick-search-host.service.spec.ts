import { TestBed } from '@angular/core/testing';
import { BillingCapabilitiesFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { QUICK_SEARCH_HOST, type QuickSearchHostApi } from '@forepath/decabill/frontend/util-contributor-host';
import { adminOnlyGuard, authGuard } from '@forepath/identity/frontend';
import { BehaviorSubject } from 'rxjs';

import { accountingGlobalAccessGuard } from '../guards/accounting-enabled.guard';

import { CONTRIBUTOR_HOST_PROVIDERS } from './contributor-host.providers';
import { CONTRIBUTOR_UI_MODULES } from './contributor-ui.tokens';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

describe('QuickSearchHostService', () => {
  const accountingGlobalAccess$ = new BehaviorSubject(false);
  const kind = { label: 'Alerts', icon: 'bell', link: () => ({ commands: ['/alerts'] }) };
  let host: QuickSearchHostApi;

  beforeEach(() => {
    accountingGlobalAccess$.next(false);
    TestBed.configureTestingModule({
      providers: [
        ...CONTRIBUTOR_HOST_PROVIDERS,
        { provide: BillingCapabilitiesFacade, useValue: { accountingGlobalAccess$ } },
        { provide: ENVIRONMENT, useValue: { billing: {} } },
        { provide: CONTRIBUTOR_UI_MODULES, useValue: [{ quickSearchKinds: () => ({ 'alerts.alert': kind }) }, {}] },
      ],
    });
    host = TestBed.inject(QUICK_SEARCH_HOST);
  });

  it('names kinds of the console and of add-ons', () => {
    expect(host.listKinds()).toMatchObject({ invoices: { icon: 'receipt' }, 'alerts.alert': kind });
  });

  it('brings other words for pages, and pages that the routes do not list', () => {
    expect(host.listPageTexts()['/invoices'].keywords).toContain('credit note');
    expect(host.listParameterPages()).toContain('/administration/dunning/cases');
  });

  it('opens only guards that let the person pass', () => {
    const closed = host.listOpenGuards({ isAdminOnlyOpen: false });

    expect([authGuard, adminOnlyGuard, accountingGlobalAccessGuard].map((guard) => closed.has(guard))).toEqual([
      true,
      false,
      false,
    ]);

    accountingGlobalAccess$.next(true);

    const open = host.listOpenGuards({ isAdminOnlyOpen: true });

    expect([adminOnlyGuard, accountingGlobalAccessGuard].every((guard) => open.has(guard))).toBe(true);
  });

  it('knows which part of the console a page belongs to', () => {
    expect(['/invoices', '/administration/billing', '/settings/tokens'].map((path) => host.findPageArea(path))).toEqual(
      ['user', 'admin', 'shared'],
    );
  });
});
