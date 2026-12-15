import { BadRequestException } from '@nestjs/common';

import { AdminDnsZonesController } from './admin-dns-zones.controller';

describe('AdminDnsZonesController', () => {
  const zonesService = { list: jest.fn() };
  const controller = new AdminDnsZonesController(zonesService as never);

  beforeEach(() => {
    jest.clearAllMocks();
    zonesService.list.mockResolvedValue([]);
  });

  describe('listZones', () => {
    it('rejects a search that is an array (repeated query parameter)', async () => {
      await expect(controller.listZones(undefined, ['a', 'b'] as never)).rejects.toThrow(BadRequestException);
      expect(zonesService.list).not.toHaveBeenCalled();
    });

    it('passes a known kind and a search capped at 200 characters', async () => {
      await controller.listZones('platform', 'x'.repeat(250));

      expect(zonesService.list).toHaveBeenCalledWith({ kind: 'platform', search: 'x'.repeat(200) });
    });

    it('drops an unknown or repeated kind and a missing search', async () => {
      await controller.listZones('unknown');
      await controller.listZones(['platform'] as never);

      expect(zonesService.list).toHaveBeenNthCalledWith(1, { kind: undefined, search: undefined });
      expect(zonesService.list).toHaveBeenNthCalledWith(2, { kind: undefined, search: undefined });
    });
  });
});
