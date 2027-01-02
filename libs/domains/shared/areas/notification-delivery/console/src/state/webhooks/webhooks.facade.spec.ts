import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { provideEffects } from '@ngrx/effects';
import { provideStore } from '@ngrx/store';
import { of, Subject, throwError } from 'rxjs';

import { WebhooksService } from '../../services/webhooks.service';
import { createTestDelivery, createTestWebhook, provideWebhookTokens } from '../../testing/webhooks.testing';

import { webhooksEffects } from './webhooks.effects';
import { WebhooksFacade } from './webhooks.facade';
import { webhooksReducer } from './webhooks.reducer';

const failure = (status: number, error: unknown) => throwError(() => new HttpErrorResponse({ status, error }));

describe('WebhooksFacade', () => {
  const webhook = createTestWebhook();
  const setup = () => {
    const service = {
      list: jest.fn().mockReturnValue(of([webhook])),
      listEventTypes: jest.fn().mockReturnValue(of([{ type: 'order.placed' }])),
      create: jest.fn().mockReturnValue(of({ ...webhook, signingSecret: 's1' })),
      update: jest.fn().mockReturnValue(of(webhook)),
      delete: jest.fn().mockReturnValue(of(undefined)),
      test: jest.fn().mockReturnValue(of(createTestDelivery())),
      rotateSecret: jest.fn().mockReturnValue(of({ ...webhook, signingSecret: 's2' })),
      listDeliveries: jest.fn().mockReturnValue(of({ items: [createTestDelivery()], total: 7 })),
    };
    const notify = { success: jest.fn(), error: jest.fn(), notify: jest.fn(), result: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        provideStore({ webhooks: webhooksReducer }),
        provideEffects(webhooksEffects),
        provideWebhookTokens(),
        WebhooksFacade,
        { provide: WebhooksService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });
    const facade = TestBed.inject(WebhooksFacade);

    return { facade, service, notify, state: facade.state };
  };

  it('asks for one row more to know whether there is another page', () => {
    const { facade, service, state } = setup();

    service.list.mockReturnValue(of([webhook, createTestWebhook({ id: 'w2' })]));
    facade.load({ pageSize: 1, search: 'shop' });

    expect(service.list).toHaveBeenCalledWith({ search: 'shop', limit: 2, offset: 0 });
    expect(state()).toMatchObject({ webhooks: [webhook], hasNext: true, loading: false });
  });

  it('goes back a page when the page is empty', () => {
    const { facade, service, state } = setup();

    service.list.mockReturnValueOnce(of([]));
    facade.load({ page: 2 });

    expect(state()).toMatchObject({ query: { page: 1 }, webhooks: [webhook] });
  });

  it('shows why the page could not be loaded', () => {
    const { facade, service, state } = setup();

    service.list.mockReturnValue(failure(500, { message: 'Database down' }));
    facade.load();

    expect(state()).toMatchObject({ loadError: 'Database down', loading: false });
  });

  it('loads quietly when something has changed', () => {
    const { facade, service, state } = setup();

    service.list.mockReturnValue(new Subject());
    facade.reload();

    expect(service.list).toHaveBeenCalled();
    expect(state().loading).toBe(false);
  });

  it('starts without a search and knows the event types, also when they cannot be loaded', () => {
    const { facade, service, state } = setup();

    facade.load({ search: 'shop', page: 1, pageSize: 50 });
    facade.enter();
    expect(state()).toMatchObject({
      eventTypes: ['order.placed'],
      webhooks: [webhook],
      query: { search: '', page: 1, pageSize: 50 },
    });

    service.listEventTypes.mockReturnValue(failure(500, {}));
    facade.enter();
    expect(state()).toMatchObject({ eventTypes: ['order.placed'], eventTypesLoading: false });
  });

  it('shows the secret of a new webhook and loads the list again', () => {
    const { facade, service, state } = setup();

    facade.create({ name: 'Shop' } as never);

    expect(state().revealedSecret).toEqual({ webhookId: 'w1', signingSecret: 's1', previousExpiresAt: null });
    expect(service.list).toHaveBeenCalledTimes(1);

    facade.openForm();
    expect(state().revealedSecret).toBeNull();
  });

  it('keeps the error of the form out of the list', () => {
    const { facade, service, state } = setup();

    service.create.mockReturnValue(failure(400, { message: 'URL is invalid' }));
    facade.create({} as never);

    expect(state()).toMatchObject({ saveError: 'URL is invalid', loadError: null, saving: false });
  });

  it('saves with the version that was loaded', () => {
    const { facade, service, notify, state } = setup();

    facade.update(webhook, { name: 'New' });

    expect(service.update).toHaveBeenCalledWith('w1', { name: 'New' }, 'v1');
    expect(state().savedCount).toBe(1);
    expect(notify.success).toHaveBeenCalledWith('Webhook saved.');
  });

  it('shows what somebody else has saved instead of an error', () => {
    const { facade, service, state } = setup();
    const current = createTestWebhook({ version: 'v2', name: 'Other' });

    service.update.mockReturnValue(failure(409, { code: 'ENTRY_CHANGED', message: 'Changed', current }));
    facade.update(webhook, { name: 'New' });
    expect(state()).toMatchObject({ conflict: current, saveError: null, savedCount: 0 });

    facade.dismissConflict();
    expect(state().conflict).toBeNull();
  });

  it('deletes and says so, or why not', () => {
    const { facade, service, notify, state } = setup();

    facade.remove('w1');
    expect(notify.success).toHaveBeenCalledWith('Webhook deleted.');

    service.delete.mockReturnValue(failure(403, { message: 'Not allowed' }));
    facade.remove('w1');
    expect(notify.error).toHaveBeenCalledWith('Not allowed');
    expect(state()).toMatchObject({ loadError: null, saving: false });
  });

  it('announces the result of a test', () => {
    const { facade, service, notify } = setup();

    facade.test('w1');
    expect(notify.notify).toHaveBeenLastCalledWith({
      severity: 'success',
      title: 'Test delivery succeeded.',
      message: 'Order placed, HTTP 200',
    });

    service.test.mockReturnValue(of(createTestDelivery({ success: false, httpStatus: null, errorMessage: 'timeout' })));
    facade.test('w1');
    expect(notify.notify).toHaveBeenLastCalledWith({
      severity: 'danger',
      title: 'Test delivery failed.',
      message: 'Order placed, HTTP -. timeout',
    });
  });

  it('runs a bulk action for each and keeps the failed ones selected', async () => {
    const { facade, service, notify, state } = setup();

    service.delete.mockReturnValueOnce(of(undefined)).mockReturnValueOnce(failure(403, { message: 'Not allowed' }));
    facade.runBulk('delete', [webhook, createTestWebhook({ id: 'w2', name: 'Two' })]);
    expect(state().bulkBusy).toBe(true);
    await new Promise((resolve) => setTimeout(resolve));

    expect(service.delete.mock.calls).toEqual([['w1'], ['w2']]);
    expect(notify.result).toHaveBeenCalledTimes(1);
    expect(state()).toMatchObject({ bulkBusy: false, selectedIds: ['w2'] });
  });

  it('does nothing without a webhook', () => {
    const { facade, state } = setup();

    facade.runBulk('test', []);

    expect(state().bulkBusy).toBe(false);
  });

  it('replaces the secret, shows it once and forgets it', () => {
    const { facade, service, state } = setup();

    facade.rotateSecret('w1', 24);
    expect(service.rotateSecret).toHaveBeenCalledWith('w1', 24);
    expect(state().revealedSecret?.signingSecret).toBe('s2');

    facade.forgetSecret();
    expect(state().revealedSecret).toBeNull();

    service.rotateSecret.mockReturnValue(failure(500, { message: 'No' }));
    facade.rotateSecret('w1', 0);
    expect(state()).toMatchObject({ rotateError: 'No', rotating: false });
  });

  it('loads deliveries page by page', () => {
    const { facade, service, state } = setup();

    facade.loadDeliveries('w1', 3, 25);
    expect(service.listDeliveries).toHaveBeenCalledWith('w1', 25, 50);
    expect(state()).toMatchObject({ deliveriesTotal: 7, deliveriesLoading: false });

    service.listDeliveries.mockReturnValue(failure(500, { message: 'No' }));
    facade.loadDeliveries('w1', 1, 25);
    expect(state().deliveriesError).toBe('No');
  });

  it('forgets deliveries that arrive after closing', () => {
    const { facade, service, state } = setup();
    const answer = new Subject();

    service.listDeliveries.mockReturnValue(answer);
    facade.loadDeliveries('w1', 1, 25);
    facade.closeDeliveries();
    answer.next({ items: [createTestDelivery()], total: 1 });

    expect(state()).toMatchObject({ deliveries: [], deliveriesTotal: 0, deliveriesLoading: false });
  });
});
