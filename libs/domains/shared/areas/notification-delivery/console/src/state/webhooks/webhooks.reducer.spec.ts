import { createTestDelivery, createTestWebhook } from '../../testing/webhooks.testing';

import { WebhooksActions } from './webhooks.actions';
import { initialWebhooksState, webhooksReducer } from './webhooks.reducer';

describe('webhooksReducer', () => {
  const reduce = (...actions: Parameters<typeof webhooksReducer>[1][]) =>
    actions.reduce(webhooksReducer, initialWebhooksState);

  it('shows that the page is loading and then the page', () => {
    const query = { search: 'shop', page: 2, pageSize: 25 };
    const webhooks = [createTestWebhook()];

    expect(reduce(WebhooksActions.load({ query }))).toMatchObject({ query, loading: true });
    expect(
      reduce(WebhooksActions.load({ query }), WebhooksActions.loadSuccess({ webhooks, hasNext: true })),
    ).toMatchObject({ webhooks, hasNext: true, loading: false });
  });

  it('shows no error next to the differences', () => {
    const conflict = createTestWebhook({ version: 'v2' });

    expect(reduce(WebhooksActions.saveFailure({ error: 'Changed', conflict }))).toMatchObject({
      saveError: null,
      conflict,
    });
  });

  it('forgets the deliveries when they are closed', () => {
    const deliveries = { items: [createTestDelivery()], total: 1 };

    expect(reduce(WebhooksActions.loadDeliveriesSuccess({ deliveries }), WebhooksActions.closeDeliveries())).toEqual(
      initialWebhooksState,
    );
  });
});
