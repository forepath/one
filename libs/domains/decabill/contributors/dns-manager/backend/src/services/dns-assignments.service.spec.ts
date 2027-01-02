import type { DnsZoneGrantRecord } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';

import {
  CUSTOMER,
  createDnsTestServices,
  type DnsTestServices,
  grant,
  mockOf,
  platformZone,
  ZONE_REF,
} from '../testing/dns-manager-services.testing';

describe('DnsAssignmentsService', () => {
  let moduleRow: DnsTestServices['moduleRow'];
  let provider: DnsTestServices['provider'];
  let grants: DnsTestServices['grants'];
  let zones: DnsTestServices['zones'];
  let zonesService: DnsTestServices['zonesService'];
  let items: DnsTestServices['items'];
  let owned: DnsTestServices['owned'];
  let accounts: DnsTestServices['accounts'];
  let access: DnsTestServices['access'];
  let assignments: DnsTestServices['assignments'];
  let service: DnsTestServices['service'];

  beforeEach(() => {
    ({ moduleRow, provider, grants, zones, zonesService, items, owned, accounts, access, assignments, service } =
      createDnsTestServices());
  });

  describe('customer zones', () => {
    it('is disabled unless the add-on allows it', async () => {
      await expect(
        assignments.addCustomerZone('sub-1', 'item-1', { name: 'example.org' }, CUSTOMER),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    describe('when allowed', () => {
      beforeEach(() => {
        (moduleRow['addon'] as Record<string, unknown>)['configDefaultValues'] = { DNS_ALLOW_CUSTOMER_ZONES: 'true' };
      });

      it('creates the zone at the provider and grants it', async () => {
        const view = await assignments.addCustomerZone('sub-1', 'item-1', { name: 'Example.org' }, CUSTOMER);

        expect(zonesService['create']).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'example.org',
            kind: 'customer',
            createAtProvider: true,
            ownerUserId: 'user-1',
          }),
        );
        expect(view.scope).toBe('zone');
      });

      it('never overlaps managed zones', async () => {
        await expect(
          assignments.addCustomerZone('sub-1', 'item-1', { name: 'x.spirde.com' }, CUSTOMER),
        ).rejects.toBeInstanceOf(ConflictException);
        await expect(assignments.addCustomerZone('sub-1', 'item-1', { name: 'com.' }, CUSTOMER)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      });

      it('never adopts a zone that already exists at the provider', async () => {
        mockOf(provider, 'findZoneByName').mockResolvedValue({
          ref: ZONE_REF,
          name: 'example.org',
          status: 'active',
          nameservers: [],
        });

        await expect(
          assignments.addCustomerZone('sub-1', 'item-1', { name: 'example.org' }, CUSTOMER),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(zonesService['create']).not.toHaveBeenCalled();
      });
    });
  });

  describe('whole domains', () => {
    const domain = () => platformZone({ id: 'zone-c', name: 'example.org', kind: 'customer', ownerUserId: 'user-1' });
    const domainGrant = (overrides: Partial<DnsZoneGrantRecord> = {}) =>
      grant({ zoneId: 'zone-c', zone: domain(), scope: 'zone', label: '@', origin: 'customer', ...overrides });

    it('keeps the assignment while an app has records in the domain, for customers and admins', async () => {
      mockOf(owned, 'listByGrant').mockResolvedValue([{ ownerModule: 'application-store', name: 'shop.example.org' }]);

      for (const actor of [CUSTOMER, { asAdmin: true }]) {
        await expect(assignments.unassignDomain(domainGrant(), actor)).rejects.toMatchObject({
          response: expect.objectContaining({ code: 'DNS_DOMAIN_USED_BY_ADDON', name: 'shop.example.org' }),
        });
      }

      expect(grants['delete']).not.toHaveBeenCalled();
    });

    it('refuses customers while suspended, for admin assignments and for domains set to read-only', async () => {
      await expect(assignments.unassignDomain(domainGrant({ origin: 'admin' }), CUSTOMER)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(assignments.unassignDomain(domainGrant({ access: 'read' }), CUSTOMER)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'DNS_DOMAIN_READ_ONLY' }),
      });
      mockOf(items, 'hasSuspendedItem').mockResolvedValue(true);
      await expect(assignments.unassignDomain(domainGrant(), CUSTOMER)).rejects.toBeInstanceOf(ForbiddenException);
      expect(grants['delete']).not.toHaveBeenCalled();
    });

    it('never assigns a domain of another customer', async () => {
      const ctx = await access.assertAccess('sub-1', 'item-1', { asAdmin: true });

      await expect(
        assignments.assignDomain(ctx, { ...domain(), ownerUserId: 'user-2' }, { access: 'write', origin: 'admin' }),
      ).rejects.toBeInstanceOf(ConflictException);
      mockOf(grants, 'findByZoneIdWithSubscription').mockResolvedValue([
        domainGrant({ subscriptionId: 'sub-9', subscription: { userId: 'user-2' } as never }),
      ]);
      await expect(
        assignments.assignDomain(ctx, { ...domain(), ownerUserId: null }, { access: 'write', origin: 'admin' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(grants['create']).not.toHaveBeenCalled();
    });

    it('assigns a domain to a second service of the same CUSTOMER, once per service', async () => {
      const ctx = await access.assertAccess('sub-1', 'item-1', CUSTOMER);

      mockOf(grants, 'findByZoneIdWithSubscription').mockResolvedValue([
        domainGrant({ subscriptionId: 'sub-2', subscription: { userId: 'user-1' } as never }),
      ]);
      await expect(
        assignments.assignDomain(ctx, domain(), { access: 'write', origin: 'customer' }),
      ).resolves.toMatchObject({ scope: 'zone', zoneId: 'zone-c' });

      mockOf(grants, 'existsByZoneAndSubscription').mockResolvedValue(true);
      await expect(
        assignments.assignDomain(ctx, domain(), { access: 'write', origin: 'customer' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    describe('hosting allowed by the plan', () => {
      const inAccount = () => ({ ...domain(), customerDnsAccountId: 'acc-1' });

      it.each([
        ['prohibited', 'account', 'DNS_ACCOUNT_PROHIBITED'],
        ['required', 'operator', 'DNS_ACCOUNT_REQUIRED'],
        ['optional', 'account', null],
        ['optional', 'operator', null],
        ['required', 'account', null],
        ['prohibited', 'operator', null],
      ])('%s: domain at the %s', async (mode, hosting, errorCode) => {
        mockOf(accounts, 'modeOfPlan').mockResolvedValue(mode);
        const zone = hosting === 'account' ? inAccount() : domain();

        for (const actor of [CUSTOMER, { asAdmin: true }]) {
          const ctx = await access.assertAccess('sub-1', 'item-1', actor);
          const result = assignments.assignDomain(ctx, zone, { access: 'write', origin: 'customer' });

          if (errorCode) {
            await expect(result).rejects.toMatchObject({ response: expect.objectContaining({ code: errorCode }) });
          } else {
            await expect(result).resolves.toBeDefined();
          }
        }
      });

      it('only offers matching domains and adds new ones with an account of the same customer', async () => {
        mockOf(accounts, 'modeOfPlan').mockResolvedValue('required');
        mockOf(zones, 'findByOwner').mockResolvedValue([domain(), { ...inAccount(), id: 'zone-a', name: 'a.net' }]);
        mockOf(grants, 'findBySubscriptionId').mockResolvedValue([]);
        const overview = await service.getOverview('sub-1', 'item-1', CUSTOMER);

        expect(overview.dnsAccountMode).toBe('required');
        expect(overview.availableDomains).toEqual([{ id: 'zone-a', name: 'a.net' }]);

        // Not allowed at the operator (setting off), but in the own account.
        await expect(assignments.addCustomerZone('sub-1', 'item-1', { name: 'n.org' }, CUSTOMER)).rejects.toMatchObject(
          {
            response: expect.objectContaining({ code: 'DNS_ACCOUNT_REQUIRED' }),
          },
        );
        await assignments.addCustomerZone('sub-1', 'item-1', { name: 'n.org', dnsAccountId: 'acc-1' }, CUSTOMER);
        expect(accounts['requireUsable']).toHaveBeenCalledWith('user-1', 'acc-1');
      });
    });
  });
});
