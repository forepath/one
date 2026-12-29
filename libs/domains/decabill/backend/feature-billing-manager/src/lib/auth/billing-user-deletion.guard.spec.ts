import { ConflictException } from '@nestjs/common';

import { BillingUserDeletionGuard } from './billing-user-deletion.guard';

describe('BillingUserDeletionGuard', () => {
  const dataSource = { query: jest.fn() };
  const guard = new BillingUserDeletionGuard(dataSource as never);

  beforeEach(() => jest.resetAllMocks());

  it('allows deleting accounts without invoices or subscriptions', async () => {
    dataSource.query.mockResolvedValue([{ invoices: '0', subscriptions: '0' }]);

    await expect(guard.assertCanDeleteUser('u1')).resolves.toBeUndefined();
    expect(dataSource.query).toHaveBeenCalledWith(expect.stringContaining('billing_invoices'), ['u1']);
  });

  it('blocks accounts that still have a DNS domain', async () => {
    dataSource.query.mockResolvedValue([{ invoices: '0', subscriptions: '0', domains: '1' }]);

    await expect(guard.assertCanDeleteUser('u1')).rejects.toMatchObject({
      response: expect.objectContaining({ blockers: { invoices: 0, subscriptions: 0, domains: 1 } }),
    });
  });

  it('blocks accounts that billing records reference, with the blocker counts', async () => {
    dataSource.query.mockResolvedValue([{ invoices: '2', subscriptions: '1' }]);

    await expect(guard.assertCanDeleteUser('u1')).rejects.toThrow(ConflictException);
    await expect(guard.assertCanDeleteUser('u1')).rejects.toMatchObject({
      response: expect.objectContaining({ blockers: { invoices: 2, subscriptions: 1, domains: 0 } }),
    });
  });
});
