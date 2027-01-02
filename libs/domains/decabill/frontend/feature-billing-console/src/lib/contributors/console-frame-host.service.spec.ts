import { TestBed } from '@angular/core/testing';
import {
  BillingCapabilitiesFacade,
  CartFacade,
  ContributorNavigationFacade,
  CustomerProfileFacade,
  CustomerServicesFacade,
  EmployeeProfileFacade,
  OffersFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { BehaviorSubject, of } from 'rxjs';

import { ConsoleFrameHostService } from './console-frame-host.service';
import { CONTRIBUTOR_UI_MODULES } from './contributor-ui.tokens';
import type { ContributorNavItem, ContributorUiModule } from './contributor-ui.types';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  getCountryDisplayName: (code: string) => code,
}));

const item = (path: string): ContributorNavItem => ({
  routerLink: [path],
  activePaths: [path],
  icon: 'bi-star',
  label: path,
  title: path,
});

describe('ConsoleFrameHostService', () => {
  const create = () => {
    const contributor: ContributorUiModule = {
      navItems: { customer: [item('/old')], admin: [item('/administration/old')] },
      navigation: [() => ({ admin: [{ group: 'finance', position: 5, item: item('/administration/sample') }] })],
      pages: { samples: { area: 'admin', routes: [], label: 'Samples' } },
    };
    const capabilities = {
      globalViewsAllowed$: of(true),
      datevExportEnabled$: of(false),
      accountingEnabled$: of(true),
      loadCapabilities: jest.fn(),
    };
    const profile$ = new BehaviorSubject<{ customerNumber: string } | null>(null);
    const customerProfile = {
      getCustomerProfile$: () => profile$,
      loadCustomerProfile: jest.fn(),
      clearCustomerProfile: jest.fn(),
    };
    const employeeProfile = {
      employeeNumber$: of('E-1'),
      loadEmployeeProfile: jest.fn(),
      clearEmployeeProfile: jest.fn(),
    };
    const offers = { getPendingBadgeCount$: () => of(2), loadOffersSummary: jest.fn(), clearOffers: jest.fn() };
    const cart = { panelOpen$: of(false), connect: jest.fn(), disconnect: jest.fn(), close: jest.fn() };
    const navigation = {
      customerEntries$: of([]),
      adminEntries$: of([{ id: 'samples', label: 'Samples' }, { id: 'unknown' }]),
      load: jest.fn(),
      clear: jest.fn(),
    };
    const services = { clear: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        ConsoleFrameHostService,
        { provide: CONTRIBUTOR_UI_MODULES, useValue: [contributor] },
        { provide: BillingCapabilitiesFacade, useValue: capabilities },
        { provide: CustomerProfileFacade, useValue: customerProfile },
        { provide: EmployeeProfileFacade, useValue: employeeProfile },
        { provide: OffersFacade, useValue: offers },
        { provide: CartFacade, useValue: cart },
        { provide: ContributorNavigationFacade, useValue: navigation },
        { provide: CustomerServicesFacade, useValue: services },
      ],
    });

    return {
      host: TestBed.inject(ConsoleFrameHostService),
      capabilities,
      profile$,
      customerProfile,
      employeeProfile,
      offers,
      cart,
      navigation,
      services,
    };
  };

  it('lists the pages of all areas and contributors', () => {
    const { host } = create();
    const links = host.listNavigation().flatMap(({ admin = [] }) => admin.map((entry) => entry.item.routerLink[0]));

    expect(links).toEqual(expect.arrayContaining(['/administration/overview', '/administration/sample']));
    expect(host.contributorItems.customer.map(({ label }) => label)).toEqual(['/old']);
    expect(host.contributorItems.modules()).toEqual([]);
    expect(host.contributorItems.admin().map(({ label }) => label)).toEqual(['/administration/old', 'Samples']);
    expect(host.functions()).toEqual({
      areGlobalViewsAllowed: true,
      isDatevExportEnabled: false,
      isAccountingEnabled: true,
    });
  });

  it('knows the numbers and the open offers', () => {
    const { host, profile$ } = create();

    expect(host.customerNumber()).toBeNull();
    profile$.next({ customerNumber: ' K-1 ' });
    expect(host.customerNumber()).toBe('K-1');
    profile$.next({ customerNumber: ' ' });
    expect(host.customerNumber()).toBeNull();
    expect(host.employeeNumber()).toBe('E-1');
    expect(host.hasOpenOffers()).toBe(true);
  });

  it('loads at sign-in and forgets at sign-out', () => {
    const { host, customerProfile, offers, navigation, cart, services, capabilities, employeeProfile } = create();

    host.openSession();
    expect(customerProfile.loadCustomerProfile).toHaveBeenCalled();
    expect(offers.loadOffersSummary).toHaveBeenCalledWith({ silent: true });
    expect(navigation.load).toHaveBeenCalled();
    expect(cart.connect).toHaveBeenCalled();

    host.openAdministration();
    host.loadEmployee();
    expect(capabilities.loadCapabilities).toHaveBeenCalled();
    expect(employeeProfile.loadEmployeeProfile).toHaveBeenCalled();

    host.closeCart();
    expect(cart.close).toHaveBeenCalled();
    host.closeSession();
    host.clearEmployee();
    host.disconnect();
    expect(customerProfile.clearCustomerProfile).toHaveBeenCalled();
    expect(offers.clearOffers).toHaveBeenCalled();
    expect(navigation.clear).toHaveBeenCalled();
    expect(services.clear).toHaveBeenCalled();
    expect(employeeProfile.clearEmployeeProfile).toHaveBeenCalled();
    expect(cart.disconnect).toHaveBeenCalledTimes(2);
  });
});
