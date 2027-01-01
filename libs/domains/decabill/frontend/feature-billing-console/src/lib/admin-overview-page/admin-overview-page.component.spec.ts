import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, RouterLink } from '@angular/router';
import {
  AdminOverviewFacade,
  BillingCapabilitiesFacade,
  type AdminOverviewMetrics,
  type AdminOverviewResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { AdminUpdatesFacade } from '@forepath/shared/frontend/data-access-updates';
import { BehaviorSubject } from 'rxjs';

import { AdminOverviewPageComponent, systemHealthOf } from './admin-overview-page.component';

// The country list registers i18n-iso-countries locales (JSON import), not needed here.
jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

jest.mock('ng-apexcharts', () => {
  const { Component, Input, NgModule } = jest.requireActual('@angular/core');

  // eslint-disable-next-line @angular-eslint/component-selector -- stands in for ng-apexcharts' own selector
  @Component({ selector: 'apx-chart', standalone: true, template: '' })
  class ChartStubComponent {
    @Input() series: unknown;
    @Input() chart: unknown;
    @Input() colors: unknown;
    @Input() stroke: unknown;
    @Input() fill: unknown;
    @Input() dataLabels: unknown;
    @Input() xaxis: unknown;
    @Input() yaxis: unknown;
    @Input() grid: unknown;
    @Input() legend: unknown;
    @Input() tooltip: unknown;
    @Input() responsive: unknown;
    @Input() labels: unknown;
  }

  @NgModule({ imports: [ChartStubComponent], exports: [ChartStubComponent] })
  class NgApexchartsModule {}

  return { NgApexchartsModule };
});

function metrics(overrides: Partial<AdminOverviewMetrics> = {}): AdminOverviewMetrics {
  return {
    customerCount: 3,
    subscriptionCount: 4,
    activeSubscriptionCount: 2,
    pendingBackorderSubscriptionCount: 0,
    openReceivableCount: 1,
    openReceivableTotal: 119,
    overdueInvoiceCount: 0,
    unbilledTotal: 5,
    revenueInPeriod: 200,
    paidInvoiceCountInPeriod: 1,
    supplierCount: 1,
    openPayableCount: 1,
    openPayableTotal: 50,
    expenseInPeriod: 80,
    draftOfferCount: 1,
    pendingOfferCount: 2,
    pendingOfferTotal: 300,
    acceptedOfferCountInPeriod: 1,
    activeProjectCount: 1,
    openTicketCount: 3,
    articleCount: 4,
    lowStockArticleCount: 1,
    pendingWithdrawalRequestCount: 0,
    openLendingCount: 1,
    overdueLendingCount: 0,
    articleOrderCountInPeriod: 5,
    articleOrdersAwaitingConfirmationCount: 1,
    articleOrdersBackorderedCount: 2,
    ordersToShipCount: 6,
    shipmentsOpenCount: 1,
    shipmentsInTransitCount: 3,
    shipmentsDeliveredInPeriodCount: 4,
    ...overrides,
  };
}

const series = [
  { period: '2026-11-01', revenueGross: 200, expenseGross: 0 },
  { period: '2026-11-02', revenueGross: 0, expenseGross: 80 },
];

function tenantOverview(tenantId = 'decabill'): AdminOverviewResponse {
  return {
    scope: 'tenant',
    from: '2026-11-01',
    to: '2026-11-02',
    groupBy: 'day',
    tenants: [{ tenantId, metrics: metrics(), series }],
    combined: { metrics: metrics(), series },
  };
}

function allOverview(): AdminOverviewResponse {
  return {
    scope: 'all',
    from: '2026-11-01',
    to: '2026-11-02',
    groupBy: 'day',
    tenants: [
      { tenantId: 'decabill', metrics: metrics(), series },
      { tenantId: 'acme', metrics: metrics({ customerCount: 7, revenueInPeriod: 100 }), series },
    ],
    combined: { metrics: metrics({ customerCount: 10, revenueInPeriod: 300 }), series },
  };
}

/** Target of the icon button in a section's header. */
function pageLink(fixture: ComponentFixture<unknown>, section: string): string | undefined {
  return fixture.debugElement
    .query(By.css(`${section} fpc-button`))
    ?.injector.get(RouterLink)
    .urlTree?.toString();
}

describe('AdminOverviewPageComponent', () => {
  let overview$: BehaviorSubject<AdminOverviewResponse | null>;
  let error$: BehaviorSubject<string | null>;
  let loading$: BehaviorSubject<boolean>;
  let globalViewsAllowed$: BehaviorSubject<boolean>;
  let capabilitiesLoading$: BehaviorSubject<boolean>;
  let loadCapabilities: jest.Mock;
  let facade: { load: jest.Mock };
  let updatesState$: BehaviorSubject<unknown>;
  let loadFull: jest.Mock;

  function render() {
    TestBed.configureTestingModule({
      imports: [AdminOverviewPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: AdminOverviewFacade,
          useValue: { ...facade, overview$, loading$, error$, params$: new BehaviorSubject(null) },
        },
        {
          provide: BillingCapabilitiesFacade,
          useValue: {
            globalViewsAllowed$,
            viewableTenants$: new BehaviorSubject(['decabill', 'acme']),
            loading$: capabilitiesLoading$,
            loadCapabilities,
          },
        },
        { provide: ENVIRONMENT, useValue: { billing: { tenantId: 'decabill', urls: { restApi: 'http://api' } } } },
        { provide: AdminUpdatesFacade, useValue: { fullState$: updatesState$, loadFull } },
      ],
    });

    const fixture = TestBed.createComponent(AdminOverviewPageComponent);

    fixture.detectChanges();

    return { fixture, page: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  const originalMatchMedia = window.matchMedia;

  beforeAll(() => {
    // jsdom has no matchMedia (the summary bar watches the viewport).
    window.matchMedia = jest.fn().mockReturnValue({
      matches: false,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }) as unknown as typeof window.matchMedia;
  });

  afterAll(() => {
    window.matchMedia = originalMatchMedia;
  });

  beforeEach(() => {
    overview$ = new BehaviorSubject<AdminOverviewResponse | null>(tenantOverview());
    error$ = new BehaviorSubject<string | null>(null);
    loading$ = new BehaviorSubject(false);
    globalViewsAllowed$ = new BehaviorSubject(false);
    capabilitiesLoading$ = new BehaviorSubject(false);
    loadCapabilities = jest.fn();
    loadFull = jest.fn();
    updatesState$ = new BehaviorSubject<unknown>({
      installedVersion: '1.4.0',
      latestVersion: '1.5.0',
      updateState: 'update_available',
      lastCheckAt: '2026-12-09T08:00:00Z',
      lastCheckStatus: 'success',
      instanceCount: 2,
      outdatedInstanceCount: 1,
      release: null,
      scopedChangelog: { product: [], shared: [] },
      instances: [
        { dependencies: { redis: 'healthy', queue: 'healthy', database: 'healthy', opensearch: 'not_applicable' } },
        { dependencies: { redis: 'healthy', queue: 'degraded', database: 'healthy', opensearch: 'not_applicable' } },
      ],
    });
    facade = { load: jest.fn() };
  });

  it('loads the home tenant with the default 30 day range on init', () => {
    render();

    expect(facade.load).toHaveBeenCalledTimes(1);

    const params = facade.load.mock.calls[0][0];
    const from = new Date(`${params.from}T00:00:00Z`).getTime();
    const to = new Date(`${params.to}T00:00:00Z`).getTime();

    expect(params.viewTenantId).toBeNull();
    expect(params.groupBy).toBe('day');
    expect((to - from) / 86_400_000).toBe(30);
  });

  it('renders the key figures, sections and page links of the home tenant', () => {
    const { el, fixture } = render();

    expect(el.querySelector('[data-testid="admin-overview-kpi-customers"]')?.textContent?.trim()).toBe('3');
    expect(el.querySelectorAll('[data-testid^="admin-overview-section-"]')).toHaveLength(9);
    // Deliveries: two numbers in one card (goods orders to ship, shipments on the way).
    expect(el.querySelector('[data-testid="admin-overview-kpi-to-ship"]')?.textContent).toContain('6');
    expect(el.querySelector('[data-testid="admin-overview-kpi-to-ship"]')?.textContent).toContain('To ship');
    expect(el.querySelector('[data-testid="admin-overview-kpi-on-the-way"]')?.textContent).toContain('3');
    expect(pageLink(fixture, '[data-testid="admin-overview-section-goods"]')).toBe('/administration/article-orders');
    expect(el.querySelector('[data-testid="admin-overview-section-shipments"]')?.textContent).toContain('Being packed');
    expect(pageLink(fixture, '[data-testid="admin-overview-section-inventory"]')).toBe('/administration/inventory');
    expect(el.querySelector('[data-testid="admin-overview-result"]')?.textContent).toContain('120');
    expect(el.querySelector('[data-testid="admin-overview-tenant-switch"]')).toBeNull();
    expect(el.querySelector('[data-testid="admin-overview-tenants-table"]')).toBeNull();
  });

  it('shows the tenant switch with all tenants only with cross-tenant access', () => {
    globalViewsAllowed$.next(true);

    const { page, el } = render();

    expect(el.querySelector('[data-testid="admin-overview-tenant-switch"]')).not.toBeNull();
    expect(page.tenantSwitchOptions().map((o) => o.id)).toEqual(['decabill', 'acme', 'all']);
  });

  it('starts on all tenants when global views are allowed', () => {
    globalViewsAllowed$.next(true);

    const { page } = render();

    expect(loadCapabilities).toHaveBeenCalled();
    expect(facade.load).toHaveBeenCalledTimes(1);
    expect(facade.load).toHaveBeenLastCalledWith(expect.objectContaining({ viewTenantId: 'all' }));
    expect(page.activeTenantSwitchId()).toBe('all');
  });

  it('waits for the capabilities before the first load', () => {
    capabilitiesLoading$.next(true);

    render();
    expect(facade.load).not.toHaveBeenCalled();

    globalViewsAllowed$.next(true);
    capabilitiesLoading$.next(false);
    expect(facade.load).toHaveBeenCalledTimes(1);
    expect(facade.load).toHaveBeenLastCalledWith(expect.objectContaining({ viewTenantId: 'all' }));

    // Later capability refreshes do not reset the view.
    capabilitiesLoading$.next(true);
    capabilitiesLoading$.next(false);
    expect(facade.load).toHaveBeenCalledTimes(1);
  });

  it('reloads for the selected tenant and back to all tenants', () => {
    globalViewsAllowed$.next(true);

    const { page } = render();

    page.onSelectTenant('decabill');
    expect(facade.load).toHaveBeenLastCalledWith(expect.objectContaining({ viewTenantId: null }));

    page.onSelectTenant('all');
    expect(facade.load).toHaveBeenLastCalledWith(expect.objectContaining({ viewTenantId: 'all' }));
    expect(facade.load).toHaveBeenCalledTimes(3);

    // Selecting the active tenant again is a no-op.
    page.onSelectTenant('all');
    expect(facade.load).toHaveBeenCalledTimes(3);
  });

  it('hides page links for a foreign tenant', () => {
    globalViewsAllowed$.next(true);
    overview$.next(tenantOverview('acme'));

    const { fixture, page, el } = render();

    page.onSelectTenant('acme');
    fixture.detectChanges();

    expect(page.showPageLinks()).toBe(false);
    expect(el.querySelector('[data-testid="admin-overview-section-inventory"] fpc-button')).toBeNull();
  });

  it('shows combined numbers, the tenant revenue chart and the tenant table for all tenants', () => {
    globalViewsAllowed$.next(true);
    overview$.next(allOverview());

    const { page, el } = render();

    expect(el.querySelector('[data-testid="admin-overview-kpi-customers"]')?.textContent?.trim()).toBe('10');
    expect(el.querySelector('[data-testid="admin-overview-tenants-table"]')).not.toBeNull();
    expect(page.tenantRevenueChartOptions()?.series).toEqual([200, 100]);
    expect(page.tenantRows().map((row) => row.tenantId)).toEqual(['decabill', 'acme']);
    expect(page.showPageLinks()).toBe(false);

    const [, acme] = page.tenantRows();

    expect(acme).toBeDefined();
    page.onTenantRowActivate(acme as NonNullable<typeof acme>);
    expect(facade.load).toHaveBeenLastCalledWith(expect.objectContaining({ viewTenantId: 'acme' }));
  });

  it('shows tenants in their own currency, the combined figures in the viewer currency and the fx notice', () => {
    globalViewsAllowed$.next(true);

    const response = allOverview();

    response.tenants = [
      {
        tenantId: 'decabill',
        currency: 'EUR',
        unconverted: [],
        revenueInViewerCurrency: 200,
        metrics: metrics(),
        series,
      },
      {
        tenantId: 'acme',
        currency: 'CHF',
        unconverted: [{ currency: 'USD', amount: 1200 }],
        revenueInViewerCurrency: 50,
        metrics: metrics({ revenueInPeriod: 100 }),
        series,
      },
    ];
    response.combined = { ...response.combined, currency: 'EUR', unconverted: [{ currency: 'USD', amount: 1200 }] };
    overview$.next(response);

    const { page, el } = render();
    const rows = page.tenantRows();
    const revenue = (row: (typeof rows)[number] | undefined) =>
      row ? String(page.tenantColumns.find((column) => column.id === 'revenue')?.value(row)) : '';

    expect(page.currency()).toBe('EUR');
    expect(page.money(10)).toContain('€');
    expect(revenue(rows[1])).toContain('CHF');
    expect(revenue(rows[0])).toContain('€');
    // The donut compares tenants in the viewer currency (acme: 50 EUR instead of its own 100 CHF).
    const donut = page.tenantRevenueChartOptions();

    expect(donut?.series).toEqual([200, 50]);
    expect((donut?.tooltip.y as { formatter: (value: number) => string }).formatter(50)).toContain('€');
    expect(el.querySelectorAll('[data-testid="fx-notice-amount"]')).toHaveLength(1);
  });

  it('builds the revenue and expense series chart', () => {
    const { page } = render();
    const chart = page.cashflowChartOptions();

    expect(chart?.series).toEqual([
      { name: 'Revenue', data: [200, 0] },
      { name: 'Expenses', data: [0, 80] },
    ]);
  });

  it('adds the calculated internal labour series only when the values are present (admins)', () => {
    overview$.next({
      ...tenantOverview(),
      combined: {
        metrics: metrics(),
        series: [
          { period: '2026-11-01', revenueGross: 200, expenseGross: 0, labourCost: 50 },
          { period: '2026-11-02', revenueGross: 0, expenseGross: 80, labourCost: null },
        ],
      },
    });
    const { page } = render();

    expect(page.cashflowChartOptions()?.series).toEqual([
      { name: 'Revenue', data: [200, 0] },
      { name: 'Expenses', data: [0, 80] },
      { name: 'Internal labour (calculated)', data: [50, 0] },
    ]);
    expect(page.cashflowChartOptions()?.colors).toHaveLength(3);
  });

  it('shows the project figures, internal cost and margin only when present', () => {
    overview$.next({
      ...tenantOverview(),
      combined: {
        metrics: metrics({
          projectBoundMinutesInPeriod: 150,
          projectRevenueInPeriod: 1000,
          unbilledProjectEffortTotal: 250,
          projectLabourCostInPeriod: null,
          projectMarginInPeriod: null,
        }),
        series,
      },
    });
    const { page } = render();
    const keys = () =>
      page
        .sections()
        .find((section) => section.id === 'projects')
        ?.items.map((item) => item.key);

    expect(keys()).toEqual([
      'activeProjects',
      'openTickets',
      'projectHours',
      'projectRevenue',
      'unbilledProjectEffort',
    ]);
    expect(page.sections().find((section) => section.id === 'projects')?.items[2].value).toBe('2h 30m');

    overview$.next({
      ...tenantOverview(),
      combined: {
        metrics: metrics({ projectRevenueInPeriod: 1000, projectLabourCostInPeriod: 400, projectMarginInPeriod: 600 }),
        series,
      },
    });
    expect(keys()).toEqual(['activeProjects', 'openTickets', 'projectRevenue', 'projectLabourCost', 'projectMargin']);
  });

  it('shows the API error without stale figures', () => {
    overview$.next(null);
    error$.next('Cross-tenant admin views are not allowed for this tenant');

    const { el } = render();

    expect(el.querySelector('[data-testid="admin-overview-error"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="admin-overview-panels"]')).toBeNull();
  });

  it('marks a negative result as danger', () => {
    const { page } = render();

    expect(page.resultTone(metrics({ revenueInPeriod: 10, expenseInPeriod: 20 }))).toBe('danger');
    expect(page.resultTone(metrics({ revenueInPeriod: 20, expenseInPeriod: 10 }))).toBe('success');
    expect(page.resultTone(metrics({ revenueInPeriod: 0, expenseInPeriod: 0 }))).toBe('default');
  });

  it('shows the system next to revenue and expenses: health, update state, versions, instances and the last check', () => {
    const { el } = render();
    const panels = [...el.querySelectorAll('[data-testid^="admin-overview-section-"]')].map((panel) =>
      panel.getAttribute('data-testid'),
    );
    const system = el.querySelector('[data-testid="admin-overview-section-system"]');

    expect(loadFull).toHaveBeenCalled();
    expect(panels[0]).toBe('admin-overview-section-system');
    expect(system?.querySelector('[data-testid="admin-overview-system-health"]')?.textContent).toContain('Degraded');
    expect(system?.querySelector('[data-testid="admin-overview-system-update"]')?.textContent).toContain(
      'Update available',
    );
    expect(system?.textContent).toContain('1.4.0');
    expect(system?.textContent).toContain('1.5.0');
  });

  it('combines the dependency health of all instances', () => {
    const instance = (dependencies: Record<string, string>) => ({ dependencies }) as never;

    expect(systemHealthOf(null)).toBe('unknown');
    expect(systemHealthOf({ instances: [instance({ redis: 'not_applicable' })] })).toBe('unknown');
    expect(systemHealthOf({ instances: [instance({ redis: 'healthy', database: 'healthy' })] })).toBe('healthy');
    expect(systemHealthOf({ instances: [instance({ redis: 'healthy' }), instance({ database: 'degraded' })] })).toBe(
      'degraded',
    );
    expect(systemHealthOf({ instances: [instance({ redis: 'healthy', queue: 'unknown' })] })).toBe('unknown');
  });
});
