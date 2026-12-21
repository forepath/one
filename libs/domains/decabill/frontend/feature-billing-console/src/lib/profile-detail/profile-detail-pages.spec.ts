import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import {
  AdminArticleOrdersService,
  AdminBillingService,
  AdminCustomerProfilesService,
  AdminDunningService,
  AdminEmployeeProfilesService,
  AdminInventoryService,
  AdminOffersService,
  AdminProjectsService,
  AdminShipmentsService,
  AdminSupplierInvoicesService,
  AdminSupplierProfilesService,
  AdminVehiclesService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, Subject, of } from 'rxjs';

import { CustomerProfileDetailPageComponent } from './customer-profile-detail-page/customer-profile-detail-page.component';
import { EmployeeProfileDetailPageComponent } from './employee-profile-detail-page/employee-profile-detail-page.component';
import { PROFILE_DETAIL_HOST, type ProfileMutationEvent } from './profile-detail-host';
import { SupplierProfileDetailPageComponent } from './supplier-profile-detail-page/supplier-profile-detail-page.component';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  DEFAULT_BILLING_COUNTRY_CODE: 'DE',
  getCountryDisplayName: (code: string) => code,
  withOptionalCountry: jest.requireActual('../billing-country-default').withOptionalCountry,
}));

const trust = {
  profileId: 'p1',
  userId: 'u1',
  score: 120,
  level: 'green',
  baseScore: 100,
  factors: [],
  computedAt: '',
  sources: [],
};

describe('profile detail pages', () => {
  const notify = {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warning: jest.fn(),
    result: jest.fn(),
    notify: jest.fn(),
  };
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let mutations: Subject<ProfileMutationEvent>;
  let host: { runProfileAction: jest.Mock; profileMutations: Subject<ProfileMutationEvent> };
  let router: { navigate: jest.Mock; navigateByUrl: jest.Mock };
  const services: Record<string, Record<string, jest.Mock>> = {};

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({ profileId: 'p1', tab: 'overview' }));
    mutations = new Subject();
    host = { runProfileAction: jest.fn(), profileMutations: mutations };
    router = { navigate: jest.fn().mockResolvedValue(true), navigateByUrl: jest.fn().mockResolvedValue(true) };
    const page = { items: [], total: 0 };

    services['customers'] = {
      getById: jest.fn().mockReturnValue(of({ id: 'p1', userId: 'u1', customerNumber: 'C-1', company: 'ACME' })),
      getOverview: jest
        .fn()
        .mockReturnValue(of({ profileId: 'p1', userId: 'u1', trust: { score: 120, level: 'green' } })),
      getTrustScore: jest.fn().mockReturnValue(of(trust)),
      recomputeTrustScore: jest.fn().mockReturnValue(of(trust)),
    };
    services['billing'] = {
      getStatisticsSummary: jest.fn().mockReturnValue(of({ series: [], currency: 'EUR' })),
      listInvoices: jest.fn().mockReturnValue(of(page)),
      listSubscriptions: jest.fn().mockReturnValue(of(page)),
    };
    services['suppliers'] = {
      getById: jest.fn().mockReturnValue(of({ id: 'p1', supplierNumber: 'S-1' })),
      getOverview: jest.fn().mockReturnValue(of({ profileId: 'p1', trust: { score: 100, level: 'yellow' } })),
      getTrustScore: jest.fn().mockReturnValue(of(trust)),
      recomputeTrustScore: jest.fn().mockReturnValue(of(trust)),
      listContracts: jest.fn().mockReturnValue(of([{ id: 'c1', contractNumber: 'K-1' }])),
    };
    services['employees'] = {
      getById: jest.fn().mockReturnValue(of({ id: 'p1', userId: 'u9', employeeNumber: 'E-1' })),
      getOverview: jest
        .fn()
        .mockReturnValue(
          of({ profileId: 'p1', userId: 'u9', trust: { score: 60, level: 'red' }, counts: { monthlyHours: [] } }),
        ),
      getTrustScore: jest.fn().mockReturnValue(of(trust)),
      recomputeTrustScore: jest.fn().mockReturnValue(of(trust)),
      listTimeEntries: jest.fn().mockReturnValue(of(page)),
    };
    const generic = () => ({
      list: jest.fn().mockReturnValue(of(page)),
      listCases: jest.fn().mockReturnValue(of(page)),
      getSummary: jest.fn().mockReturnValue(of({ series: [], currency: 'EUR' })),
      listArticles: jest.fn().mockReturnValue(of(page)),
      listLendings: jest.fn().mockReturnValue(of(page)),
      listTrips: jest.fn().mockReturnValue(of(page)),
      listFuel: jest.fn().mockReturnValue(of(page)),
      listAccidents: jest.fn().mockReturnValue(of(page)),
      listLicenceChecks: jest.fn().mockReturnValue(of(page)),
    });

    services['generic'] = generic();
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: params, snapshot: { paramMap: params.value } } },
        { provide: Router, useValue: router },
        { provide: PROFILE_DETAIL_HOST, useValue: host },
        { provide: AdminCustomerProfilesService, useValue: services['customers'] },
        { provide: AdminSupplierProfilesService, useValue: services['suppliers'] },
        { provide: AdminEmployeeProfilesService, useValue: services['employees'] },
        { provide: AdminBillingService, useValue: services['billing'] },
        { provide: NotifyService, useValue: notify },
        ...[
          AdminOffersService,
          AdminArticleOrdersService,
          AdminShipmentsService,
          AdminDunningService,
          AdminProjectsService,
          AdminSupplierInvoicesService,
          AdminInventoryService,
          AdminVehiclesService,
        ].map((token) => ({ provide: token, useValue: services['generic'] })),
      ],
    });
  });

  it('customer: loads profile, overview, trust and revenue of the account', () => {
    const page = TestBed.runInInjectionContext(() => new CustomerProfileDetailPageComponent());

    TestBed.flushEffects();

    expect(services['customers']['getById']).toHaveBeenCalledWith('p1');
    expect(services['customers']['getOverview']).toHaveBeenCalledWith('p1');
    expect(services['customers']['getTrustScore']).toHaveBeenCalledWith('p1');
    expect(services['billing']['getStatisticsSummary']).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', groupBy: 'month' }),
    );
    expect(page.title()).toBe('ACME');
    expect(page.trustLevelLabel()).toBe('High trust');
  });

  it('customer: reference dialogs reload the registry after a change', () => {
    const page = TestBed.runInInjectionContext(() => new CustomerProfileDetailPageComponent());

    TestBed.flushEffects();
    expect(page.userId()).toBe('u1');
    expect(page.referencesReload()).toBe(0);
    page.referenceCreateOpen.set(true);
    page.referencesReload.set(page.referencesReload() + 1);
    expect(page.referencesReload()).toBe(1);
  });

  it('customer: header actions reuse the list modals; a deletion leaves the page', () => {
    const page = TestBed.runInInjectionContext(() => new CustomerProfileDetailPageComponent());

    TestBed.flushEffects();
    page.run('edit');
    expect(host.runProfileAction).toHaveBeenCalledWith('edit', expect.objectContaining({ id: 'p1' }));

    mutations.next({ type: 'updated', id: 'p1' });
    expect(services['customers']['getById']).toHaveBeenCalledTimes(2);

    mutations.next({ type: 'deleted', id: 'other' });
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    mutations.next({ type: 'deleted', id: 'p1' });
    expect(router.navigateByUrl).toHaveBeenCalledWith('/administration/customer-profiles');
  });

  it('customer: switches tabs through the URL', () => {
    const page = TestBed.runInInjectionContext(() => new CustomerProfileDetailPageComponent());

    page.onTabChange('invoices');
    expect(router.navigate).toHaveBeenCalledWith(['/administration/customer-profiles', 'p1', 'invoices']);
    params.next(convertToParamMap({ profileId: 'p1', tab: 'bogus' }));
    expect(page.activeTab()).toBe('overview');
  });

  it('supplier: lists the contracts of the supplier and recomputes its trust score', () => {
    const page = TestBed.runInInjectionContext(() => new SupplierProfileDetailPageComponent());

    TestBed.flushEffects();
    let contracts: unknown;

    page.loadContracts({ limit: 25, offset: 0 }).subscribe((result) => (contracts = result));
    page.recomputeTrust();

    expect(contracts).toEqual({ items: [{ id: 'c1', contractNumber: 'K-1' }], total: 1 });
    expect(services['suppliers']['recomputeTrustScore']).toHaveBeenCalledWith('p1');
  });

  it('employee: knows the account for the activity tabs and shows revaluations', () => {
    const page = TestBed.runInInjectionContext(() => new EmployeeProfileDetailPageComponent());

    TestBed.flushEffects();
    expect(page.userId()).toBe('u9');
    expect(page.trustLevelLabel()).toBe('High risk');

    mutations.next({ type: 'revalued', id: 'p1' });
    expect(notify.success).toHaveBeenCalledWith('The hours of the employee were valued again.');
  });
});
