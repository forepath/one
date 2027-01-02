import type { DomainEntity } from '../entities/domain.entity';

import { DomainRegistrarsService } from './domain-registrars.service';

describe('DomainRegistrarsService', () => {
  const api = {};
  const registrars = {
    find: (id: string) => (id === 'opensrs' ? api : null),
    listIds: () => ['opensrs'],
    getDisplayName: () => 'OpenSRS',
  };
  const credentials = { credentialsFor: jest.fn().mockResolvedValue({ token: 'x' }) };
  const items = { findByIdWithRelations: jest.fn().mockResolvedValue({ serviceType: { provider: 'opensrs' } }) };
  const rates = { findRatePerEuro: jest.fn().mockResolvedValue(1.1) };
  const service = new DomainRegistrarsService(
    registrars as never,
    credentials as never,
    items as never,
    rates as never,
  );

  it('opens the account that the domain is in', async () => {
    const domain = { providerId: 'opensrs', subscriptionItemId: 'i1', customerCloudAccountId: 'a1' } as DomainEntity;
    const access = await service.access(domain);

    expect(access.api).toBe(api);
    expect(access.credentials).toEqual({ token: 'x' });
    expect(credentials.credentialsFor).toHaveBeenCalledWith(
      { customerCloudAccountId: 'a1', serviceType: { provider: 'opensrs' } },
      'opensrs',
    );
  });

  it('refuses a registrar that is not installed', () => {
    expect(service.ids()).toEqual(['opensrs']);
    expect(service.displayName('opensrs')).toBe('OpenSRS');
    expect(() => service.api('gone')).toThrow('The registrar gone is not available');
  });

  it('asks for a rate only when the prices are not in EUR', async () => {
    await expect(service.ratePerEur('EUR')).resolves.toBe(1);
    expect(rates.findRatePerEuro).not.toHaveBeenCalled();
    await expect(service.ratePerEur('USD')).resolves.toBe(1.1);
  });
});
