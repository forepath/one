import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import {
  AdminInventoryService,
  AdminPromotionsFacade,
  AdminPromotionsService,
  ServicePlansFacade,
  ServiceTypesFacade,
  type AdminPromotionResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

import {
  AdminPromotionsPageComponent,
  mergeArticleOptions,
  promotionPlanOptions,
} from './admin-promotions-page.component';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

const promotion = (id: string, isActive = true): AdminPromotionResponse =>
  ({
    id,
    code: `CODE-${id}`,
    name: `Promotion ${id}`,
    isActive,
    redeemableFrom: '2026-01-01T00:00:00Z',
    redeemableTo: '2026-12-31T00:00:00Z',
    advantageType: 'free_days',
    advantageConfig: { days: 7 },
    subscriptionEligibility: 'new',
    redemptionCount: 2,
  }) as unknown as AdminPromotionResponse;

describe('AdminPromotionsPageComponent (data list)', () => {
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; info: jest.Mock; warning: jest.Mock };
  const lastResult = () => notify.result.mock.calls.at(-1)?.[0] as { tone: string; message: string } | undefined;
  let service: { deactivate: jest.Mock };
  let inventory: { listArticles: jest.Mock };
  let facade: Record<string, jest.Mock>;
  let component: AdminPromotionsPageComponent;
  let deactivating$: BehaviorSubject<boolean>;
  let mutationError$: BehaviorSubject<string | null>;

  beforeEach(() => {
    deactivating$ = new BehaviorSubject(false);
    mutationError$ = new BehaviorSubject<string | null>(null);
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
    service = { deactivate: jest.fn() };
    inventory = {
      listArticles: jest.fn(() =>
        of({
          items: [
            { id: 'a1', name: 'Router', shopTitle: 'Fiber router', articleNumber: 'ART-1', shopEnabled: true },
            { id: 'a2', name: 'Cable', shopTitle: null, articleNumber: 'ART-2', shopEnabled: false },
          ],
          total: 2,
        }),
      ),
    };
    facade = {
      getPromotions$: jest.fn(() => of([promotion('a'), promotion('b'), promotion('c', false)])),
      getLoading$: jest.fn(() => of(false)),
      getCreating$: jest.fn(() => of(false)),
      getUpdating$: jest.fn(() => of(false)),
      getDeactivating$: jest.fn(() => deactivating$),
      getError$: jest.fn(() => of(null)),
      getMutationError$: jest.fn(() => mutationError$),
      clearMutationError: jest.fn(),
      getRedemptions$: jest.fn(() => of([])),
      getRedemptionsLoading$: jest.fn(() => of(false)),
      getTotal$: jest.fn(() => of(3)),
      getRedemptionsTotal$: jest.fn(() => of(0)),
      loadPromotions: jest.fn(),
      loadRedemptions: jest.fn(),
      deactivatePromotion: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: NotifyService, useValue: notify },
        DatePipe,
        { provide: AdminPromotionsFacade, useValue: facade },
        { provide: AdminPromotionsService, useValue: service },
        { provide: AdminInventoryService, useValue: inventory },
        { provide: ServicePlansFacade, useValue: { getServicePlans$: () => of([]), loadServicePlans: jest.fn() } },
        { provide: ServiceTypesFacade, useValue: { getServiceTypes$: () => of([]), loadServiceTypes: jest.fn() } },
      ],
    });
    component = TestBed.runInInjectionContext(() => new AdminPromotionsPageComponent());
  });

  it('toasts the outcome of row-menu deactivations (modal errors stay inline)', () => {
    component.ngOnInit();

    deactivating$.next(true);
    deactivating$.next(false);
    expect(notify.success).toHaveBeenCalledWith('The promotion was deactivated.');

    deactivating$.next(true);
    mutationError$.next('Not allowed');
    deactivating$.next(false);
    expect(notify.error).toHaveBeenCalledWith('Not allowed');

    component.openCreateModal();
    expect(facade['clearMutationError']).toHaveBeenCalled();
  });

  it('shows State + promotion name + code, ⋮ Deactivate only for active ones, and no raw id column', () => {
    expect(component.columns[0]).toEqual(expect.objectContaining({ id: 'status', type: 'state' }));
    expect(component.columns[1]).toEqual(expect.objectContaining({ id: 'name', required: true }));
    expect(component.columns.map((c) => c.id)).not.toContain('id');
    expect(component.rowMenu(promotion('a')).map((item) => item.id)).toEqual([
      'edit',
      'redemptions',
      'deactivate',
      'copy-id',
    ]);
    expect(component.rowMenu(promotion('c', false)).map((item) => item.id)).not.toContain('deactivate');
    expect(component.redemptionColumns[0]).toEqual(expect.objectContaining({ type: 'state' }));
  });

  it('bulk Deactivate calls deactivate per active promotion with per-item results (incl. denied)', async () => {
    service.deactivate.mockImplementation((id: string) => (id === 'b' ? throwError(() => ({ status: 403 })) : of({})));
    component.selected.set(['a', 'b', 'c']);

    await component.deactivateSelected();

    expect(service.deactivate).toHaveBeenCalledTimes(2);
    expect(service.deactivate).not.toHaveBeenCalledWith('c');
    expect(lastResult()?.message).toContain('1 done');
    expect(lastResult()?.message).toContain('1 not allowed');
    // Reloads the current page (replace-page), not page 1 / append.
    expect(facade['loadPromotions']).toHaveBeenLastCalledWith({ search: undefined, page: 1, pageSize: 25 });
  });

  it('loads the requested page with the search (server paging) and redemptions page by page', () => {
    component.paging.page.set(3);
    component.paging.reload();
    expect(facade['loadPromotions']).toHaveBeenLastCalledWith({ search: undefined, page: 3, pageSize: 25 });

    component.openRedemptionsModal(promotion('a'));
    TestBed.tick();
    expect(facade['loadRedemptions']).toHaveBeenLastCalledWith('a', 1, 25);

    component.redemptionsPage.set(2);
    TestBed.tick();
    expect(facade['loadRedemptions']).toHaveBeenLastCalledWith('a', 2, 25);
  });

  it('builds applicable-plan multi-select options (DB-08) and fits 1440 px (DB-02: eligibility off by default)', () => {
    expect(
      promotionPlanOptions(
        [
          { id: 'p1', name: 'Basic', serviceTypeId: 't1' },
          { id: 'p2', name: 'Free', serviceTypeId: null },
        ],
        [{ id: 't1', name: 'Cloud server' }],
      ),
    ).toEqual([
      { value: 'p1', label: 'Basic', hint: 'Cloud server' },
      { value: 'p2', label: 'Free' },
    ]);

    const component = TestBed.createComponent(AdminPromotionsPageComponent).componentInstance;
    const form = { applicablePlanIds: [] as string[] } as never as { applicablePlanIds: string[] };

    component.onApplicablePlansChange(['p1'], form as never);
    expect(form.applicablePlanIds).toEqual(['p1']);
    expect(component.columns.find((column) => column.id === 'eligibility')?.hidden).toBe(true);
    expect(
      component.advantageSummaryLabel({
        advantageType: 'fixed_amount_net',
        advantageConfig: { amountNet: 5 },
      } as never),
    ).toBe('€5.00 net credit');
  });

  it('sends currency amounts for fixed-amount promotions only', () => {
    facade['createPromotion'] = jest.fn();
    facade['updatePromotion'] = jest.fn();
    component.openCreateModal();
    component.createForm = { ...component.createForm, code: 'SAVE', name: 'Save', advantageConfig: { amountNet: 10 } };
    component.setCurrencyRows('create', [
      { currency: 'USD', amount: '12' },
      { currency: 'GBP', amount: '' },
    ]);

    component.submitCreate();

    expect(facade['createPromotion']).toHaveBeenCalledWith(
      expect.objectContaining({ prices: [{ currency: 'USD', amount: 12 }] }),
    );

    component.openEditModal({
      ...promotion('a'),
      advantageType: 'fixed_amount_net',
      advantageConfig: { amountNet: 10 },
      prices: [{ currency: 'CHF', amount: 9.5 }],
    } as AdminPromotionResponse);
    expect(component.currencyRows('edit')).toEqual([{ currency: 'CHF', amount: '9.5' }]);

    component.editForm = { ...component.editForm, advantageType: 'free_days', advantageConfig: { days: 7 } };
    component.submitEdit();

    expect(facade['updatePromotion']).toHaveBeenCalledWith('a', expect.objectContaining({ prices: undefined }));
  });

  describe('product scopes and percentage', () => {
    beforeEach(() => {
      facade['createPromotion'] = jest.fn();
      facade['updatePromotion'] = jest.fn();
    });

    it('sends the plan and article scopes with their lists only when selected', () => {
      component.openCreateModal();
      component.createForm = {
        ...component.createForm,
        code: 'SHOP',
        name: 'Shop',
        advantageConfig: { amountNet: 10 },
        planScope: 'none',
        applicablePlanIds: ['p1'],
        articleScope: 'selected',
        applicableArticleIds: ['a1'],
      };

      component.submitCreate();

      expect(facade['createPromotion']).toHaveBeenCalledWith(
        expect.objectContaining({
          planScope: 'none',
          applicablePlanIds: undefined,
          articleScope: 'selected',
          applicableArticleIds: ['a1'],
        }),
      );
    });

    it('converts percentage inputs (empty periods = lifetime) and keeps plan-only types off articles', () => {
      component.openCreateModal();
      component.createForm = { ...component.createForm, code: 'PCT', name: 'Percent', advantageType: 'percentage' };
      component.onAdvantageTypeChange(component.createForm);
      component.createForm.advantageConfig = { percent: '15', billingPeriods: '', maxDiscountNet: '20,5' };
      component.createForm.articleScope = 'all';

      component.submitCreate();

      expect(facade['createPromotion']).toHaveBeenLastCalledWith(
        expect.objectContaining({
          advantageType: 'percentage',
          advantageConfig: { percent: 15, billingPeriods: null, maxDiscountNet: 20.5 },
          articleScope: 'all',
          prices: undefined,
        }),
      );

      component.createForm.advantageType = 'free_days';
      component.onAdvantageTypeChange(component.createForm);

      expect(component.createForm.articleScope).toBe('none');
      expect(component.supportsArticles('free_billing_periods')).toBe(false);
    });

    it('opens older promotions with the inferred plan scope and their articles', () => {
      component.openEditModal({
        ...promotion('a'),
        applicablePlanIds: ['p1'],
        applicableArticles: [{ id: 'a9', articleNumber: 'ART-9', name: 'Old article' }],
      } as AdminPromotionResponse);

      expect(component.editForm.planScope).toBe('selected');
      expect(component.editForm.articleScope).toBe('none');
      expect(component.articleOptions()).toEqual([{ value: 'a9', label: 'Old article', hint: 'ART-9' }]);
    });

    it('lists shop articles once loaded and labels percentages', () => {
      component.ngOnInit();

      expect(inventory.listArticles).toHaveBeenCalledWith({ activeOnly: true, limit: 100 });
      expect(component.articleOptions()).toEqual([{ value: 'a1', label: 'Fiber router', hint: 'ART-1' }]);
      expect(
        mergeArticleOptions(
          [{ value: 'a1', label: 'A' }],
          [
            { value: 'a1', label: 'A' },
            { value: 'a2', label: 'B' },
          ],
        ),
      ).toEqual([
        { value: 'a1', label: 'A' },
        { value: 'a2', label: 'B' },
      ]);
      expect(
        component.advantageSummaryLabel({
          advantageType: 'percentage',
          advantageConfig: { percent: 15, billingPeriods: 3 },
        } as never),
      ).toBe('15% off for 3 billing periods');
      expect(
        component.redemptionSubscriptionLabel({
          articleOrderId: 'o1',
          articleOrderNumber: 'ORD-2026-00001',
          subscriptionId: null,
        } as never),
      ).toBe('Order ORD-2026-00001');
    });
  });
});
