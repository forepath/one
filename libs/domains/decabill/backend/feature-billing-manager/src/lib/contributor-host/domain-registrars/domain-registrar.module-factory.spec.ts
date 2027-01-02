import {
  CustomerCloudVerificationError,
  type DomainRegistrarApi,
  RegistrarError,
} from '@forepath/decabill/backend/util-contributor-host';

import { createDomainRegistrarModule } from './domain-registrar.module-factory';

describe('createDomainRegistrarModule', () => {
  const listDomains = jest.fn();
  const module = createDomainRegistrarModule({
    providerId: 'acme',
    catalogCurrency: 'EUR',
    api: { listDomains } as unknown as DomainRegistrarApi,
  });

  it('accepts credentials that can read the domains', async () => {
    const credentials = { values: { ACME_KEY: 'k' } };

    listDomains.mockResolvedValueOnce([]);

    await expect(module.verifyCredentials?.(credentials)).resolves.toEqual({ valid: true });
    expect(listDomains).toHaveBeenCalledWith(credentials);
  });

  it.each([
    [new RegistrarError('x', 'refused', 'credentials_rejected'), CustomerCloudVerificationError.REJECTED],
    [new RegistrarError('x', 'refused', 'ip_not_allowed'), CustomerCloudVerificationError.IP_NOT_ALLOWED],
    [new Error('offline'), CustomerCloudVerificationError.UNREACHABLE],
  ])('says why credentials do not work: %s', async (failure, error) => {
    listDomains.mockRejectedValueOnce(failure);

    await expect(module.verifyCredentials?.({})).resolves.toEqual({ valid: false, error });
  });

  it('has no usage to bill', async () => {
    await expect(module.collectMeters?.({} as never)).resolves.toEqual([]);
  });
});
