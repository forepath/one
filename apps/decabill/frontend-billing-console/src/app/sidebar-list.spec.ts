import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Provider, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { FrameUrlStore, NavigationStore } from '@decabill/platform-console';
import {
  BillingCapabilitiesFacade,
  CartFacade,
  ContributorNavigationFacade,
  CustomerProfileFacade,
  CustomerServicesFacade,
  EmployeeProfileFacade,
  OffersFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { CONSOLE_FRAME_HOST } from '@forepath/decabill/frontend/util-contributor-host';
import { AuthenticationFacade, IDENTITY_AUTH_ENVIRONMENT } from '@forepath/identity/frontend';
import { NEVER, of } from 'rxjs';

import { createAppRoutes } from './app.routes';

// Jest cannot load the JSON file with the names of the countries.
jest.mock('i18n-iso-countries/langs/en.json', () => ({ locale: 'en', countries: {} }), { virtual: true });

// Jest cannot load the bundle of the editor.
jest.mock('monaco-editor', () => ({ editor: { setModelLanguage: jest.fn() } }));

const LIST = join(__dirname, '../../sidebar-list.txt');

interface Viewer {
  name: string;
  isAdmin: boolean;
  isManager: boolean;
  /** Tenant with every function switched on. */
  hasAllFunctions: boolean;
  signIn: 'users' | 'api-key';
}

const VIEWERS: Viewer[] = [
  { name: 'admin, all functions', isAdmin: true, isManager: true, hasAllFunctions: true, signIn: 'users' },
  { name: 'admin', isAdmin: true, isManager: true, hasAllFunctions: false, signIn: 'users' },
  { name: 'manager, all functions', isAdmin: false, isManager: true, hasAllFunctions: true, signIn: 'users' },
  { name: 'customer', isAdmin: false, isManager: false, hasAllFunctions: false, signIn: 'users' },
  { name: 'admin with API key', isAdmin: true, isManager: true, hasAllFunctions: false, signIn: 'api-key' },
];
/** An object whose observables never answer, apart from the given ones. */
const silent = (values: Record<string, unknown>) =>
  new Proxy(values, { get: (target, name) => target[String(name)] ?? NEVER });

/** The providers that fill the frame, out of those of the console. */
function listFrameProviders(): Provider[] {
  const [{ providers = [] }] = createAppRoutes({ parts: [], problems: new Map() });

  return (providers as (Provider & { provide?: unknown; useExisting?: Type<unknown> })[]).flatMap((provider) => {
    if (provider.provide === CONSOLE_FRAME_HOST && provider.useExisting) return [provider, provider.useExisting];

    return String(provider.provide).includes('CONTRIBUTOR_UI_MODULES') ? [provider] : [];
  });
}

function createNavigation({ isAdmin, isManager, hasAllFunctions, signIn }: Viewer): NavigationStore {
  const provide = (token: unknown, values: Record<string, unknown> = {}) => ({
    provide: token,
    useValue: silent(values),
  });

  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      ...listFrameProviders(),
      FrameUrlStore,
      NavigationStore,
      provide(AuthenticationFacade, {
        isAuthenticated$: of(true),
        canAccessBillingAdministration$: of(isManager),
        canAccessAdminOnlyAdministration$: of(isAdmin),
      }),
      provide(BillingCapabilitiesFacade, {
        datevExportEnabled$: of(hasAllFunctions),
        globalViewsAllowed$: of(hasAllFunctions),
        accountingEnabled$: of(hasAllFunctions),
      }),
      provide(CustomerProfileFacade, { getCustomerProfile$: () => NEVER }),
      provide(OffersFacade, { getPendingBadgeCount$: () => NEVER }),
      provide(EmployeeProfileFacade),
      provide(CartFacade),
      provide(CustomerServicesFacade),
      provide(ContributorNavigationFacade),
      { provide: Router, useValue: { url: '/dashboard', events: NEVER } },
      { provide: IDENTITY_AUTH_ENVIRONMENT, useValue: { authentication: { type: signIn } } },
    ],
  });

  return TestBed.inject(NavigationStore);
}

describe('sidebar', () => {
  // Every difference has to be intended: UPDATE_SIDEBAR_LIST=true writes the file again.
  it('has the same entries in the same order as in sidebar-list.txt', () => {
    const lines = VIEWERS.flatMap((viewer) => [
      `# ${viewer.name}`,
      ...createNavigation(viewer)
        .searchEntries()
        .map(({ item, group }) => JSON.stringify({ group, ...item })),
    ]);

    if (process.env['UPDATE_SIDEBAR_LIST'] === 'true' && !process.env['CI'])
      writeFileSync(LIST, `${lines.join('\n')}\n`);

    expect(lines).toEqual(readFileSync(LIST, 'utf8').trim().split('\n'));
  });
});
