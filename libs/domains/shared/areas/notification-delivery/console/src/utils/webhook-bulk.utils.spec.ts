import { of } from 'rxjs';

import { createTestDelivery, createTestWebhook } from '../testing/webhooks.testing';

import { createBulkRun } from './webhook-bulk.utils';

describe('createBulkRun', () => {
  const webhooks = { delete: jest.fn(() => of(undefined)), test: jest.fn(), update: jest.fn(() => of(undefined)) };
  const webhook = createTestWebhook();

  it('switches with the version of the list and deletes', async () => {
    await createBulkRun(webhooks as never, 'disable')(webhook);
    await createBulkRun(webhooks as never, 'delete')(webhook);

    expect(webhooks.update).toHaveBeenCalledWith('w1', { enabled: false }, 'v1');
    expect(webhooks.delete).toHaveBeenCalledWith('w1');
  });

  it.each([
    [{ success: false, errorMessage: 'refused' }, 'refused'],
    [{ success: false, httpStatus: 500 }, 'HTTP 500'],
    [{ success: false, httpStatus: null }, 'Test delivery failed.'],
  ])('says why a test has failed: %j', async (change, message) => {
    webhooks.test.mockReturnValue(of(createTestDelivery(change)));

    await expect(createBulkRun(webhooks as never, 'test')(webhook)).rejects.toThrow(message);
  });

  it('accepts a good test', async () => {
    webhooks.test.mockReturnValue(of(createTestDelivery()));

    await expect(createBulkRun(webhooks as never, 'test')(webhook)).resolves.toBeUndefined();
  });
});
