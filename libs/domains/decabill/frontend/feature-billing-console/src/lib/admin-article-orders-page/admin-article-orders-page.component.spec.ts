import { TestBed } from '@angular/core/testing';
import { AdminArticleOrdersFacade, type ArticleOrder } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { articleOrderState } from '../shop/shop-labels';

import { AdminArticleOrdersPageComponent } from './admin-article-orders-page.component';

// The delivery address lines pull in the country list (i18n-iso-countries JSON locales), not needed here.
jest.mock('../billing-country-options', () => ({
  getCountryDisplayName: (code: string) => code,
}));

function order(overrides: Partial<ArticleOrder> = {}): ArticleOrder {
  return {
    id: 'o1',
    orderNumber: 'ORD-2026-00001',
    userId: 'u1',
    customerEmail: 'customer@example.com',
    status: 'confirmed',
    deliveryAddress: {} as ArticleOrder['deliveryAddress'],
    currency: 'EUR',
    totalNet: 10,
    customerNote: null,
    invoiceId: 'inv-1',
    confirmedAt: '2026-12-01T10:00:00.000Z',
    decisionNote: null,
    backorderReason: null,
    closedAt: null,
    withdrawnAt: null,
    withdrawalEligibility: { canWithdraw: true, phase: 'unfulfilled' },
    lines: [],
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('AdminArticleOrdersPageComponent (withdrawal)', () => {
  let facade: Record<string, unknown>;
  let deciding$: BehaviorSubject<boolean>;
  let error$: BehaviorSubject<string | null>;
  let withdrawn$: Subject<unknown>;
  let notify: { success: jest.Mock; error: jest.Mock };
  let component: AdminArticleOrdersPageComponent;

  beforeEach(() => {
    deciding$ = new BehaviorSubject(false);
    error$ = new BehaviorSubject<string | null>(null);
    withdrawn$ = new Subject();
    notify = { success: jest.fn(), error: jest.fn() };
    facade = {
      orders$: of([]),
      total$: of(0),
      loading$: of(false),
      deciding$,
      error$: of(null),
      mutationError$: error$,
      summary$: of(null),
      withdrawn$,
      load: jest.fn(),
      loadSummary: jest.fn(),
      confirm: jest.fn(),
      close: jest.fn(),
      decline: jest.fn(),
      withdraw: jest.fn(),
      clearMutationError: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminArticleOrdersFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
      ],
    });
    // Embedded tests set the input through a component ref; the template is not under test here.
    TestBed.overrideTemplate(AdminArticleOrdersPageComponent, '');
    component = TestBed.runInInjectionContext(() => new AdminArticleOrdersPageComponent());
  });

  function render(embeddedUserId: string | null): AdminArticleOrdersPageComponent {
    const fixture = TestBed.createComponent(AdminArticleOrdersPageComponent);

    fixture.componentRef.setInput('embeddedUserId', embeddedUserId);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('routed: loads all customers with the summary and the customer column', () => {
    const page = render(null);

    expect(page.embedded()).toBe(false);
    expect(facade['load']).toHaveBeenLastCalledWith({ limit: 25, offset: 0, search: undefined });
    expect(facade['loadSummary']).toHaveBeenCalledTimes(1);
    expect(page.tableColumns()).toBe(page.columns);
  });

  it('embedded: loads one customer (also after a status filter and refresh), without summary or customer column', () => {
    const page = render('user-1');

    expect(page.embedded()).toBe(true);
    expect(facade['load']).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 0, userId: 'user-1' }));
    expect(facade['loadSummary']).not.toHaveBeenCalled();
    expect(page.tableColumns().map((column) => column.id)).not.toContain('customer');

    page.statusDraft = 'confirmed';
    page.applyFilters();
    TestBed.tick();
    expect(facade['load']).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'confirmed', userId: 'user-1' }));

    page.onRefresh();
    expect(facade['load']).toHaveBeenLastCalledWith(expect.objectContaining({ userId: 'user-1' }));
    expect(facade['loadSummary']).not.toHaveBeenCalled();
  });

  it('labels and filters the withdrawn status', () => {
    expect(component.statuses).toContain('withdrawn');
    expect(articleOrderState('withdrawn')).toEqual({ label: 'Withdrawn', tone: 'neutral', icon: 'box-arrow-left' });
  });

  it('offers "Withdraw for customer" only for orders the server marks withdrawable', () => {
    const ids = (row: ArticleOrder) => component.rowMenu(row).map((item) => item.id);

    expect(ids(order())).toContain('withdraw');
    expect(
      ids(order({ status: 'shipped', withdrawalEligibility: { canWithdraw: false, phase: 'fulfillment_started' } })),
    ).not.toContain('withdraw');
    expect(ids(order({ withdrawalEligibility: undefined }))).not.toContain('withdraw');
  });

  it('withdraws with the trimmed note, closes the dialog and shows the result', () => {
    component.onRowAction(order(), 'withdraw');
    expect(component.withdrawOpen()).toBe(true);
    expect(component.withdrawMessage()).toContain('ORD-2026-00001');

    component.withdrawNote = '  Letter of 2026-12-02  ';
    component.runWithdraw();
    expect(facade['withdraw']).toHaveBeenCalledWith('o1', 'Letter of 2026-12-02');

    deciding$.next(true);
    deciding$.next(false);
    withdrawn$.next({
      ...order({ status: 'withdrawn', withdrawnAt: '2026-12-02T08:00:00.000Z' }),
      withdrawalResult: { invoiceOutcome: 'voided', paymentRefundStatus: 'not_applicable' },
    });

    expect(component.withdrawOpen()).toBe(false);
    expect(component.target()).toBeNull();
    expect(notify.success).toHaveBeenCalledTimes(1);
    expect(notify.success.mock.calls[0][0]).toContain('ORD-2026-00001');
    expect(notify.success.mock.calls[0][0]).toContain('voided');
  });

  it('keeps decision errors in the dialog and toasts the success', () => {
    component.onRowAction(order(), 'confirm');
    expect(facade['clearMutationError']).toHaveBeenCalled();

    component.runConfirm();
    deciding$.next(true);
    error$.next('Out of stock');
    deciding$.next(false);
    expect(component.confirmOpen()).toBe(true);
    expect(notify.error).not.toHaveBeenCalled();

    component.runConfirm();
    error$.next(null);
    deciding$.next(true);
    deciding$.next(false);
    expect(component.confirmOpen()).toBe(false);
    expect(notify.success).toHaveBeenCalledWith('Order ORD-2026-00001 was confirmed.');
  });

  it('sends no note when the note is empty', () => {
    component.onRowAction(order(), 'withdraw');
    component.withdrawNote = '   ';
    component.runWithdraw();

    expect(facade['withdraw']).toHaveBeenCalledWith('o1', null);
  });

  it('shows the withdrawal date in the row detail', () => {
    const keys = component.detailItems(order({ withdrawnAt: '2026-12-02T08:00:00.000Z' })).map((item) => item.key);

    expect(keys).toContain('withdrawnAt');
    expect(component.detailItems(order()).map((item) => item.key)).not.toContain('withdrawnAt');
  });
});
