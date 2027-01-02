import { NotFoundException } from '@nestjs/common';
import { In } from 'typeorm';

import { PlansOfDnsService } from './plans-of-dns.service';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 'default' }));

describe('PlansOfDnsService', () => {
  const find = jest.fn();
  const findByIdOrThrow = jest.fn();
  const service = new PlansOfDnsService({ findByIdOrThrow } as never, { find } as never);

  beforeEach(() => jest.clearAllMocks());

  it('answers 404 for a plan of another tenant', async () => {
    findByIdOrThrow.mockRejectedValue(new NotFoundException());

    await expect(service.assertExists('p-9')).rejects.toThrow(NotFoundException);
  });

  it('gives names and modes of the plans of the tenant', async () => {
    find.mockResolvedValue([
      { id: 'p-1', name: 'Small', customerDnsAccountMode: 'optional' },
      { id: 'p-2', name: 'Large', customerDnsAccountMode: null },
    ]);

    await expect(service.listNames(['p-1', 'p-2', 'p-1'])).resolves.toEqual(
      new Map([
        ['p-1', 'Small'],
        ['p-2', 'Large'],
      ]),
    );
    await expect(service.listAccountModes(['p-1', 'p-2'])).resolves.toEqual(
      new Map([
        ['p-1', 'optional'],
        ['p-2', 'prohibited'],
      ]),
    );
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: In(['p-1', 'p-2']), tenantId: 'default' } }),
    );
  });

  it('asks nothing without plans', async () => {
    await expect(service.listNames([])).resolves.toEqual(new Map());
    expect(find).not.toHaveBeenCalled();
  });
});
