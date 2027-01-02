import { TestBed } from '@angular/core/testing';

import { WebhookListComponent } from '../../components/webhook-list/webhook-list.component';
import {
  createFacadeDouble,
  createTestWebhook,
  provideFacadeDouble,
  provideMatchMedia,
  provideWebhookTokens,
} from '../../testing/webhooks.testing';

import { WebhooksPageComponent } from './webhooks-page.component';

describe('WebhooksPageComponent', () => {
  const shop = createTestWebhook();
  const off = createTestWebhook({ id: 'w2', name: 'Off', enabled: false });
  const create = () => {
    provideMatchMedia();
    const facade = createFacadeDouble({ webhooks: [shop, off], eventTypes: ['order.placed'] });

    TestBed.configureTestingModule({ providers: [provideWebhookTokens(), provideFacadeDouble(facade)] });
    const fixture = TestBed.createComponent(WebhooksPageComponent);

    fixture.detectChanges();
    const list = fixture.debugElement.query(
      ({ componentInstance }) => componentInstance instanceof WebhookListComponent,
    ).componentInstance as WebhookListComponent;

    return { fixture, facade, list, shows: (selector: string) => document.querySelector(selector) !== null };
  };

  it('starts anew', () => {
    expect(create().facade.enter).toHaveBeenCalledTimes(1);
  });

  it('searches after a pause, from the first page', async () => {
    jest.useFakeTimers();
    const { fixture, facade, list } = create();

    facade.load.mockClear();
    list.query.set(' sho ');
    fixture.detectChanges();
    expect(facade.load).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(300);
    jest.useRealTimers();

    expect(facade.load).toHaveBeenCalledWith({ search: 'sho', page: 1 });
  });

  it.each([
    ['edit', 'shared-webhook-edit-modal'],
    ['deliveries', 'shared-webhook-deliveries-modal'],
    ['rotate-secret', 'shared-webhook-rotate-secret-modal'],
  ] as const)('opens the dialog for %s', (action, selector) => {
    const { fixture, list, facade, shows } = create();

    list.actionChosen.emit({ webhook: shop, action });
    fixture.detectChanges();

    expect(shows(selector)).toBe(true);
    expect(facade.openForm).toHaveBeenCalled();
  });

  it('closes the form after saving', () => {
    const { fixture, list, facade, shows } = create();

    list.actionChosen.emit({ webhook: shop, action: 'edit' });
    fixture.detectChanges();
    facade.state.update((state) => ({ ...state, savedCount: 1 }));
    fixture.detectChanges();

    expect(shows('shared-webhook-edit-modal')).toBe(false);
  });

  it('tests and switches without a dialog', () => {
    const { list, facade } = create();

    list.actionChosen.emit({ webhook: shop, action: 'test' });
    list.actionChosen.emit({ webhook: shop, action: 'disable' });

    expect(facade.test).toHaveBeenCalledWith('w1');
    expect(facade.runBulk).toHaveBeenCalledWith('disable', [shop]);
  });

  it.each([
    ['test', [shop]],
    ['disable', [shop]],
    ['enable', [off]],
  ] as const)('runs %s only where it makes sense', (kind, expected) => {
    const { fixture, list, facade } = create();

    list.selected.set(['w1', 'w2']);
    fixture.detectChanges();
    list.bulkChosen.emit(kind);

    expect(facade.runBulk).toHaveBeenCalledWith(kind, expected);
  });

  it('asks before deleting', () => {
    const { fixture, list, facade } = create();
    const confirm = () => {
      fixture.detectChanges();
      fixture.debugElement
        .query(({ name }) => name === 'fpc-confirm-dialog')
        .triggerEventHandler('confirmed', undefined);
    };

    list.actionChosen.emit({ webhook: shop, action: 'delete' });
    expect(facade.remove).not.toHaveBeenCalled();
    confirm();
    expect(facade.remove).toHaveBeenCalledWith('w1');

    list.selected.set(['w1', 'w2']);
    fixture.detectChanges();
    list.bulkChosen.emit('delete');
    expect(facade.runBulk).not.toHaveBeenCalled();
    confirm();
    expect(facade.runBulk).toHaveBeenCalledWith('delete', [shop, off]);
  });
});
