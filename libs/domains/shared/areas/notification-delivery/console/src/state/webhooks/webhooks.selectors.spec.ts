import { initialWebhooksState, WEBHOOKS_STATE } from './webhooks.reducer';
import { selectWebhookQuery, selectWebhooksState } from './webhooks.selectors';

describe('webhooks selectors', () => {
  const root = { [WEBHOOKS_STATE]: initialWebhooksState };

  it('read the state and its query', () => {
    expect(selectWebhooksState(root)).toBe(initialWebhooksState);
    expect(selectWebhookQuery(root)).toBe(initialWebhooksState.query);
  });
});
