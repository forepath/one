import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import {
  CUSTOMER,
  createDnsTestServices,
  type DnsTestServices,
  grant,
  mockOf,
  platformZone,
} from '../testing/dns-manager-services.testing';

describe('DnsSubdomainsService', () => {
  let provider: DnsTestServices['provider'];
  let grants: DnsTestServices['grants'];
  let planZones: DnsTestServices['planZones'];
  let reserved: DnsTestServices['reserved'];
  let holds: DnsTestServices['holds'];
  let subdomains: DnsTestServices['subdomains'];

  beforeEach(() => {
    ({ provider, grants, planZones, reserved, holds, subdomains } = createDnsTestServices());
  });

  describe('subdomains', () => {
    beforeEach(() => {
      mockOf(planZones, 'findByPlanAndZone').mockResolvedValue({
        zoneId: 'zone-1',
        zone: platformZone(),
        labelMode: 'custom_or_generated',
      });
    });

    it('claims a custom label of an offered zone', async () => {
      const view = await subdomains.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'Shop' }, CUSTOMER);

      expect(view.root).toBe('shop.spirde.com');
      expect(grants['create']).toHaveBeenCalledWith(
        expect.objectContaining({ label: 'shop', origin: 'custom', access: 'write' }),
      );
    });

    it('refuses zones the plan does not offer', async () => {
      mockOf(planZones, 'findByPlanAndZone').mockResolvedValue(null);

      await expect(
        subdomains.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-2', label: 'shop' }, CUSTOMER),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('respects the label mode', async () => {
      mockOf(planZones, 'findByPlanAndZone').mockResolvedValue({
        zoneId: 'zone-1',
        zone: platformZone(),
        labelMode: 'generated',
      });
      await expect(
        subdomains.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'shop' }, CUSTOMER),
      ).rejects.toBeInstanceOf(BadRequestException);

      mockOf(planZones, 'findByPlanAndZone').mockResolvedValue({
        zoneId: 'zone-1',
        zone: platformZone(),
        labelMode: 'custom',
      });
      await expect(
        subdomains.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', generate: true }, CUSTOMER),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuses taken labels, also generated service host names', async () => {
      mockOf(reserved, 'existsByHostname').mockResolvedValue(true);

      await expect(
        subdomains.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'shop' }, CUSTOMER),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('generates a held label without creating anything', async () => {
      const suggestion = await subdomains.suggestSubdomain('sub-1', 'item-1', { zoneId: 'zone-1' }, CUSTOMER);

      expect(suggestion.name).toBe(`${suggestion.label}.spirde.com`);
      expect(holds['replace']).toHaveBeenCalledWith(
        expect.objectContaining({ zoneId: 'zone-1', label: suggestion.label, subscriptionId: 'sub-1' }),
      );
      expect(grants['create']).not.toHaveBeenCalled();
      expect(provider['createRecord']).not.toHaveBeenCalled();
    });

    it('refuses to generate in custom-only zones', async () => {
      mockOf(planZones, 'findByPlanAndZone').mockResolvedValue({
        zoneId: 'zone-1',
        zone: platformZone(),
        labelMode: 'custom',
      });

      await expect(
        subdomains.suggestSubdomain('sub-1', 'item-1', { zoneId: 'zone-1' }, CUSTOMER),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('claims an own held label as generated, also in generated-only zones, and releases the hold', async () => {
      mockOf(planZones, 'findByPlanAndZone').mockResolvedValue({
        zoneId: 'zone-1',
        zone: platformZone(),
        labelMode: 'generated',
      });
      mockOf(holds, 'findActive').mockResolvedValue({ subscriptionId: 'sub-1' });

      await subdomains.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'brave-otter-ab12c' }, CUSTOMER);

      expect(grants['create']).toHaveBeenCalledWith(
        expect.objectContaining({ label: 'brave-otter-ab12c', origin: 'generated' }),
      );
      expect(holds['release']).toHaveBeenCalledWith('zone-1', 'brave-otter-ab12c', 'sub-1');
    });

    it('treats labels held by another service as taken', async () => {
      mockOf(holds, 'findActive').mockResolvedValue({ subscriptionId: 'sub-other' });

      await expect(
        subdomains.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'brave-otter-ab12c' }, CUSTOMER),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(grants['create']).not.toHaveBeenCalled();
    });

    it('refuses reserved labels', async () => {
      await expect(
        subdomains.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'www' }, CUSTOMER),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('enforces the subdomain limit for customers', async () => {
      mockOf(grants, 'countBySubscriptionAndScope').mockResolvedValue(3);

      await expect(
        subdomains.claimSubdomain('sub-1', 'item-1', { zoneId: 'zone-1', label: 'shop' }, CUSTOMER),
      ).rejects.toThrow('subdomain limit');
    });

    it('creates generated subdomains on add-on activation (idempotent)', async () => {
      mockOf(planZones, 'findByPlanId').mockResolvedValue([
        { zoneId: 'zone-1', zone: platformZone(), labelMode: 'generated' },
      ]);
      mockOf(grants, 'findBySubscriptionId').mockResolvedValue([]);

      await subdomains.provisionForSubscription('sub-1');
      expect(grants['create']).toHaveBeenCalledWith(
        expect.objectContaining({ origin: 'generated', scope: 'subdomain' }),
      );

      mockOf(grants, 'create').mockClear();
      mockOf(grants, 'findBySubscriptionId').mockResolvedValue([grant({ origin: 'generated' })]);
      await subdomains.provisionForSubscription('sub-1');
      expect(grants['create']).not.toHaveBeenCalled();
    });
  });
});
