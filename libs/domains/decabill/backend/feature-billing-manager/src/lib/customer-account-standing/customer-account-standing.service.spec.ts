import { CustomerAccountStandingController } from './customer-account-standing.controller';
import { CustomerAccountStandingService } from './customer-account-standing.service';

describe('CustomerAccountStandingService', () => {
  const profiles = { findByUserId: jest.fn(), isProfileComplete: jest.fn() };
  const addresses = { isComplete: jest.fn() };
  const accounts = { findByUserId: jest.fn(), countUnusedBackupCodes: jest.fn() };
  const invoices = { findOpenOverdueByUserId: jest.fn() };
  const processors = { getProcessor: jest.fn() };
  const service = new CustomerAccountStandingService(
    profiles as never,
    addresses as never,
    accounts as never,
    invoices as never,
    processors as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    profiles.findByUserId.mockResolvedValue({ autoBillingEnabled: false, trustScore: 40, trustLevel: 'red' });
    profiles.isProfileComplete.mockReturnValue(true);
    addresses.isComplete.mockResolvedValue(true);
    accounts.findByUserId.mockResolvedValue(null);
    accounts.countUnusedBackupCodes.mockResolvedValue(0);
    invoices.findOpenOverdueByUserId.mockResolvedValue([]);
    processors.getProcessor.mockReturnValue({ supportsAutoPayment: () => true });
  });

  it('reads the records of the caller only, whatever the role, and returns nothing of the trust score', async () => {
    const req = { user: { id: 'user-1', roles: ['admin'] } };
    const result = await new CustomerAccountStandingController(service).get(req as never);

    expect(result).toEqual({
      step: 'good',
      checks: [
        { id: 'auto_payment', state: 'recommended', reason: 'off' },
        { id: 'invoices', state: 'ok' },
        { id: 'billing_profile', state: 'ok' },
        { id: 'delivery_address', state: 'ok' },
      ],
    });

    for (const read of [
      profiles.findByUserId,
      addresses.isComplete,
      accounts.findByUserId,
      accounts.countUnusedBackupCodes,
      invoices.findOpenOverdueByUserId,
    ]) {
      expect(read).toHaveBeenCalledWith('user-1');
    }
  });

  it('leaves automatic payment out without a payment provider', async () => {
    processors.getProcessor.mockImplementation(() => {
      throw new Error('unknown');
    });

    expect((await service.get('user-1')).step).toBe('very_good');
  });

  it('refuses the static API key, which has no account', async () => {
    await expect(new CustomerAccountStandingController(service).get({} as never)).rejects.toThrow('not authenticated');
  });

  it('needs both read scopes', () => {
    const scopes = Reflect.getMetadataKeys(CustomerAccountStandingController.prototype.get).map((key) =>
      Reflect.getMetadata(key, CustomerAccountStandingController.prototype.get),
    );

    expect(scopes).toContainEqual(['customer_profile:read', 'invoices:read']);
  });
});
