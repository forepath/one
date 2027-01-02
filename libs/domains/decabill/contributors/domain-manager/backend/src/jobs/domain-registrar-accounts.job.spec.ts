import { DomainRegistrarAccountsJob } from './domain-registrar-accounts.job';

describe('DomainRegistrarAccountsJob', () => {
  it('runs for the current tenant', async () => {
    const checkAccounts = jest.fn().mockResolvedValue(undefined);

    await new DomainRegistrarAccountsJob({ checkAccounts } as never).run();

    expect(checkAccounts).toHaveBeenCalledWith();
  });
});
