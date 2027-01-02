import { AccountNumbersService } from './account-numbers.service';
import { inTenant } from './testing/records.testing';

describe('AccountNumbersService', () => {
  it('reads the numbers of the own tenant', async () => {
    const debtors = { findByTenantAndUserId: jest.fn().mockResolvedValue({ debtorNumber: 10001 }) };
    const creditors = { findByTenantAndSupplierId: jest.fn().mockResolvedValue(null) };
    const service = new AccountNumbersService(debtors as never, creditors as never);

    await expect(inTenant(() => service.findDebtorNumber('u1'))).resolves.toBe(10001);
    await expect(inTenant(() => service.findCreditorNumber('s1'))).resolves.toBeNull();
    expect(debtors.findByTenantAndUserId).toHaveBeenCalledWith('acme', 'u1');
    expect(creditors.findByTenantAndSupplierId).toHaveBeenCalledWith('acme', 's1');
  });
});
