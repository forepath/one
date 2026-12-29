import { BadRequestException } from '@nestjs/common';

import { AdminDnsZonesController } from './admin-dns-zones.controller';

describe('AdminDnsZonesController', () => {
  const zonesService = { listWithUsage: jest.fn() };
  const controller = new AdminDnsZonesController(zonesService as never);

  beforeEach(() => {
    jest.clearAllMocks();
    zonesService.listWithUsage.mockResolvedValue([]);
  });

  describe('listZones', () => {
    it('rejects a search that is an array (repeated query parameter)', async () => {
      await expect(controller.listZones(undefined, ['a', 'b'] as never)).rejects.toThrow(BadRequestException);
      expect(zonesService.listWithUsage).not.toHaveBeenCalled();
    });

    it('passes a known kind and a search capped at 200 characters', async () => {
      await controller.listZones('platform', 'x'.repeat(250));

      expect(zonesService.listWithUsage).toHaveBeenCalledWith({ kind: 'platform', search: 'x'.repeat(200) });
    });

    it('drops an unknown or repeated kind and a missing search', async () => {
      await controller.listZones('unknown');
      await controller.listZones(['platform'] as never);

      expect(zonesService.listWithUsage).toHaveBeenNthCalledWith(1, { kind: undefined, search: undefined });
      expect(zonesService.listWithUsage).toHaveBeenNthCalledWith(2, { kind: undefined, search: undefined });
    });

    it('returns the usage of each zone and filters by customer', async () => {
      const zone = {
        id: 'z1',
        name: 'example.org',
        kind: 'customer',
        nameservers: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      zonesService.listWithUsage.mockResolvedValue([
        { zone, serviceCount: 2, subdomainCount: 0, ownerEmail: 'a@example.org' },
      ]);

      const [row] = await controller.listZones(undefined, undefined, 'user-1');

      expect(zonesService.listWithUsage).toHaveBeenCalledWith(expect.objectContaining({ ownerUserId: 'user-1' }));
      expect(row).toMatchObject({ id: 'z1', serviceCount: 2, subdomainCount: 0, ownerEmail: 'a@example.org' });
    });
  });
});
