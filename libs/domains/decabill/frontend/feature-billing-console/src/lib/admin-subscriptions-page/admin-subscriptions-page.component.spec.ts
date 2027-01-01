import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import {
  AdminBillingFacade,
  AdminBillingService,
  AdminSubscriptionsFacade,
  MetersFacade,
  SubscriptionMetersFacade,
  type AdminSubscriptionListItem,
  type UsageMeterEntryResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { AdminSubscriptionsPageComponent } from './admin-subscriptions-page.component';

jest.mock('../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));

/** Facade stub: unknown members are spies returning `of([])` that can also be subscribed to as streams. */
function facadeStub(overrides: Record<string, unknown> = {}): Record<string, unknown> {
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

const sub = (id: string, status: string): AdminSubscriptionListItem =>
  ({ id, number: `SUB-${id}`, status, planName: `Plan ${id}`, items: [] }) as unknown as AdminSubscriptionListItem;
const entry = (id: string): UsageMeterEntryResponse =>
  ({
    id,
    subscriptionId: 's1',
    meterId: 'm1',
    value: 3,
    attachmentType: 'plan',
    periodStart: '',
    periodEnd: '',
  }) as unknown as UsageMeterEntryResponse;

describe('AdminSubscriptionsPageComponent (bulk actions)', () => {
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; info: jest.Mock; warning: jest.Mock };
  const lastResult = () => notify.result.mock.calls.at(-1)?.[0] as { tone: string; message: string } | undefined;
  let service: Record<string, jest.Mock>;
  let metersFacade: Record<string, unknown>;
  let component: AdminSubscriptionsPageComponent;

  beforeEach(() => {
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), info: jest.fn(), warning: jest.fn() };
    service = {
      cancelSubscription: jest.fn(),
      resumeSubscription: jest.fn(),
      deleteSubscriptionMeterEntry: jest.fn(),
      retryAdminServerDeletion: jest.fn(),
      markAdminServerDeleted: jest.fn(),
    };
    metersFacade = facadeStub({
      summaries$: of([]),
      entries$: of([entry('e1'), entry('e2')]),
      loadAll: jest.fn(),
      loadSummaries: jest.fn(),
      loadEntries: jest.fn(),
      entriesTotal$: of(60),
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: NotifyService, useValue: notify },
        DatePipe,
        { provide: AdminBillingService, useValue: service },
        {
          provide: AdminSubscriptionsFacade,
          useValue: facadeStub({
            subscriptions$: of([sub('a1', 'active'), sub('a2', 'active'), sub('p1', 'pending_cancel')]),
            total$: of(3),
            loading$: of(false),
            error$: of(null),
          }),
        },
        { provide: AdminBillingFacade, useValue: facadeStub({ summary$: of(null) }) },
        { provide: MetersFacade, useValue: facadeStub() },
        { provide: SubscriptionMetersFacade, useValue: metersFacade },
      ],
    });
    // Embedded tests set the input through a component ref; the template is not under test here.
    TestBed.overrideTemplate(AdminSubscriptionsPageComponent, '');
    component = TestBed.runInInjectionContext(() => new AdminSubscriptionsPageComponent());
  });

  function render(embeddedUserId: string | null): AdminSubscriptionsPageComponent {
    const fixture = TestBed.createComponent(AdminSubscriptionsPageComponent);

    fixture.componentRef.setInput('embeddedUserId', embeddedUserId);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('toasts the outcome of subscription actions (their confirm dialogs close on confirm)', () => {
    const facade = TestBed.inject(AdminSubscriptionsFacade) as unknown as Record<string, unknown>;
    const canceling$ = new BehaviorSubject(false);
    const deciding$ = new BehaviorSubject(false);
    const mutationError$ = new BehaviorSubject<string | null>(null);

    Object.assign(facade, { canceling$, deciding$, mutationError$ });
    const page = render(null);

    canceling$.next(true);
    canceling$.next(false);
    expect(notify.success).toHaveBeenCalledWith(
      'The subscription was cancelled. It remains active until the end of its current period.',
    );

    page.subscriptionToDecide = sub('o1', 'pending_confirmation');
    page.declineOrder();
    expect(facade['declineSubscription']).toHaveBeenCalledWith('o1', null);
    deciding$.next(true);
    mutationError$.next('Order was already confirmed');
    deciding$.next(false);
    expect(notify.error).toHaveBeenCalledWith('Order was already confirmed');

    mutationError$.next(null);
    page.subscriptionToDecide = sub('o2', 'pending_confirmation');
    page.declineOrder();
    deciding$.next(true);
    deciding$.next(false);
    expect(notify.success).toHaveBeenLastCalledWith('The order was declined.');
  });

  it('routed: loads all customers with the summary and the customer column', () => {
    const facade = TestBed.inject(AdminSubscriptionsFacade) as unknown as Record<string, jest.Mock>;
    const billing = TestBed.inject(AdminBillingFacade) as unknown as Record<string, jest.Mock>;
    const page = render(null);

    expect(page.embedded()).toBe(false);
    expect(facade['loadSubscriptions']).toHaveBeenLastCalledWith({ search: undefined, page: 1, pageSize: 25 });
    expect(billing['loadSummary']).toHaveBeenCalledTimes(1);
    expect(page.tableColumns()).toBe(page.columns);
  });

  it('embedded: loads one customer (also after a bulk action), without summary or customer column', async () => {
    const facade = TestBed.inject(AdminSubscriptionsFacade) as unknown as Record<string, jest.Mock>;
    const billing = TestBed.inject(AdminBillingFacade) as unknown as Record<string, jest.Mock>;
    const page = render('user-1');

    expect(page.embedded()).toBe(true);
    expect(facade['loadSubscriptions']).toHaveBeenLastCalledWith({
      search: undefined,
      page: 1,
      pageSize: 25,
      userId: 'user-1',
    });
    expect(billing['loadSummary']).not.toHaveBeenCalled();
    expect(page.tableColumns().map((column) => column.id)).not.toContain('customer');

    service['cancelSubscription'].mockReturnValue(of({}));
    facade['loadSubscriptions'].mockClear();
    page.selected.set(['a1']);
    await page.cancelSelected();
    expect(service['cancelSubscription']).toHaveBeenCalledWith('a1');
    expect(facade['loadSubscriptions']).toHaveBeenLastCalledWith(expect.objectContaining({ userId: 'user-1' }));
  });

  it('bulk Cancel uses the plural wording and cancels each active contract (incl. a denied one)', async () => {
    service['cancelSubscription'].mockImplementation((id: string) =>
      id === 'a2' ? throwError(() => ({ status: 403 })) : of({}),
    );
    component.selected.set(['a1', 'a2', 'p1']);

    component.openBulkCancelConfirm();
    expect(component.cancelDialogTitle()).toBe('Cancel subscriptions?');
    expect(component.cancelDialogMessage()).toContain('2 selected subscriptions');
    await component.cancelSelected();

    expect(service['cancelSubscription']).toHaveBeenCalledTimes(2);
    expect(service['cancelSubscription']).toHaveBeenCalledWith('a1');
    expect(lastResult()?.message).toContain('1 done');
    expect(lastResult()?.message).toContain('1 not allowed');
  });

  it('single Cancel keeps the singular wording', () => {
    component.openCancelConfirm(sub('a1', 'active'));
    expect(component.cancelDialogTitle()).toBe('Cancel subscription?');
  });

  it('bulk Resume resumes only contracts pending cancellation, with per-item results (incl. denied)', async () => {
    service['resumeSubscription'].mockImplementation(() => throwError(() => ({ status: 403 })));
    component.selected.set(['a1', 'p1']);

    await component.resumeSelected();

    expect(service['resumeSubscription']).toHaveBeenCalledTimes(1);
    expect(service['resumeSubscription']).toHaveBeenCalledWith('p1');
    expect(lastResult()?.message).toContain('1 not allowed');
  });

  it('usage meters modal: bulk Delete of meter entries fans out per entry and reloads the meters', async () => {
    service['deleteSubscriptionMeterEntry'].mockImplementation((_sub: string, id: string) =>
      id === 'e2' ? throwError(() => ({ status: 403 })) : of(undefined),
    );
    component.openMetersModal(sub('s1', 'active'));
    component.selectedEntries.set(['e1', 'e2']);

    await component.deleteSelectedEntries();

    expect(service['deleteSubscriptionMeterEntry']).toHaveBeenCalledWith('s1', 'e1');
    expect(component.entryBulkResult()?.message).toContain('1 done');
    expect(component.entryBulkResult()?.message).toContain('1 not allowed');
    // Summaries + the current entries page (replace-page).
    expect(metersFacade['loadAll']).toHaveBeenCalledWith('s1', 1, 25);
  });

  it('usage meters modal: entries load page 1 on open, then the requested page / size (server total)', () => {
    component.openMetersModal(sub('s1', 'active'));
    TestBed.tick();
    expect(metersFacade['loadSummaries']).toHaveBeenCalledWith('s1');
    expect(metersFacade['loadEntries']).toHaveBeenLastCalledWith('s1', 1, 25);
    expect(component.meterEntriesTotal()).toBe(60);

    component.entriesPage.set(2);
    component.entriesPageSize.set(50);
    TestBed.tick();
    expect(metersFacade['loadEntries']).toHaveBeenLastCalledWith('s1', 2, 50);

    component.selectedEntries.set([]);
    component.openMetersModal(sub('s2', 'active'));
    TestBed.tick();
    expect(metersFacade['loadEntries']).toHaveBeenLastCalledWith('s2', 1, 50);
  });

  it('shows suspended services with their cause in the service rows', () => {
    const state = component.serviceColumns({ id: 's1', status: 'active' } as AdminSubscriptionListItem)[0].state;
    const item = (patch: Record<string, unknown>) => ({ id: 'i1', provisioningStatus: 'active', ...patch }) as never;

    expect(state?.(item({ suspended: true, suspensionCause: 'payment' }))?.label).toBe(
      'Suspended because of overdue invoices',
    );
    expect(state?.(item({ suspended: true, suspensionCause: 'administrative' }))).toEqual(
      expect.objectContaining({ label: 'Suspended by an admin', tone: 'danger' }),
    );
    expect(state?.(item({ suspended: false }))?.label).not.toContain('Suspended');
  });

  it('offers confirm / decline for plan orders awaiting confirmation and dispatches them', () => {
    const pending = sub('c1', 'pending_confirmation');
    const ids = component.rowMenu(pending).map((item) => item.id);

    expect(ids).toEqual(expect.arrayContaining(['confirm-order', 'decline-order']));
    expect(component.rowMenu(sub('a1', 'active')).map((item) => item.id)).not.toContain('confirm-order');

    component.onRowAction(pending, 'confirm-order');
    component.confirmOrder();
    expect(component.facade.confirmSubscription).toHaveBeenCalledWith('c1');

    component.onRowAction(pending, 'decline-order');
    component.declineNote = '  Out of stock  ';
    component.declineOrder();
    expect(component.facade.declineSubscription).toHaveBeenCalledWith('c1', 'Out of stock');
  });

  describe('servers left at the provider', () => {
    const ended = sub('x1', 'canceled');
    const item = (patch: Record<string, unknown> = {}) =>
      ({ id: 'i1', provisioningStatus: 'active', hasProviderReference: true, ...patch }) as never;

    it('offers the actions only for ended services with a leftover platform server', () => {
      const ids = (row: AdminSubscriptionListItem, patch = {}) =>
        component
          .serviceRowMenu(row)(item(patch))
          .map((entry) => entry.id);

      expect(ids(ended)).toEqual(['retry-deletion', 'mark-deleted']);
      expect(ids(ended, { hasProviderReference: false })).toEqual([]);
      expect(ids(ended, { customerCloudAccountId: 'acc-1' })).toEqual([]);
      expect(ids(sub('a1', 'active'))).toEqual(['rename']);
      expect(component.serviceColumns(ended)[0].state?.(item())).toEqual({
        label: 'Server not deleted',
        tone: 'danger',
      });
    });

    it('retries at once and shows the provider error', () => {
      service['retryAdminServerDeletion'].mockReturnValue(throwError(() => ({ error: { message: 'Rejected' } })));
      component.onServiceAction(ended, item(), 'retry-deletion');

      expect(service['retryAdminServerDeletion']).toHaveBeenCalledWith('x1', 'i1');
      expect(notify.error).toHaveBeenCalledWith('Rejected');
      expect(component.leftoverBusy()).toBe(false);
    });

    it('marks a server as deleted after confirmation', () => {
      service['markAdminServerDeleted'].mockReturnValue(of({ success: true }));
      component.onServiceAction(ended, item(), 'mark-deleted');
      expect(service['markAdminServerDeleted']).not.toHaveBeenCalled();

      component.confirmMarkDeleted();
      expect(service['markAdminServerDeleted']).toHaveBeenCalledWith('x1', 'i1');
      expect(notify.success).toHaveBeenCalled();
      expect(component.markDeletedModalOpen()).toBe(false);
    });
  });
});
