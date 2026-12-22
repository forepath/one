import '@angular/localize/init';

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  AdminWebhooksFacade,
  createAdminWebhookFailure,
  deleteAdminWebhookFailure,
  deleteAdminWebhookSuccess,
  testAdminWebhookSuccess,
  NOTIFICATION_ADMIN_ENVIRONMENT,
  WebhookAuthType,
  WebhookEndpointsService,
  WebhookHttpMethod,
  type WebhookEndpointResponseDto,
} from '@forepath/shared/frontend/data-access-notifications';
import { provideMockActions } from '@ngrx/effects/testing';
import { type Action } from '@ngrx/store';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';

import { WebhookManagerComponent } from './webhook-manager.component';

function endpoint(id: string, name: string, overrides: Partial<WebhookEndpointResponseDto> = {}) {
  return {
    id,
    scopeKey: 'app',
    name,
    url: `https://hooks.example.com/${name}`,
    httpMethod: WebhookHttpMethod.POST,
    subscribedEvents: ['ticket.created'],
    enabled: true,
    authType: WebhookAuthType.NONE,
    hasAuthValue: false,
    consecutiveFailures: 0,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  } as WebhookEndpointResponseDto;
}

describe('WebhookManagerComponent', () => {
  let fixture: ComponentFixture<WebhookManagerComponent>;
  let facade: Record<string, unknown>;
  let service: {
    list: jest.Mock;
    delete: jest.Mock;
    update: jest.Mock;
    test: jest.Mock;
    listDeliveries: jest.Mock;
  };
  let actions$: Subject<Action>;
  let notify: { success: jest.Mock; error: jest.Mock; result: jest.Mock; notify: jest.Mock };

  beforeEach(async () => {
    actions$ = new Subject<Action>();
    facade = {
      loading$: new BehaviorSubject(false),
      error$: new BehaviorSubject(null),
      saving$: new BehaviorSubject(false),
      deleting$: new BehaviorSubject(false),
      testing$: new BehaviorSubject(false),
      eventTypes$: new BehaviorSubject([]),
      eventTypesLoading$: new BehaviorSubject(false),
      lastCreatedSigningSecret$: new BehaviorSubject(null),
      lastTestDelivery$: new BehaviorSubject(null),
      rotating$: new BehaviorSubject(false),
      rotateError$: new BehaviorSubject(null),
      lastRotatedSigningSecret$: new BehaviorSubject(null),
      load: jest.fn(),
      loadEventTypes: jest.fn(),
      rotateSigningSecret: jest.fn(),
      clearRotatedSigningSecret: jest.fn(),
      clearError: jest.fn(),
      clearTestResult: jest.fn(),
      clearCreatedSigningSecret: jest.fn(),
    };
    notify = { success: jest.fn(), error: jest.fn(), result: jest.fn(), notify: jest.fn() };
    service = {
      list: jest.fn(() =>
        of([
          endpoint('w-1', 'ops'),
          endpoint('w-2', 'billing', { consecutiveFailures: 3 }),
          endpoint('w-3', 'paused', { enabled: false }),
        ]),
      ),
      delete: jest.fn((id: string) =>
        id === 'w-2' ? throwError(() => new HttpErrorResponse({ status: 403 })) : of(undefined),
      ),
      update: jest.fn(() => of({})),
      test: jest.fn(() => of({ success: true })),
      listDeliveries: jest.fn(() => of({ items: [], total: 0 })),
    };

    await TestBed.configureTestingModule({
      imports: [WebhookManagerComponent],
      providers: [
        provideMockActions(() => actions$),
        { provide: AdminWebhooksFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
        { provide: WebhookEndpointsService, useValue: service },
        {
          provide: NOTIFICATION_ADMIN_ENVIRONMENT,
          useValue: { apiUrl: 'https://api.example.com', webhooksBasePath: 'admin/webhooks', applicationId: 'app' },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(WebhookManagerComponent);
    fixture.detectChanges();
  });

  const el = () => fixture.nativeElement as HTMLElement;

  it('renders the webhooks as a table with readable states', () => {
    const component = fixture.componentInstance;
    const state = component.columns[0].state;

    expect(el().querySelector('[data-testid="webhook-manager-table"]')?.textContent).toContain('billing');
    expect(state?.(endpoint('x', 'x', { consecutiveFailures: 3 }))?.tone).toBe('warning');
    expect(state?.(endpoint('x', 'x', { enabled: false }))?.label).toBe('Disabled');
  });

  it('loads one page through the list API (pageSize + 1 rows) instead of the store load-all', () => {
    const component = fixture.componentInstance;

    expect(facade['load']).not.toHaveBeenCalled();
    expect(service.list).toHaveBeenLastCalledWith({ limit: 26, offset: 0, search: undefined });
    expect(component.endpoints().map((row) => row.id)).toEqual(['w-1', 'w-2', 'w-3']);
    expect(component.hasNext()).toBe(false);

    service.list.mockReturnValueOnce(
      of(Array.from({ length: 26 }, (_, index) => endpoint(`p-${index}`, `hook-${index}`))),
    );
    component.page.set(2);
    fixture.detectChanges();

    expect(service.list).toHaveBeenLastCalledWith({ limit: 26, offset: 25, search: undefined });
    expect(component.endpoints()).toHaveLength(25);
    expect(component.hasNext()).toBe(true);
  });

  it('sends the debounced search term to the API', async () => {
    fixture.componentInstance.searchQuery.set('  billing ');
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 350));
    fixture.detectChanges();

    expect(service.list).toHaveBeenLastCalledWith({ limit: 26, offset: 0, search: 'billing' });
  });

  it('reloads the shown page after a store mutation and falls back to the previous page when it became empty', () => {
    const component = fixture.componentInstance;

    component.page.set(2);
    fixture.detectChanges();
    service.list.mockClear();
    service.list.mockReturnValueOnce(of([])).mockReturnValueOnce(of([endpoint('w-1', 'ops')]));

    actions$.next(deleteAdminWebhookSuccess({ id: 'w-9' }));
    fixture.detectChanges();
    fixture.detectChanges();

    expect(service.list).toHaveBeenNthCalledWith(1, { limit: 26, offset: 25, search: undefined });
    expect(service.list).toHaveBeenNthCalledWith(2, { limit: 26, offset: 0, search: undefined });
    expect(component.page()).toBe(1);
    expect(component.endpoints().map((row) => row.id)).toEqual(['w-1']);
  });

  it('shows a failed page load as table error', () => {
    service.list.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 500, error: { message: 'boom' } })),
    );
    fixture.componentInstance.onRefresh();
    fixture.detectChanges();

    expect(fixture.componentInstance.tableError()).toBe('boom');
    expect(fixture.componentInstance.endpointsLoading()).toBe(false);
  });

  it('deletes the selected webhooks one by one and reports per-webhook results (incl. denied)', async () => {
    const component = fixture.componentInstance;

    component.selectedEndpointIds.set(['w-1', 'w-2']);
    component.onConfirmBulkDelete();
    await new Promise((resolve) => setTimeout(resolve));

    expect(service.delete).toHaveBeenCalledTimes(2);
    expect(notify.result).toHaveBeenCalledTimes(1);
    expect(notify.result.mock.calls[0][0].message).toContain('1 done');
    expect(notify.result.mock.calls[0][0].message).toContain('1 not allowed');
    expect(el().querySelector('[data-testid="webhook-manager-bulk-result"]')).toBeNull();
    expect(component.selectedEndpointIds()).toEqual(['w-2']);
    // The shown page is reloaded after the bulk action.
    fixture.detectChanges();
    expect(service.list).toHaveBeenCalledTimes(2);
  });

  it('shows a test delivery result as toast instead of a page alert', () => {
    actions$.next(
      testAdminWebhookSuccess({
        delivery: {
          eventType: 'ticket.created',
          httpStatus: 502,
          success: false,
          errorMessage: 'Bad gateway',
        } as never,
      }),
    );

    expect(notify.notify).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'danger', title: 'Test delivery failed.' }),
    );
    expect(notify.notify.mock.calls[0][0].message).toContain('HTTP 502');
    expect(notify.notify.mock.calls[0][0].message).toContain('Bad gateway');
    expect(facade['clearTestResult']).toHaveBeenCalled();
  });

  it('toasts a failed delete and keeps it out of the table error', () => {
    (facade['error$'] as BehaviorSubject<string | null>).next('delete failed');
    actions$.next(deleteAdminWebhookFailure({ error: 'delete failed' }));
    fixture.detectChanges();

    expect(notify.error).toHaveBeenCalledWith('delete failed');
    expect(fixture.componentInstance.tableError()).toBeNull();
  });

  it('keeps a create failure inline while the create dialog is open', () => {
    const component = fixture.componentInstance;

    component.onAddWebhook();
    (facade['error$'] as BehaviorSubject<string | null>).next('name taken');
    actions$.next(createAdminWebhookFailure({ error: 'name taken' }));
    fixture.detectChanges();

    expect(notify.error).not.toHaveBeenCalled();
    expect(document.querySelector('[data-testid="webhook-create-error"]')?.textContent).toContain('name taken');
  });

  it('loads deliveries page by page through the single-endpoint API', () => {
    const component = fixture.componentInstance;

    component.onViewDeliveries(endpoint('w-1', 'ops'));
    fixture.detectChanges();

    expect(service.listDeliveries).toHaveBeenLastCalledWith('w-1', { limit: 25, offset: 0 });

    component.deliveriesPage.set(2);
    fixture.detectChanges();

    expect(service.listDeliveries).toHaveBeenLastCalledWith('w-1', { limit: 25, offset: 25 });
  });

  it('lets the shared picker select the shown event types, searches type and label, keeps unlisted events', () => {
    const component = fixture.componentInstance;

    (facade['eventTypes$'] as BehaviorSubject<unknown>).next([
      { type: 'ticket.created', description: 'A ticket was created' },
      { type: 'ticket.updated', description: 'A ticket was changed' },
      { type: 'invoice.paid', description: 'An invoice was paid' },
    ]);
    component.createForm.subscribedEvents = ['legacy.event'];
    component.createWebhookModalOpen.set(true);
    fixture.detectChanges();

    const search = (value: string) => {
      const input = document.querySelector('[data-testid="create-event-search"] input') as HTMLInputElement;

      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const selectAll = () => document.querySelector('#create-event-all') as HTMLInputElement;
    const count = () => document.querySelector('[data-testid="create-event-count"]')?.textContent?.trim();

    search('ticket');
    selectAll().click();
    fixture.detectChanges();
    expect(component.createForm.subscribedEvents).toEqual(['legacy.event', 'ticket.created', 'ticket.updated']);
    expect(count()).toBe('2 of 3 selected');

    search('PAID');
    expect(document.querySelector('[data-testid="create-event-picker"]')?.textContent).toContain('invoice.paid');
    expect(document.querySelector('#create-event-ticket\\.created')).toBeNull();
    expect(selectAll().checked).toBe(false);

    search('');
    expect(selectAll().indeterminate).toBe(true);
    (document.querySelector('#create-event-ticket\\.created') as HTMLInputElement).click();
    fixture.detectChanges();
    expect(component.createForm.subscribedEvents).toEqual(['legacy.event', 'ticket.updated']);
  });

  it('shows readable event names with the raw type and ignores the backend description', () => {
    const component = fixture.componentInstance;

    (facade['eventTypes$'] as BehaviorSubject<unknown>).next([
      { type: 'acme.widget_comment.created', description: 'acme.widget_comment.created' },
    ]);

    expect(component.eventViews()).toEqual([
      { type: 'acme.widget_comment.created', label: 'Acme widget comment created', description: null, known: false },
    ]);
    expect(component.eventLabel('acme.widget_comment.created')).toBe('Acme widget comment created');

    expect(component.eventPickerItems()).toEqual([
      expect.objectContaining({ id: 'acme.widget_comment.created', label: 'Acme widget comment created', hint: null }),
    ]);
  });

  it('offers the signing-secret rotation in the row menu and rotates with the chosen overlap', () => {
    const component = fixture.componentInstance;
    const target = endpoint('w-1', 'ops');

    expect(component.endpointRowMenu(target).map((item) => item.id)).toContain('rotate-secret');

    component.onEndpointAction(target, 'rotate-secret');
    fixture.detectChanges();

    expect(facade['clearRotatedSigningSecret']).toHaveBeenCalled();
    expect(component.rotateSecretModalOpen()).toBe(true);
    expect(component.rotateOverlapHours()).toBe(24);

    component.rotateOverlapHours.set(0);
    component.confirmRotateSecret();

    expect(facade['rotateSigningSecret']).toHaveBeenCalledWith('w-1', 0);
  });

  it('reveals the rotated secret only for the endpoint in the dialog and forgets it on close', () => {
    const component = fixture.componentInstance;
    const revealed$ = facade['lastRotatedSigningSecret$'] as BehaviorSubject<unknown>;

    component.onRotateSecret(endpoint('w-1', 'ops'));
    revealed$.next({ endpointId: 'w-2', signingSecret: 'other', previousSigningSecretExpiresAt: null });
    expect(component.rotatedSecret()).toBeNull();

    revealed$.next({
      endpointId: 'w-1',
      signingSecret: 'new-secret',
      previousSigningSecretExpiresAt: '2026-10-02T10:00:00.000Z',
    });
    fixture.detectChanges();

    expect(component.rotatedSecret()?.signingSecret).toBe('new-secret');

    component.onCloseRotateSecret();

    expect(component.rotateSecretModalOpen()).toBe(false);
    expect(component.endpointToRotate()).toBeNull();
    expect(facade['clearRotatedSigningSecret']).toHaveBeenCalledTimes(2);
  });
});
