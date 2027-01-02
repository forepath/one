import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';

import { WebhooksActions } from './webhooks.actions';
import { webhooksEffects } from './webhooks.effects';

/** What belongs together with the store is tested in `webhooks.facade.spec.ts`. */
describe('webhooksEffects', () => {
  it('names the event types', async () => {
    const service = { listEventTypes: () => of([{ type: 'order.placed' }]) };
    const actions = of(WebhooksActions.enter());

    await expect(firstValueFrom(webhooksEffects.loadEventTypes(actions as never, service as never))).resolves.toEqual(
      WebhooksActions.loadEventTypesSuccess({ eventTypes: ['order.placed'] }),
    );
  });

  it('turns an error into an action', async () => {
    const service = { delete: () => throwError(() => new Error('No')) };
    const notify = { success: jest.fn() };
    const actions = of(WebhooksActions.remove({ id: 'w1' }));

    await TestBed.runInInjectionContext(async () => {
      await expect(
        firstValueFrom(webhooksEffects.remove(actions as never, service as never, notify as never)),
      ).resolves.toEqual(WebhooksActions.actionFailure({ error: 'No' }));
    });
    expect(notify.success).not.toHaveBeenCalled();
  });
});
