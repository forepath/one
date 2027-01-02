import { NotFoundException } from '@nestjs/common';

import { ServiceTypesOfServersService } from './service-types-of-servers.service';

describe('ServiceTypesOfServersService', () => {
  const serviceTypes = { findByIdOrThrow: jest.fn() };
  const service = new ServiceTypesOfServersService(serviceTypes as never);

  it('gives the providers of the service type and nothing else', async () => {
    const providers = { provider: 'acme', allowedProviders: ['acme'], providerDefaults: { TOKEN: 'x' } };

    serviceTypes.findByIdOrThrow.mockResolvedValue({ id: 't-1', name: 'Server', ...providers });

    await expect(service.get('t-1')).resolves.toEqual(providers);
  });

  it('passes on that there is none', async () => {
    serviceTypes.findByIdOrThrow.mockRejectedValue(new NotFoundException());

    await expect(service.get('t-9')).rejects.toThrow(NotFoundException);
  });
});
