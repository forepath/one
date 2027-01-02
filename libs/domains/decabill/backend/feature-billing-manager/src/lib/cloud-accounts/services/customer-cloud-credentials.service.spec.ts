import {
  CustomerCloudCredentialsMissingError,
  STRICT_PROVIDER_CREDENTIALS_KEY,
} from '@forepath/decabill/backend/util-contributor-host';

import { registerTestClouds } from '../../testing/clouds.testing';

import {
  CustomerCloudAccountUnavailableError,
  CustomerCloudCredentialsService,
  resolveItemCredentials,
  resolveItemProviderDefaults,
} from './customer-cloud-credentials.service';

describe('CustomerCloudCredentialsService', () => {
  beforeAll(() => registerTestClouds());

  const originalEnv = process.env;
  let findOne: jest.Mock;
  let service: CustomerCloudCredentialsService;

  beforeEach(() => {
    process.env = { ...originalEnv, HETZNER_API_TOKEN: 'platform-token' };
    findOne = jest.fn();
    service = new CustomerCloudCredentialsService({ getRepository: () => ({ findOne }) } as never);
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('keeps the service type defaults (then env) for platform items', async () => {
    await expect(service.credentialsFor({ serviceType: { providerDefaults: {} } }, 'hetzner')).resolves.toEqual({
      apiToken: 'platform-token',
      values: { HETZNER_API_TOKEN: 'platform-token' },
    });
    expect(findOne).not.toHaveBeenCalled();
  });

  it('uses the customer account strictly for customer cloud items', async () => {
    findOne.mockResolvedValue({ id: 'acc-1', providerId: 'hetzner', credentials: { HETZNER_API_TOKEN: 'customer' } });

    await expect(
      service.credentialsFor(
        { customerCloudAccountId: 'acc-1', serviceType: { providerDefaults: { HETZNER_API_TOKEN: 'type' } } },
        'hetzner',
      ),
    ).resolves.toEqual({ apiToken: 'customer', strict: true, values: { HETZNER_API_TOKEN: 'customer' } });
  });

  it('never falls back to the platform token when the account has none', async () => {
    findOne.mockResolvedValue({ id: 'acc-1', providerId: 'hetzner', credentials: {} });

    await expect(service.credentialsFor({ customerCloudAccountId: 'acc-1' }, 'hetzner')).rejects.toBeInstanceOf(
      CustomerCloudCredentialsMissingError,
    );
  });

  it("gives order forms only the caller's own account of the provider", async () => {
    const accountId = '11111111-1111-4111-8111-111111111111';
    const params = { userId: 'user-1', accountId, providerId: 'aws' };

    findOne.mockResolvedValue({ id: accountId, providerId: 'aws', credentials: { KEY: 'customer' } });
    await expect(service.providerDefaultsOfOwnAccount(params)).resolves.toEqual({
      KEY: 'customer',
      [STRICT_PROVIDER_CREDENTIALS_KEY]: 'true',
    });
    expect(findOne).toHaveBeenCalledWith({ where: { id: accountId, tenantId: 'default', userId: 'user-1' } });

    await expect(service.providerDefaultsOfOwnAccount({ ...params, providerId: 'azure' })).rejects.toThrow('not found');
    findOne.mockResolvedValue(null);
    await expect(service.providerDefaultsOfOwnAccount(params)).rejects.toThrow('not found');
    findOne.mockClear();
    await expect(service.providerDefaultsOfOwnAccount({ ...params, userId: undefined })).rejects.toThrow('not found');
    await expect(service.providerDefaultsOfOwnAccount({ ...params, accountId: 'x' })).rejects.toThrow('not found');
    expect(findOne).not.toHaveBeenCalled();
  });

  it('rejects accounts of another provider and deleted accounts', async () => {
    findOne.mockResolvedValueOnce({ id: 'acc-1', providerId: 'digital-ocean', credentials: { X: 'y' } });

    await expect(service.providerDefaultsFor({ customerCloudAccountId: 'acc-1' }, 'hetzner')).rejects.toBeInstanceOf(
      CustomerCloudAccountUnavailableError,
    );

    findOne.mockResolvedValueOnce(null);

    await expect(service.providerDefaultsFor({ customerCloudAccountId: 'acc-2' }, 'hetzner')).rejects.toBeInstanceOf(
      CustomerCloudAccountUnavailableError,
    );
  });

  it('marks account defaults as strict', async () => {
    findOne.mockResolvedValue({ id: 'acc-1', providerId: 'hetzner', credentials: { HETZNER_API_TOKEN: 'c' } });

    const defaults = await service.providerDefaultsFor({ customerCloudAccountId: 'acc-1' }, 'hetzner');

    expect(defaults[STRICT_PROVIDER_CREDENTIALS_KEY]).toBe('true');
  });

  it('fails closed without a resolver for customer cloud items', async () => {
    await expect(
      resolveItemCredentials(undefined, { customerCloudAccountId: 'acc-1' }, 'hetzner'),
    ).rejects.toBeInstanceOf(CustomerCloudCredentialsMissingError);
    await expect(
      resolveItemProviderDefaults(undefined, { customerCloudAccountId: 'acc-1' }, 'hetzner'),
    ).rejects.toBeInstanceOf(CustomerCloudCredentialsMissingError);
    await expect(resolveItemCredentials(undefined, { serviceType: {} }, 'hetzner')).resolves.toEqual({
      apiToken: 'platform-token',
      values: { HETZNER_API_TOKEN: 'platform-token' },
    });
  });
});
