import { createTestDelivery, createTestWebhook } from '../testing/webhooks.testing';

import { deliveryStateLabel, webhookStateLabel } from './webhook-list.labels';

describe('states', () => {
  it.each([
    [{}, 'Enabled', 'success'],
    [{ consecutiveFailures: 3 }, 'Failing (3 failures)', 'warning'],
    [{ enabled: false }, 'Disabled', 'neutral'],
    [{ enabled: false, disabledReason: 'too many errors' }, 'Disabled: too many errors', 'neutral'],
  ])('of a webhook: %j', (change, label, tone) => {
    expect(webhookStateLabel(createTestWebhook(change))).toMatchObject({ label, tone });
  });

  it.each([
    [{}, 'Success (HTTP 200)', 'success'],
    [{ success: false, httpStatus: null }, 'Failed', 'danger'],
  ])('of a delivery: %j', (change, label, tone) => {
    expect(deliveryStateLabel(createTestDelivery(change))).toMatchObject({ label, tone });
  });
});
