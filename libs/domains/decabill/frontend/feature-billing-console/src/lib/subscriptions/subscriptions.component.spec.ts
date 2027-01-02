import { DatePipe } from '@angular/common';
import { ApplicationRef, ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import {
  AvailabilityService,
  BackordersFacade,
  BackordersService,
  CART_SECRET_PLACEHOLDER,
  CartFacade,
  CustomerProfileFacade,
  ServicePlansFacade,
  ServicePlansService,
  ServiceTypesFacade,
  ServiceTypesService,
  ShipmentsFacade,
  ShopFacade,
  ShopService,
  SubscriptionConfigChangeFacade,
  SubscriptionServerInfoFacade,
  SubscriptionsFacade,
  SubscriptionsService,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { MODAL_TRANSITION_MS } from '@forepath/shared/frontend/util-modal-flow';
import { BehaviorSubject, EMPTY, of, Subject, throwError } from 'rxjs';

import { CONTRIBUTOR_UI_MODULES } from '../contributors/contributor-ui.tokens';
import type { ContributorUiModule } from '../contributors/contributor-ui.types';

import { SubscriptionsComponent } from './subscriptions.component';

jest.mock('../billing-country-options', () => ({
  BILLING_COUNTRY_OPTIONS: [],
  DEFAULT_BILLING_COUNTRY_CODE: 'DE',
  getCountryDisplayName: (code: string) => code,
  withOptionalCountry: jest.requireActual('../billing-country-default').withOptionalCountry,
}));
jest.mock('../monaco-editor-wrapper/monaco-editor-wrapper.component', () => {
  const { Component } = jest.requireActual('@angular/core');

  @Component({ selector: 'framework-monaco-editor-wrapper', standalone: true, template: '' })
  class MonacoEditorWrapperComponent {}

  return { MonacoEditorWrapperComponent };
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

/** A contributor with an own step for plans of domains. */
const EXAMPLE_MODULE: ContributorUiModule = {
  orderPlanFields: { domain: { ui: { key: 'example' }, load: jest.fn(), stepLabel: 'Example step' } },
};

describe('SubscriptionsComponent (bulk actions)', () => {
  let subscriptionsService: Record<string, jest.Mock>;
  let backordersService: Record<string, jest.Mock>;
  let backordersFacade: Record<string, jest.Mock>;
  let orderWithdrawn$: Subject<unknown>;
  let activePlans$: BehaviorSubject<unknown[]>;
  let plansLoading$: BehaviorSubject<boolean>;
  let serviceTypes$: BehaviorSubject<unknown[]>;
  let typesLoading$: BehaviorSubject<boolean>;
  let component: SubscriptionsComponent;
  let notify: Record<string, jest.Mock>;
  let canceling$: BehaviorSubject<boolean>;
  let subscriptionsMutationError$: BehaviorSubject<string | null>;
  let articleOrdersWithdrawing$: BehaviorSubject<boolean>;
  let articleOrdersMutationError$: BehaviorSubject<string | null>;

  beforeEach(() => {
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    canceling$ = new BehaviorSubject(false);
    subscriptionsMutationError$ = new BehaviorSubject<string | null>(null);
    articleOrdersWithdrawing$ = new BehaviorSubject(false);
    articleOrdersMutationError$ = new BehaviorSubject<string | null>(null);
    subscriptionsService = { resumeSubscription: jest.fn() };
    backordersService = { retryBackorder: jest.fn() };
    orderWithdrawn$ = new Subject();
    activePlans$ = new BehaviorSubject<unknown[]>([]);
    plansLoading$ = new BehaviorSubject(false);
    serviceTypes$ = new BehaviorSubject<unknown[]>([]);
    typesLoading$ = new BehaviorSubject(false);
    TestBed.configureTestingModule({
      providers: [
        DatePipe,
        { provide: CONTRIBUTOR_UI_MODULES, useValue: [EXAMPLE_MODULE] },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn(), detectChanges: jest.fn() } },
        { provide: ENVIRONMENT, useValue: { billing: {}, cookieConsent: { urls: { terms: '', privacyPolicy: '' } } } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({}), data: { ordersTab: 'subscriptions' } },
            queryParamMap: of(convertToParamMap({})),
          },
        },
        {
          provide: Router,
          useValue: {
            events: EMPTY,
            url: '/orders/subscriptions',
            parseUrl: () => ({ queryParams: {} }),
            navigate: jest.fn(() => Promise.resolve(true)),
          },
        },
        {
          provide: SubscriptionsFacade,
          useValue: stub({
            getSubscriptions$: jest.fn(() =>
              of([
                { id: 's1', number: 'SUB-1', status: 'pending_cancel', planId: 'p' },
                { id: 's2', number: 'SUB-2', status: 'pending_cancel', planId: 'p' },
                { id: 's3', number: 'SUB-3', status: 'active', planId: 'p' },
              ]),
            ),
            getSubscriptionsCanceling$: jest.fn(() => canceling$),
            getSubscriptionsMutationError$: jest.fn(() => subscriptionsMutationError$),
            getSubscriptionsError$: jest.fn(() => of(null)),
          }),
        },
        {
          provide: BackordersFacade,
          useValue: (backordersFacade = stub({
            getPendingBackorders$: jest.fn(() =>
              of([
                { id: 'b1', planId: 'p', status: 'pending' },
                { id: 'b2', planId: 'p', status: 'pending' },
              ]),
            ),
          }) as Record<string, jest.Mock>),
        },
        { provide: SubscriptionsService, useValue: stub(subscriptionsService) },
        { provide: BackordersService, useValue: stub(backordersService) },
        { provide: SubscriptionConfigChangeFacade, useValue: stub() },
        { provide: SubscriptionServerInfoFacade, useValue: stub() },
        {
          provide: ServicePlansFacade,
          useValue: stub({
            getActiveServicePlans$: jest.fn(() => activePlans$),
            getServicePlansLoading$: jest.fn(() => plansLoading$),
          }),
        },
        { provide: ServicePlansService, useValue: stub() },
        {
          provide: ServiceTypesFacade,
          useValue: stub({
            getServiceTypes$: jest.fn(() => serviceTypes$),
            getServiceTypesLoading$: jest.fn(() => typesLoading$),
          }),
        },
        { provide: ServiceTypesService, useValue: stub() },
        { provide: AvailabilityService, useValue: stub() },
        { provide: CustomerProfileFacade, useValue: stub() },
        { provide: CartFacade, useValue: stub() },
        { provide: ShipmentsFacade, useValue: stub({ summary$: of(null), summaryFailed$: of(false) }) },
        {
          provide: ShopFacade,
          useValue: stub({
            orderWithdrawn$,
            withdrawing$: articleOrdersWithdrawing$,
            ordersMutationError$: articleOrdersMutationError$,
            ordersError$: of(null),
          }),
        },
        { provide: ShopService, useValue: stub() },
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new SubscriptionsComponent());
  });

  it('bulk Resume resumes only subscriptions pending cancellation, per-item results incl. denied', async () => {
    subscriptionsService['resumeSubscription'].mockImplementation((id: string) =>
      id === 's2' ? throwError(() => ({ status: 403 })) : of({}),
    );
    component.selectedSubscriptions.set(['s1', 's2', 's3']);

    await component.resumeSelected();

    expect(subscriptionsService['resumeSubscription']).toHaveBeenCalledTimes(2);
    expect(subscriptionsService['resumeSubscription']).not.toHaveBeenCalledWith('s3');
    expect(notify['result'].mock.calls[0][0].message).toContain('1 done');
    expect(notify['result'].mock.calls[0][0].message).toContain('1 not allowed');
    expect(component.selectedSubscriptions()).toEqual([]);
  });

  it('bulk Retry retries each selected backorder, per-item results incl. denied', async () => {
    backordersService['retryBackorder'].mockImplementation((id: string) =>
      id === 'b1' ? throwError(() => ({ status: 403 })) : of({}),
    );
    component.selectedBackorders.set(['b1', 'b2']);

    await component.retrySelectedBackorders();

    expect(backordersService['retryBackorder']).toHaveBeenCalledTimes(2);
    expect(notify['result'].mock.calls[0][0].message).toContain('1 done');
    expect(notify['result'].mock.calls[0][0].message).toContain('1 not allowed');
  });

  it('loads plan backorders and backordered article orders only on the Backorders tab, reloads after a bulk Retry', async () => {
    const appRef = TestBed.inject(ApplicationRef);
    const shopService = TestBed.inject(ShopService) as unknown as Record<string, jest.Mock>;
    const router = TestBed.inject(Router) as unknown as Record<string, jest.Mock>;

    appRef.tick();
    expect(backordersFacade['loadBackorders']).not.toHaveBeenCalled();

    component.onMobilePanelTabChange('backorders');
    appRef.tick();
    expect(router['navigate']).toHaveBeenCalledWith(['/orders', 'backorders']);
    expect(backordersFacade['loadBackorders']).toHaveBeenLastCalledWith({
      limit: 100,
      offset: 0,
      status: ['pending', 'retrying', 'fulfilling'],
    });
    expect(shopService['listArticleOrders']).toHaveBeenCalledWith({ status: 'backordered', limit: 100, offset: 0 });

    const loads = backordersFacade['loadBackorders'].mock.calls.length;

    backordersService['retryBackorder'].mockReturnValue(of({}));
    component.selectedBackorders.set(['b1', 'order:o1']);
    await component.retrySelectedBackorders();
    expect(backordersService['retryBackorder']).toHaveBeenCalledTimes(1);
    expect(backordersFacade['loadBackorders'].mock.calls.length).toBe(loads + 1);
  });

  it('?order=choose opens the order type chooser; its choice opens the next modal, closing that by hand returns', () => {
    const router = TestBed.inject(Router) as unknown as { parseUrl: () => unknown; navigate: jest.Mock };

    router.parseUrl = () => ({ queryParams: { order: 'choose' } });
    const chooser = TestBed.runInInjectionContext(() => new SubscriptionsComponent());

    expect(chooser.orderTypeModalOpen()).toBe(true);
    expect(router.navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: expect.objectContaining({ order: null }) }),
    );

    jest.useFakeTimers();

    try {
      const openPlan = jest.spyOn(chooser, 'openOrderPlanModal').mockImplementation(() => undefined);

      chooser.onOrderTypeChosen('services');
      expect(openPlan).not.toHaveBeenCalled();
      jest.advanceTimersByTime(MODAL_TRANSITION_MS);
      expect(openPlan).toHaveBeenCalledTimes(1);

      // Closing the wizard by hand swaps back to the chooser (once).
      chooser.orderTypeModalOpen.set(false);
      chooser.onOrderModalDismissed('services');
      jest.advanceTimersByTime(MODAL_TRANSITION_MS);
      expect(chooser.orderTypeModalOpen()).toBe(true);

      chooser.orderTypeModalOpen.set(false);
      chooser.onOrderModalDismissed('services');
      jest.advanceTimersByTime(MODAL_TRANSITION_MS);
      expect(chooser.orderTypeModalOpen()).toBe(false);

      chooser.onOrderTypeChosen('deliveryAddresses');
      jest.advanceTimersByTime(MODAL_TRANSITION_MS);
      expect(chooser.deliveryAddressesModalOpen()).toBe(true);
      chooser.deliveryAddressesModalOpen.set(false);
      chooser.onDeliveryAddressesModalClosed();
      jest.advanceTimersByTime(MODAL_TRANSITION_MS);
      expect(chooser.orderTypeModalOpen()).toBe(true);

      // Opened directly (tab button), closing does not bring up the chooser.
      chooser.orderTypeModalOpen.set(false);
      chooser.openDeliveryAddressesModal();
      chooser.onDeliveryAddressesModalClosed();
      jest.advanceTimersByTime(MODAL_TRANSITION_MS);
      expect(chooser.orderTypeModalOpen()).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('offers Cancel for subscriptions awaiting confirmation and for cancellable article orders only', () => {
    const ids = (items: { id: string }[]) => items.map((item) => item.id);

    expect(
      ids(component.subscriptionMenu({ id: 's4', status: 'pending_confirmation', planId: 'p' } as never)),
    ).toContain('cancel');
    expect(ids(component.articleOrderMenu({ id: 'o1', status: 'backordered', lines: [] } as never))).toContain(
      'cancel-order',
    );
    expect(ids(component.articleOrderMenu({ id: 'o2', status: 'confirmed', lines: [] } as never))).not.toContain(
      'cancel-order',
    );
  });

  it('offers Withdraw for article orders the server marks withdrawable, next to Cancel when both apply', () => {
    const ids = (items: { id: string }[]) => items.map((item) => item.id);
    const withdrawable = { canWithdraw: true, phase: 'unfulfilled' };

    expect(
      ids(
        component.articleOrderMenu({
          id: 'o1',
          status: 'pending_confirmation',
          lines: [],
          withdrawalEligibility: withdrawable,
        } as never),
      ),
    ).toEqual(expect.arrayContaining(['withdraw-article-order', 'cancel-order']));
    expect(
      ids(
        component.articleOrderMenu({
          id: 'o2',
          status: 'confirmed',
          invoiceId: 'inv-1',
          lines: [],
          withdrawalEligibility: withdrawable,
        } as never),
      ),
    ).toEqual(['withdraw-article-order', 'copy-id']);
    expect(
      ids(
        component.articleOrderMenu({
          id: 'o3',
          status: 'shipped',
          lines: [],
          withdrawalEligibility: { canWithdraw: false, phase: 'fulfillment_started' },
        } as never),
      ),
    ).not.toContain('withdraw-article-order');
    expect(ids(component.articleOrderMenu({ id: 'o4', status: 'confirmed', lines: [] } as never))).not.toContain(
      'withdraw-article-order',
    );
  });

  it('withdraws an article order after confirmation and shows what happened to the invoice', () => {
    const shopFacade = TestBed.inject(ShopFacade) as unknown as Record<string, jest.Mock>;
    const order = {
      id: 'o1',
      orderNumber: 'ORD-2026-00001',
      status: 'confirmed',
      currency: 'EUR',
      lines: [],
      withdrawalEligibility: { canWithdraw: true, phase: 'unfulfilled' },
    };

    component.onArticleOrderAction(order as never, 'withdraw-article-order');
    expect(component.withdrawArticleOrderModalOpen()).toBe(true);

    component.confirmWithdrawArticleOrder();
    expect(shopFacade['withdrawOrder']).toHaveBeenCalledWith('o1');

    orderWithdrawn$.next({
      ...order,
      status: 'withdrawn',
      withdrawalResult: {
        invoiceOutcome: 'credited',
        creditNoteNumbers: ['CN-2026-00001'],
        paymentRefundStatus: 'succeeded',
      },
    });

    const notice = notify['success'].mock.calls[0][0] as string;

    expect(notice).toContain('ORD-2026-00001');
    expect(notice).toContain('CN-2026-00001');
    expect(notice).toContain('refunded');
  });

  it('toasts a failed cancellation (no page-top alert) and a successful one', () => {
    canceling$.next(true);
    subscriptionsMutationError$.next('Notice period not reached');
    canceling$.next(false);
    expect(notify['error']).toHaveBeenCalledWith('Notice period not reached');

    subscriptionsMutationError$.next(null);
    canceling$.next(true);
    canceling$.next(false);
    expect(notify['success']).toHaveBeenCalledWith('Subscription canceled.');
  });

  it('toasts a failed article order withdrawal', () => {
    articleOrdersWithdrawing$.next(true);
    articleOrdersMutationError$.next('Fulfilment already started');
    articleOrdersWithdrawing$.next(false);
    expect(notify['error']).toHaveBeenCalledWith('Fulfilment already started');
  });

  it('does not withdraw article orders the server does not mark withdrawable', () => {
    component.onArticleOrderAction(
      { id: 'o1', status: 'shipped', lines: [], withdrawalEligibility: { canWithdraw: false } } as never,
      'withdraw-article-order',
    );

    expect(component.withdrawArticleOrderModalOpen()).toBe(false);
  });

  describe('regions of the plan order', () => {
    type OrderRegionState = {
      orderAllLocationOptions: string[];
      orderLocationCatalog: Map<string, unknown>;
      orderServerTypeRegion: () => string | undefined;
      syncOrderServerTypeState: jest.Mock;
      applyOrderRegions: () => void;
    };
    let state: OrderRegionState;

    beforeEach(() => {
      activePlans$.next([
        {
          id: 'cloud',
          name: 'Cloud',
          allowCustomerLocationSelection: true,
          allowCustomerServerTypeSelection: true,
          allowedServerTypes: ['t3.small'],
        },
      ]);
      component.orderPlanId = 'cloud';
      state = component as unknown as OrderRegionState;
      state.syncOrderServerTypeState = jest.fn();
      state.orderServerTypeRegion = () => component.orderProvisioningLocation;
      state.orderAllLocationOptions = ['af-south-1', 'eu-central-1'];
      state.orderLocationCatalog = new Map([['eu-central-1', {}]]);
    });

    it('reloads the server types although the previous region had none', () => {
      component.orderServerTypeOptions = [];
      component.orderProvisioningLocation = 'eu-central-1';
      component.onOrderLocationChange();

      expect(state.syncOrderServerTypeState).toHaveBeenCalledTimes(1);
    });

    it('offers only the regions of the provider account and leaves one it does not offer', () => {
      component.orderProvisioningLocation = 'af-south-1';
      state.applyOrderRegions();

      expect(component.orderLocationOptions).toEqual(['eu-central-1']);
      expect(component.orderProvisioningLocation).toBe('eu-central-1');
      expect(state.syncOrderServerTypeState).toHaveBeenCalledTimes(1);
    });

    it("offers every region of the plan for the customer's own cloud account", () => {
      component.orderCloudAccountId = 'acc';
      component.orderProvisioningLocation = 'af-south-1';
      state.applyOrderRegions();

      expect(component.orderLocationOptions).toEqual(['af-south-1', 'eu-central-1']);
      expect(component.orderProvisioningLocation).toBe('af-south-1');
    });
  });

  describe('own cloud account of the plan order', () => {
    const plan = {
      id: 'cloud',
      name: 'Cloud',
      serviceTypeId: 'st-1',
      customerCloudAccountMode: 'optional',
      allowCustomerProviderSelection: true,
      allowedProviders: ['hetzner', 'aws'],
      orderableProviders: ['hetzner'],
      allowCustomerServerTypeSelection: true,
      allowedServerTypes: ['cx23', 't3.medium'],
      customerPrice: 10,
      currency: 'EUR',
      billingIntervalType: 'month',
      billingIntervalValue: 1,
    };
    let types: Record<string, jest.Mock>;

    beforeEach(() => {
      serviceTypes$.next([{ id: 'st-1', allowedProviders: ['hetzner', 'aws'] }]);
      activePlans$.next([plan]);
      types = {
        getProviderServerTypes: jest.fn(() =>
          of([{ id: 't3.medium', name: 't3.medium', cores: 2, memory: 4, disk: 40 }]),
        ),
        getProviderLocations: jest.fn(() => of([])),
        getProviderOsImages: jest.fn(() => of([])),
      };
      Object.assign(component as unknown as Record<string, unknown>, { serviceTypesService: types });
      component.orderPlanId = 'cloud';
      component.orderProvisioningProvider = 'hetzner';
      component.orderCloudAccountChoices.set([
        { id: 'acc-1', name: 'My AWS', providerId: 'aws' },
        { id: 'acc-2', name: 'Other AWS', providerId: 'aws' },
      ]);
    });

    it('reads the catalog of the account, also for a provider the platform has no credentials for', () => {
      component.orderCloudAccountId = 'acc-1';
      component.onOrderCloudAccountChange();

      expect(component.orderProvisioningProvider).toBe('aws');
      expect(types['getProviderServerTypes']).toHaveBeenLastCalledWith('aws', 'st-1', 'cloud', undefined, 'acc-1');
      expect(types['getProviderOsImages']).toHaveBeenLastCalledWith('aws', 'st-1', {
        serverType: null,
        customerCloudAccountId: 'acc-1',
      });
      expect(component.orderProvisioningServerType).toBe('t3.medium');
      expect(component.formatServerTypeOptionLabel(component.orderServerTypeOptions[0])).not.toContain('€');
    });

    it('offers every server type of the account when the plan has no allow-list', () => {
      activePlans$.next([{ ...plan, allowedServerTypes: [] }]);
      types['getProviderServerTypes'].mockReturnValue(
        of([
          { id: 'm7.large', name: 'm7.large', cores: 8, memory: 32, disk: 40 },
          { id: 't3.nano', name: 't3.nano', cores: 1, memory: 1, disk: 40 },
        ]),
      );
      component.orderCloudAccountId = 'acc-1';
      component.onOrderCloudAccountChange();

      expect(component.orderServerTypeOptions.map(({ id }) => id)).toEqual(['t3.nano', 'm7.large']);
      expect(component.orderHasInfrastructureStep()).toBe(true);
    });

    it('reloads the catalog for another account of the same provider and keeps the server type', () => {
      component.orderCloudAccountId = 'acc-1';
      component.onOrderCloudAccountChange();
      types['getProviderServerTypes'].mockClear();
      component.orderCloudAccountId = 'acc-2';
      component.onOrderCloudAccountChange();

      expect(types['getProviderServerTypes']).toHaveBeenCalledTimes(1);
      expect(types['getProviderServerTypes']).toHaveBeenCalledWith('aws', 'st-1', 'cloud', undefined, 'acc-2');
      expect(component.orderProvisioningServerType).toBe('t3.medium');
    });
  });

  describe('plan order catalog', () => {
    const plan = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
      id,
      name,
      description: `${name} description`,
      billingIntervalType: 'month',
      billingIntervalValue: 1,
      customerPrice: 10,
      currency: 'EUR',
      images: [],
      ...extra,
    });

    beforeEach(() => {
      activePlans$.next([
        ...Array.from({ length: 30 }, (_, index) => plan(`p${index + 1}`, `Server ${index + 1}`)),
        plan('db', 'Managed database', { description: 'Postgres with backups' }),
        plan('fx', 'Foreign plan', { priceUnavailable: true }),
      ]);
    });

    it('opens on the catalog without choosing a plan', () => {
      component.openOrderPlanModal();

      expect(component.showOrderPlanCatalog()).toBe(true);
      expect(component.orderPlanId).toBe('');
      expect(component.orderPlanCatalogPagePlans()).toHaveLength(24);
      expect(component.orderPlanCatalogPageCount()).toBe(2);
    });

    it('searches name and description and starts on the first page again', () => {
      component.openOrderPlanModal();
      component.goToOrderPlanCatalogPage(2);
      component.onOrderPlanSearch('postgres');

      expect(component.orderPlanCatalogPage()).toBe(1);
      expect(component.orderPlanCatalogPlans().map((entry) => entry.id)).toEqual(['db']);

      component.onOrderPlanSearch('server 1');

      expect(component.orderPlanCatalogPlans().map((entry) => entry.id)).toContain('p12');
    });

    it('keeps the page within the pages', () => {
      component.openOrderPlanModal();
      component.goToOrderPlanCatalogPage(9);

      expect(component.orderPlanCatalogPage()).toBe(2);
    });

    it('opens the wizard for a clicked plan and Back returns to the catalog', () => {
      component.openOrderPlanModal();
      component.selectOrderPlanFromCatalog(component.orderPlanCatalogPlans()[1] as never);

      expect(component.orderPlanId).toBe('p2');
      expect(component.showOrderPlanCatalog()).toBe(false);
      expect(component.getActiveOrderWizardStepId()).toBe('plan');
      expect(component.showOrderWizardBackButton()).toBe(true);

      component.goOrderWizardBack();

      expect(component.showOrderPlanCatalog()).toBe(true);
      expect(component.orderPlanId).toBe('p2');
    });

    it('does not open plans without a price in the customer currency', () => {
      component.openOrderPlanModal();
      component.selectOrderPlanFromCatalog(plan('fx', 'Foreign plan', { priceUnavailable: true }) as never);

      expect(component.orderPlanId).toBe('');
      expect(component.showOrderPlanCatalog()).toBe(true);
    });

    it('skips the catalog for a preselected plan', () => {
      component.openOrderPlanModal('db');

      expect(component.orderPlanId).toBe('db');
      expect(component.showOrderPlanCatalog()).toBe(false);
    });

    describe('service types and domain plans', () => {
      const domainPlan = plan('dom', 'Domains', {
        serviceTypeId: 't-dom',
        serviceKind: 'domain',
        customerCloudAccountMode: 'optional',
        allowCustomerProviderSelection: true,
      });
      const domainState = {
        valid: true,
        requestedConfig: { domain: 'free.com', domainAction: 'register' },
        pricingConfig: { domain: 'free.com' },
        summary: [{ label: 'Domain', value: 'free.com' }],
      };

      beforeEach(() => {
        serviceTypes$.next([
          { id: 't-srv', name: 'Root server', allowedProviders: ['hetzner'] },
          { id: 't-dom', name: 'Domain names', allowedProviders: ['opensrs'] },
        ]);
        activePlans$.next([plan('srv', 'Small', { serviceTypeId: 't-srv', serviceKind: 'server' }), domainPlan]);
      });

      it('filters the catalog by service type and finds types by text', () => {
        const ids = () => component.orderPlanCatalogPlans().map((entry) => entry.id);

        component.openOrderPlanModal();
        expect(ids()).toEqual(['srv', 'dom']);
        component.onOrderPlanTypeChange('t-srv');
        expect(ids()).toEqual(['srv']);
        component.onOrderPlanTypeChange('domain');
        expect(component.orderPlanType()).toBe('t-dom');
        expect(ids()).toEqual(['dom']);

        component.openOrderPlanModal();
        expect(ids()).toEqual(['srv', 'dom']);
        component.onOrderPlanSearch('root');
        expect(ids()).toEqual(['srv']);
      });

      it('orders a domain in its own step, without server and account choices', () => {
        const cartFacade = TestBed.inject(CartFacade) as unknown as Record<string, jest.Mock>;

        component.openOrderPlanModal();
        component.selectOrderPlanFromCatalog(domainPlan as never);
        expect(component.getOrderWizardSteps().map(({ id }) => id)).toEqual(['plan', 'fields', 'summary']);
        component.goOrderWizardNext();
        expect(component.canAdvanceOrderWizardStep()).toBe(false);

        component.orderPlanFieldsContext()?.changed(domainState);
        component.onOrderFormSubmit();
        expect(component.getActiveOrderWizardStepId()).toBe('summary');
        expect(cartFacade['addPlan']).not.toHaveBeenCalled();
        component.onOrderFormSubmit();
        expect(cartFacade['addPlan']).toHaveBeenCalledWith(
          expect.objectContaining({ planId: 'dom', requestedConfig: domainState.requestedConfig }),
        );
      });

      it('gives an edited domain its stored configuration and forgets it for a server plan', () => {
        const config = { domain: 'free.com', domainAuthCode: CART_SECRET_PLACEHOLDER };

        component.openOrderPlanModal(null, {
          id: 'i1',
          kind: 'plan',
          plan: { planId: 'dom', requestedConfig: config, addonIds: [], addonConfigs: {} },
        } as never);
        expect(component.orderPlanFieldsContext()?.config).toEqual(config);

        component.openOrderPlanModal('srv');
        expect(component.orderPlanFieldsContext()).toBeNull();
        expect(component.getOrderWizardSteps().map(({ id }) => id)).not.toContain('fields');
      });

      it('steps aside for a dialog of the fields and comes back with its state', () => {
        jest.useFakeTimers();
        component.openOrderPlanModal('dom');

        const context = component.orderPlanFieldsContext();

        context?.changed(domainState);
        context?.dialogToggled(true);
        expect(component.orderPlanModalOpen()).toBe(false);
        context?.dialogToggled(false);
        jest.runAllTimers();
        jest.useRealTimers();

        return Promise.resolve().then(() => {
          expect(component.orderPlanModalOpen()).toBe(true);
          expect(component.orderPlanFieldsState()).toEqual(domainState);
        });
      });
    });

    it('adds the goods shipping as a totals row and taxes it with the plan', () => {
      activePlans$.next([plan('goods', 'Goods plan', { requiresDeliveryAddress: true })]);
      component.openOrderPlanModal('goods');
      component.orderPricingPreview.set({
        totalPrice: 10,
        grandTotal: 10,
        taxTotal: 1.9,
        taxRate: 19,
        totalGross: 11.9,
      } as never);
      component.orderShippingPreview.set({ status: 'charged', net: 4.95, currency: 'EUR' } as never);

      const shippingRow = component.orderPricingLeadingRows().at(-1);

      expect(shippingRow).toEqual(expect.objectContaining({ amount: 4.95, borderBottom: true }));
      expect(component.orderPricingTotalsSummary()).toEqual({
        subtotalNet: 14.95,
        taxRows: [{ taxRate: 19, taxAmount: 2.84 }],
        totalGross: 17.79,
      });

      component.orderShippingPreview.set({ status: 'free', net: 0, currency: 'EUR' } as never);
      expect(component.orderPricingLeadingRows().at(-1)?.text).toBe('Free');
      expect(component.orderPricingTotalsSummary()?.totalGross).toBe(11.9);

      component.orderShippingPreview.set({ status: 'unavailable', net: 0, currency: 'EUR' } as never);
      expect(component.orderPricingLeadingRows()).toHaveLength(1);
    });

    it('edits a cart line whose plan is only in a later batch of the plan list (no fallback to the catalog)', () => {
      const all = activePlans$.value;

      plansLoading$.next(true);
      activePlans$.next(all.slice(0, 10));
      component.openOrderPlanModal(null, {
        id: 'i9',
        kind: 'plan',
        plan: { planId: 'db', requestedConfig: {}, addonIds: [], addonConfigs: {} },
      } as never);
      activePlans$.next(all);
      plansLoading$.next(false);

      expect(component.orderPlanId).toBe('db');
      expect(component.orderEditingCartItemId()).toBe('i9');
      expect(component.showOrderPlanCatalog()).toBe(false);
    });

    it('keeps the provider of a price calculator link when the service types load after the plans', () => {
      const plan = {
        id: 'flex',
        name: 'Flex',
        serviceTypeId: 'st-1',
        allowCustomerProviderSelection: true,
        allowedProviders: [],
      };

      typesLoading$.next(true);
      activePlans$.next([plan]);
      component.openOrderPlanModal('flex', null, { requestedConfig: { provider: 'hetzner' }, addonIds: [] });

      expect(component.orderPlanId).toBe('');

      serviceTypes$.next([{ id: 'st-1', allowedProviders: ['aws', 'hetzner'] }]);
      typesLoading$.next(false);

      expect(component.orderPlanId).toBe('flex');
      expect(component.orderProvisioningProvider).toBe('hetzner');

      // The page reloads both lists (opened from cached ones): the types arrive before the plans.
      component.ngOnInit();
      plansLoading$.next(true);
      typesLoading$.next(true);
      activePlans$.next([]);
      serviceTypes$.next([]);
      serviceTypes$.next([{ id: 'st-1', allowedProviders: ['aws', 'hetzner'] }]);
      typesLoading$.next(false);
      activePlans$.next([plan]);
      plansLoading$.next(false);

      expect(component.orderProvisioningProvider).toBe('hetzner');
    });

    it('never shows the catalog when editing a cart line (the plan is fixed)', () => {
      component.openOrderPlanModal(null, {
        id: 'i1',
        kind: 'plan',
        plan: { planId: 'p3', requestedConfig: {}, addonIds: [], addonConfigs: {} },
      } as never);

      expect(component.orderEditingCartItemId()).toBe('i1');
      expect(component.showOrderPlanCatalog()).toBe(false);
      expect(component.showOrderWizardBackButton()).toBe(false);
    });
  });

  it('plan wizard: adds the configured plan to the cart instead of ordering it', () => {
    const cartFacade = TestBed.inject(CartFacade) as unknown as Record<string, jest.Mock>;
    const subscriptionsFacade = TestBed.inject(SubscriptionsFacade) as unknown as Record<string, jest.Mock>;

    component.orderPlanId = 'p1';
    component.onSubmitOrderPlan();

    expect(cartFacade['addPlan']).toHaveBeenCalledWith(
      expect.objectContaining({
        planId: 'p1',
        addonIds: [],
        requestedConfig: expect.objectContaining({ service: 'agenstra-controller' }),
      }),
    );
    expect(subscriptionsFacade['createSubscription']).not.toHaveBeenCalled();
    expect(component.orderCartSubmitting()).toBe(true);
  });

  it('plan wizard: OS image picker offers compatible images, preselects the plan default and sends the choice', () => {
    const cartFacade = TestBed.inject(CartFacade) as unknown as Record<string, jest.Mock>;
    const serviceTypesService = TestBed.inject(ServiceTypesService) as unknown as Record<string, jest.Mock>;
    const plan = {
      id: 'p1',
      name: 'Plan',
      serviceTypeId: 'st-1',
      allowedProviders: ['hetzner'],
      allowCustomerProviderSelection: false,
      allowCustomerServerTypeSelection: false,
      allowCustomerLocationSelection: false,
      allowCustomerOsImageSelection: true,
      allowedOsImages: ['ubuntu-24.04', 'ubuntu-22.04', 'debian-12'],
      providerConfigDefaults: { osImage: 'ubuntu-22.04' },
    };

    serviceTypesService['getProviderOsImages'].mockReturnValue(
      of(
        ['ubuntu-26.04', 'ubuntu-24.04', 'ubuntu-22.04', 'debian-12'].map((id) => ({
          id,
          providerImage: id,
          distribution: id.split('-')[0],
          version: id.split('-')[1],
          label: id.replace('-', ' '),
          architectures: [],
        })),
      ),
    );
    activePlans$.next([plan]);
    component.orderPlanId = 'p1';
    component.onOrderPlanIdChange();

    expect(serviceTypesService['getProviderOsImages']).toHaveBeenCalledWith('hetzner', 'st-1', {
      serverType: null,
      customerCloudAccountId: null,
    });

    component.orderProvisioningOptions = [
      { optionKey: 'none', type: 'none', label: 'Bare server', compatibleOsImages: ['ubuntu>=22.04'] },
      { optionKey: 'custom:s', type: 'custom', scriptId: 's', label: 'Debian app', compatibleOsImages: ['debian-*'] },
    ];
    component.orderProvisioningOptionKey = 'none';

    expect(component.orderHasConfigurationStep()).toBe(true);
    expect(component.showOrderOsImagePicker()).toBe(true);
    // Outside the allow-list (26.04) is not offered; Debian is shown but not selectable for the bare server.
    expect(component.orderOsImageResolution().choices.map((choice) => [choice.id, choice.disabled])).toEqual([
      ['ubuntu-24.04', false],
      ['ubuntu-22.04', false],
      ['debian-12', true],
    ]);
    expect(component.orderEffectiveOsImage()).toBe('ubuntu-22.04');

    // An add-on that needs Ubuntu 24.04+ moves the preselection and rules out the Debian option.
    component.orderAddons = [
      {
        id: 'a1',
        key: 'agent',
        name: 'Agent',
        implementationType: 'module',
        periodPrice: 1,
        orderFields: [],
        mandatory: false,
        compatibleProviders: [],
        compatibleOsImages: ['ubuntu>=24.04'],
      },
    ];
    component.toggleOrderAddon('a1', true);

    expect(component.orderOsImageResolution().selectable).toEqual(['ubuntu-24.04']);
    expect(component.orderEffectiveOsImage()).toBe('ubuntu-24.04');
    expect(component.isOrderProvisioningOptionOsIncompatible(component.orderProvisioningOptions[1])).toBe(true);
    expect(component.isOrderProvisioningOptionOsIncompatible(component.orderProvisioningOptions[0])).toBe(false);
    expect(component.isOrderOsImageReady()).toBe(true);

    // Provider-restricted add-ons on a plan without provider selection are checked against the plan's provider.
    component.orderAddons = [{ ...component.orderAddons[0], compatibleProviders: ['hetzner'] }];

    expect(component.isOrderAddonInvalid('a1')).toBe(false);
    expect(component.orderOsImageResolution().selectable).toEqual(['ubuntu-24.04']);

    component.onSubmitOrderPlan();

    expect(cartFacade['addPlan']).toHaveBeenCalledWith(
      expect.objectContaining({ requestedConfig: expect.objectContaining({ osImage: 'ubuntu-24.04' }) }),
    );
  });

  it('plan wizard: without customer OS selection the image is shown but not sent', () => {
    const cartFacade = TestBed.inject(CartFacade) as unknown as Record<string, jest.Mock>;
    const serviceTypesService = TestBed.inject(ServiceTypesService) as unknown as Record<string, jest.Mock>;

    serviceTypesService['getProviderOsImages'].mockReturnValue(
      of([
        {
          id: 'ubuntu-26.04',
          providerImage: 'x',
          distribution: 'ubuntu',
          version: '26.04',
          label: 'Ubuntu 26.04',
          architectures: [],
        },
      ]),
    );
    activePlans$.next([
      {
        id: 'p1',
        name: 'Plan',
        serviceTypeId: 'st-1',
        allowedProviders: ['hetzner'],
        allowCustomerOsImageSelection: false,
        allowedOsImages: [],
        providerConfigDefaults: {},
      },
    ]);
    component.orderPlanId = 'p1';
    component.onOrderPlanIdChange();

    expect(component.showOrderOsImagePicker()).toBe(false);
    expect(component.orderOsImageSummaryLabel()).toBe('Ubuntu 26.04');

    component.onSubmitOrderPlan();

    expect(cartFacade['addPlan']).toHaveBeenCalledWith(
      expect.objectContaining({ requestedConfig: expect.not.objectContaining({ osImage: expect.anything() }) }),
    );
  });

  it('plan wizard: updates an edited cart line and sends masked secrets back unchanged', () => {
    const cartFacade = TestBed.inject(CartFacade) as unknown as Record<string, jest.Mock>;

    component.openOrderPlanModal(null, {
      id: 'i1',
      kind: 'plan',
      plan: {
        planId: 'p1',
        requestedConfig: { service: 'agenstra-controller', smtp: { password: CART_SECRET_PLACEHOLDER } },
        addonIds: [],
        addonConfigs: {},
      },
    } as never);
    component.orderPlanId = 'p1';

    expect(component.orderEditingCartItemId()).toBe('i1');
    expect(component.orderSecretPlaceholder('smtp.password')).toBe('Unchanged');

    component.onSubmitOrderPlan();

    expect(cartFacade['updateItem']).toHaveBeenCalledWith(
      'i1',
      expect.objectContaining({
        requestedConfig: expect.objectContaining({
          smtp: expect.objectContaining({ password: CART_SECRET_PLACEHOLDER }),
        }),
      }),
    );
    expect(cartFacade['addPlan']).not.toHaveBeenCalled();
  });

  it('profile: saves the buyer reference / e-invoice address normalized and blocks an invalid address', () => {
    const profileFacade = TestBed.inject(CustomerProfileFacade) as unknown as Record<string, jest.Mock>;

    component.profileForm = {
      customerType: 'business',
      country: 'DE',
      buyerReference: ' 991-12345-67 ',
      einvoiceEndpoint: 'invalid',
    };
    component.onSubmitProfile();
    expect(profileFacade['updateCustomerProfile']).not.toHaveBeenCalled();

    component.profileForm.einvoiceEndpoint = '';
    component.onSubmitProfile();
    expect(profileFacade['updateCustomerProfile']).toHaveBeenCalledWith(
      expect.objectContaining({ buyerReference: '991-12345-67', einvoiceEndpoint: null }),
    );
    expect(profileFacade['updateCustomerProfile'].mock.calls[0][0]).not.toHaveProperty('einvoiceFormat');
  });

  it('profile: changes the billing currency only when it was changed and may change', () => {
    const profileFacade = TestBed.inject(CustomerProfileFacade) as unknown as Record<string, jest.Mock>;

    component.profileForm = { country: 'DE' };
    component.profileCurrency = 'EUR';
    component.profileCurrencyInitial = 'EUR';
    component.onSubmitProfile();
    expect(profileFacade['updateCustomerProfile'].mock.calls[0]).toHaveLength(1);

    component.profileCurrency = 'USD';
    component.onSubmitProfile();
    expect(profileFacade['updateCustomerProfile'].mock.calls[1][1]).toBe('USD');

    component.profileCurrencyChangeable = false;
    component.onSubmitProfile();
    expect(profileFacade['updateCustomerProfile'].mock.calls[2]).toHaveLength(1);
  });

  describe('profile modal opened before the profile loaded (deep link ?profile=true)', () => {
    function useProfileStore(initial: { profile: unknown; loading: boolean; loaded: boolean }) {
      const profile$ = new BehaviorSubject<unknown>(initial.profile);
      const loading$ = new BehaviorSubject(initial.loading);
      const loaded$ = new BehaviorSubject(initial.loaded);
      const facade = TestBed.inject(CustomerProfileFacade) as unknown as Record<string, jest.Mock>;

      facade['getCustomerProfile$'] = jest.fn(() => profile$);
      facade['getCustomerProfileLoading$'] = jest.fn(() => loading$);
      facade['getCustomerProfileLoaded$'] = jest.fn(() => loaded$);
      facade['loadCustomerProfile'] = jest.fn(() => loading$.next(true));

      return { profile$, loading$, loaded$, facade };
    }

    const stored = {
      firstName: 'Ada',
      city: 'Berlin',
      email: 'ada@example.com',
      notificationRouting: { invoicing: { email: 'ap@example.com', cc: ['c@example.com'] } },
    };

    it('waits for the load instead of filling the form from the initial empty state', () => {
      const store = useProfileStore({ profile: null, loading: false, loaded: false });

      component.openEditProfileModal();

      // Initial state: nothing taken yet; the opener starts the load itself.
      expect(component.profileForm.city).toBeUndefined();
      expect(store.facade['loadCustomerProfile']).toHaveBeenCalledTimes(1);

      store.profile$.next(stored);
      store.loaded$.next(true);
      store.loading$.next(false);

      expect(component.profileForm).toEqual(
        expect.objectContaining({ firstName: 'Ada', city: 'Berlin', email: 'ada@example.com' }),
      );
      expect(component.profileRouting.invoicing).toEqual({ email: 'ap@example.com', cc: ['c@example.com'] });
    });

    it('does not start a second load while one is running', () => {
      const store = useProfileStore({ profile: null, loading: true, loaded: false });

      component.openEditProfileModal();

      expect(store.facade['loadCustomerProfile']).not.toHaveBeenCalled();
      expect(component.profileForm.city).toBeUndefined();
    });

    it('fills the form right away when the profile is already loaded', () => {
      const store = useProfileStore({ profile: stored, loading: false, loaded: true });

      component.openEditProfileModal();

      expect(store.facade['loadCustomerProfile']).not.toHaveBeenCalled();
      expect(component.profileForm.city).toBe('Berlin');
    });
  });
});
