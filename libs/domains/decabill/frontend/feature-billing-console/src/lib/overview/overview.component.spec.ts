import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { OWN_CUSTOMER } from '@decabill/profiles-api';
import {
  ContributorNavigationFacade,
  BackordersFacade,
  BillingDashboardSocketFacade,
  InvoicesFacade,
  ShipmentsFacade,
  ShopFacade,
  ProjectsFacade,
  SubscriptionItemsService,
  SubscriptionServerInfoFacade,
  SubscriptionsFacade,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { offeredToken } from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { OverviewComponent } from './overview.component';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));
jest.mock('ng-apexcharts', () => {
  const { NgModule } = jest.requireActual('@angular/core');

  @NgModule({})
  class NgApexchartsModule {}

  return { NgApexchartsModule };
});

/** Facade / service stub: unknown members are spies returning `of([])` that can also be subscribed to. */
function stub(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return new Proxy(overrides, {
    get: (target, key) => {
      if (typeof key !== 'string' || key === 'then') return undefined;

      if (!(key in target)) {
        const fn = jest.fn(() => of([]));

        Object.assign(fn, {
          subscribe: (...args: unknown[]) => (of([]).subscribe as (...a: unknown[]) => unknown)(...args),
          pipe: (...ops: unknown[]) => (of([]).pipe as (...o: unknown[]) => unknown)(...ops),
        });
        target[key] = fn;
      }

      return target[key];
    },
  });
}

const instance = (sub: string, status: string) => ({
  subscription: { id: sub, number: `SUB-${sub}`, planId: 'p' },
  itemId: `item-${sub}`,
  provisioningStatus: 'active',
  serverInfo: { status, metadata: {}, publicIp: '192.0.2.1' },
  sshAccessGranted: false,
});

describe('OverviewComponent (cloud instances bulk actions)', () => {
  let service: Record<string, jest.Mock>;
  let component: OverviewComponent;
  let notify: Record<string, jest.Mock>;

  beforeEach(() => {
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    service = { startServer: jest.fn(), stopServer: jest.fn(), restartServer: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        DatePipe,
        { provide: ENVIRONMENT, useValue: { billing: {} } },
        { provide: Router, useValue: { navigateByUrl: jest.fn(), navigate: jest.fn() } },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
        { provide: ContributorNavigationFacade, useValue: { customerEntries$: of([]) } },
        { provide: SubscriptionItemsService, useValue: stub(service) },
        {
          provide: SubscriptionServerInfoFacade,
          useValue: stub({
            getSubscriptionsWithServerInfo$: jest.fn(() =>
              of([instance('a', 'running'), instance('b', 'running'), instance('c', 'off')]),
            ),
            loadOverviewServerInfo: jest.fn(),
          }),
        },
        { provide: SubscriptionsFacade, useValue: stub() },
        { provide: BillingDashboardSocketFacade, useValue: stub() },
        { provide: BackordersFacade, useValue: stub() },
        { provide: ProjectsFacade, useValue: stub() },
        {
          provide: offeredToken(OWN_CUSTOMER),
          useValue: {
            profile$: of(null),
            loading$: of(false),
            isUpdating$: of(false),
            isComplete$: of(false),
            load: jest.fn(),
            clear: jest.fn(),
          },
        },
        { provide: InvoicesFacade, useValue: stub() },
        { provide: ShopFacade, useValue: stub() },
        { provide: ShipmentsFacade, useValue: stub({ summary$: of(null), summaryFailed$: of(false) }) },
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new OverviewComponent());
  });

  it('bulk Stop stops only running servers, per-item results incl. denied', async () => {
    service['stopServer'].mockImplementation((sub: string) =>
      sub === 'b' ? throwError(() => ({ status: 403 })) : of({}),
    );
    component.selected.set(['a:item-a', 'b:item-b', 'c:item-c']);

    await component.runServerBulk('stop');

    expect(service['stopServer']).toHaveBeenCalledTimes(2);
    expect(service['stopServer']).toHaveBeenCalledWith('a', 'item-a');
    const summary = notify['result'].mock.calls[0][0];

    expect(summary.message).toContain('1 done');
    expect(summary.message).toContain('1 not allowed');
    expect(component.selected()).toEqual([]);
  });

  it('bulk Start starts only powered-off servers', async () => {
    service['startServer'].mockReturnValue(of({}));
    component.selected.set(['a:item-a', 'c:item-c']);

    await component.runServerBulk('start');

    expect(service['startServer']).toHaveBeenCalledTimes(1);
    expect(service['startServer']).toHaveBeenCalledWith('c', 'item-c');
    expect(notify['result']).toHaveBeenCalledWith(expect.objectContaining({ tone: 'success' }));
  });
});

describe('OverviewComponent (instances pager, X-12)', () => {
  const create = (instances: unknown[]) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        DatePipe,
        { provide: ENVIRONMENT, useValue: { billing: {} } },
        { provide: Router, useValue: { navigateByUrl: jest.fn(), navigate: jest.fn() } },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
        { provide: ContributorNavigationFacade, useValue: { customerEntries$: of([]) } },
        { provide: SubscriptionItemsService, useValue: stub() },
        {
          provide: SubscriptionServerInfoFacade,
          useValue: stub({
            getSubscriptionsWithServerInfo$: jest.fn(() => of(instances)),
            loadOverviewServerInfo: jest.fn(),
          }),
        },
        { provide: SubscriptionsFacade, useValue: stub({ getHasMore$: jest.fn(() => of(true)) }) },
        { provide: BillingDashboardSocketFacade, useValue: stub() },
        { provide: BackordersFacade, useValue: stub() },
        { provide: ProjectsFacade, useValue: stub() },
        {
          provide: offeredToken(OWN_CUSTOMER),
          useValue: {
            profile$: of(null),
            loading$: of(false),
            isUpdating$: of(false),
            isComplete$: of(false),
            load: jest.fn(),
            clear: jest.fn(),
          },
        },
        { provide: InvoicesFacade, useValue: stub() },
        { provide: ShopFacade, useValue: stub() },
        { provide: ShipmentsFacade, useValue: stub({ summary$: of(null), summaryFailed$: of(false) }) },
      ],
    });

    return TestBed.runInInjectionContext(() => new OverviewComponent());
  };

  it('shows no pager while the first page has no instances, pages on once instances show', () => {
    expect(create([]).instancesHasNext()).toBe(false);

    const withRows = create([instance('a', 'running')]);

    expect(withRows.instancesHasNext()).toBe(true);
    withRows.paging.page.set(2);
    expect(withRows.instancesHasNext()).toBe(true);
  });
});

describe('OverviewComponent (tabs)', () => {
  const load = jest.fn();
  const connect = jest.fn();
  const navigate = jest.fn();
  const create = (tab: string | null, status?: string) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        DatePipe,
        {
          provide: ENVIRONMENT,
          useValue: {
            billing: { urls: { websocket: 'http://localhost:8081' } },
            cookieConsent: { urls: { status } },
          },
        },
        { provide: Router, useValue: { navigate } },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap(tab ? { tab } : {})) } },
        { provide: ContributorNavigationFacade, useValue: { customerEntries$: of([]) } },
        { provide: SubscriptionItemsService, useValue: stub() },
        { provide: SubscriptionServerInfoFacade, useValue: stub() },
        { provide: SubscriptionsFacade, useValue: stub({ loadSubscriptions: load }) },
        { provide: BillingDashboardSocketFacade, useValue: stub({ connect }) },
        { provide: BackordersFacade, useValue: stub() },
        { provide: ProjectsFacade, useValue: stub() },
        {
          provide: offeredToken(OWN_CUSTOMER),
          useValue: {
            profile$: of(null),
            loading$: of(false),
            isUpdating$: of(false),
            isComplete$: of(false),
            load: jest.fn(),
            clear: jest.fn(),
          },
        },
        { provide: InvoicesFacade, useValue: stub() },
        { provide: ShopFacade, useValue: stub() },
        { provide: ShipmentsFacade, useValue: stub({ summary$: of(null), summaryFailed$: of(false) }) },
      ],
    });
    const component = TestBed.runInInjectionContext(() => new OverviewComponent());

    TestBed.tick();

    return component;
  };

  beforeEach(() => jest.clearAllMocks());

  it('opens the first tab without loading services or their live states', () => {
    expect(create(null).activeTab()).toBe('home');
    expect(create('unknown').activeTab()).toBe('home');
    // No add-on areas: the Modules tab does not exist.
    expect(create('modules').activeTab()).toBe('home');
    expect(load).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });

  it('loads the services once their tab is open', () => {
    expect(create('services').activeTab()).toBe('services');
    expect(load).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('keeps the tab in the URL, except for the first one', () => {
    const component = create(null);

    for (const id of ['services', 'modules', 'home']) component.onTabChange(id);

    expect(navigate.mock.calls.map(([, extras]) => extras.queryParams.tab)).toEqual(['services', 'modules', null]);
  });

  it('offers the status page only when one is configured', () => {
    expect(create(null).statusUrl).toBeNull();
    expect(create(null, 'https://status.example.com').statusUrl).toBe('https://status.example.com');
  });
});
