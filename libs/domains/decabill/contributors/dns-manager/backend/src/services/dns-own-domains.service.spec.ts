import { ConflictException } from '@nestjs/common';

import { DNS_MANAGER_SETTINGS } from '../constants/dns-manager.settings';

import { DnsEventsService } from './dns-events.service';
import { DnsOwnDomainsService } from './dns-own-domains.service';

const REF = '0123456789abcdef0123456789abcdef';
const PLATFORM = {
  id: 'zone-p',
  name: 'spirde.com',
  kind: 'platform',
  allowCustomerSubdomains: true,
  ownerUserId: null,
};
const OWN = { id: 'zone-o', name: 'example.org', kind: 'customer', ownerUserId: 'user-1' };
const FOREIGN = { id: 'zone-f', name: 'secret.net', kind: 'customer', ownerUserId: 'user-2' };
const code = (value: string) => ({ response: expect.objectContaining({ code: value }) });

describe('DnsOwnDomainsService', () => {
  const provider = { getType: () => 'cloudflare', findZoneByName: jest.fn() };
  const zones = { findAll: jest.fn(), countByOwner: jest.fn(), delete: jest.fn() };
  const planZones = { findByPlanAndZone: jest.fn() };
  const subscriptionAddons = { findActiveModuleRowsForUser: jest.fn() };
  const items = { findLiveProvisionedWithActiveModule: jest.fn() };
  const addons = { findByModuleKey: jest.fn() };
  const offering = { findAvailableModuleKeys: jest.fn() };
  const zonesService = {
    requireConfiguredProvider: jest.fn(),
    defaultProviderType: () => 'cloudflare',
    create: jest.fn(),
    deleteAtProvider: jest.fn(),
  };
  const publish = jest.fn();
  const accounts = { isSupported: jest.fn() };
  let service: DnsOwnDomainsService;

  beforeEach(() => {
    jest.resetAllMocks();
    delete process.env['BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER'];
    provider.findZoneByName.mockResolvedValue(null);
    accounts.isSupported.mockReturnValue(false);
    zones.findAll.mockResolvedValue([PLATFORM, OWN, FOREIGN]);
    zones.countByOwner.mockResolvedValue(1);
    planZones.findByPlanAndZone.mockResolvedValue(null);
    items.findLiveProvisionedWithActiveModule.mockResolvedValue([]);
    zonesService.requireConfiguredProvider.mockReturnValue(provider);
    zonesService.create.mockImplementation(async (input) => ({
      id: 'zone-n',
      providerZoneRef: REF,
      createdAtProvider: true,
      ...input,
    }));
    service = new DnsOwnDomainsService(
      zones as never,
      planZones as never,
      subscriptionAddons as never,
      items as never,
      addons as never,
      offering as never,
      zonesService as never,
      new DnsEventsService({ publish }),
      accounts as never,
      DNS_MANAGER_SETTINGS.values,
    );
  });

  afterAll(() => delete process.env['BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER']);

  describe('availability', () => {
    it('follows the services with the add-on: one that allows own domains is enough, the strictest access counts', async () => {
      subscriptionAddons.findActiveModuleRowsForUser.mockResolvedValue([
        { addon: { configDefaultValues: { DNS_ALLOW_CUSTOMER_ZONES: 'true', DNS_DEFAULT_ACCESS: 'write' } } },
        { addon: { configDefaultValues: { DNS_ALLOW_CUSTOMER_ZONES: 'false', DNS_DEFAULT_ACCESS: 'read' } } },
      ]);

      await expect(service.customerState('user-1')).resolves.toMatchObject({
        available: true,
        allowCustomerZones: true,
        defaultAccess: 'read',
      });
    });

    it('works without a service while an orderable plan offers the add-on', async () => {
      subscriptionAddons.findActiveModuleRowsForUser.mockResolvedValue([]);
      addons.findByModuleKey.mockResolvedValue([
        { isActive: true, configDefaultValues: { DNS_ALLOW_CUSTOMER_ZONES: 'true' } },
      ]);
      offering.findAvailableModuleKeys.mockResolvedValue(['dns-manager']);
      await expect(service.assertMayAdd('user-1')).resolves.toBeUndefined();

      offering.findAvailableModuleKeys.mockResolvedValue([]);
      await expect(service.assertMayAdd('user-1')).rejects.toMatchObject(code('DNS_DOMAINS_NOT_ALLOWED'));
    });

    it('is off unless the add-on allows it', async () => {
      subscriptionAddons.findActiveModuleRowsForUser.mockResolvedValue([{ addon: { configDefaultValues: {} } }]);

      await expect(service.assertMayAdd('user-1')).rejects.toMatchObject(code('DNS_DOMAINS_NOT_ALLOWED'));
    });
  });

  describe('own DNS accounts', () => {
    const account = { id: 'acc-1', providerType: 'cloudflare', userId: 'user-1' } as never;

    it('can be used for preparing domains, whatever the plans and the own-domain setting of the add-on say', async () => {
      subscriptionAddons.findActiveModuleRowsForUser.mockResolvedValue([]);
      addons.findByModuleKey.mockResolvedValue([{ isActive: true, configDefaultValues: {} }]);
      offering.findAvailableModuleKeys.mockResolvedValue([]);
      await expect(service.assertMayAdd('user-1', 'account')).rejects.toMatchObject(code('DNS_DOMAINS_NOT_ALLOWED'));

      accounts.isSupported.mockReturnValue(true);
      await expect(service.assertMayAdd('user-1', 'account')).resolves.toBeUndefined();
      await expect(service.assertMayAdd('user-1')).rejects.toMatchObject(code('DNS_DOMAINS_NOT_ALLOWED'));
    });

    it('have a limit of their own and never touch the operator account', async () => {
      process.env['BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER'] = '1';

      await service.create('user-1', 'new.org', { asAdmin: false, account });

      expect(zones.countByOwner).toHaveBeenCalledWith('user-1', 'account');
      expect(provider.findZoneByName).not.toHaveBeenCalled();
      expect(zonesService.create).toHaveBeenCalledWith(
        expect.objectContaining({ customerDnsAccount: account, ownerUserId: 'user-1' }),
      );

      zones.countByOwner.mockResolvedValue(50);
      await expect(service.create('user-1', 'new2.org', { asAdmin: false, account })).rejects.toMatchObject(
        code('DNS_DOMAIN_LIMIT_REACHED'),
      );
    });

    it('cannot take over names that are managed already', async () => {
      await expect(service.create('user-1', 'www.secret.net', { asAdmin: false, account })).rejects.toMatchObject(
        code('DNS_DOMAIN_ALREADY_MANAGED'),
      );
      await expect(service.create('user-1', 'mail.spirde.com', { asAdmin: false, account })).rejects.toMatchObject(
        code('DNS_DOMAIN_ALREADY_MANAGED'),
      );
    });

    it('keep the zone when the domain is removed', async () => {
      await service.remove({ ...OWN, createdAtProvider: true, customerDnsAccountId: 'acc-1' } as never);

      expect(zonesService.deleteAtProvider).not.toHaveBeenCalled();
      expect(zones.delete).toHaveBeenCalledWith('zone-o');
    });
  });

  describe('create', () => {
    it('creates the zone at the provider for the customer', async () => {
      await service.create('user-1', 'New-Domain.org.', { asAdmin: false });

      expect(zonesService.create).toHaveBeenCalledWith({
        name: 'new-domain.org',
        kind: 'customer',
        providerType: 'cloudflare',
        createAtProvider: true,
        requireNew: true,
        ownerUserId: 'user-1',
        createdBy: 'customer',
      });
    });

    it('never adopts a zone that already exists at the provider', async () => {
      provider.findZoneByName.mockResolvedValue({ ref: REF, name: 'new.org', status: 'active', nameservers: [] });

      await expect(service.create('user-1', 'new.org', { asAdmin: false })).rejects.toMatchObject(
        code('DNS_DOMAIN_ALREADY_MANAGED'),
      );
      expect(zonesService.create).not.toHaveBeenCalled();
    });

    it.each([
      ['example.org', 'same'],
      ['shop.example.org', 'parent'],
    ])('explains an overlap with a domain of the caller (%s)', async (name, relation) => {
      await expect(service.create('user-1', name, { asAdmin: false })).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'DNS_DOMAIN_COVERED_BY_OWN',
          relation,
          parent: { id: 'zone-o', name: 'example.org' },
        }),
      });
    });

    it.each(['secret.net', 'www.secret.net'])('does not reveal domains of other customers (%s)', async (name) => {
      const error = await service.create('user-1', name, { asAdmin: false }).catch((caught) => caught);

      expect(error).toBeInstanceOf(ConflictException);
      expect(error.getResponse()).toEqual({
        statusCode: 409,
        error: 'Conflict',
        code: 'DNS_DOMAIN_ALREADY_MANAGED',
        message: 'This domain is already managed',
      });
    });

    it('points to the service for subdomains of an offered zone, only when one of the services has the offer', async () => {
      await expect(service.create('user-1', 'shop.spirde.com', { asAdmin: false })).rejects.toMatchObject(
        code('DNS_DOMAIN_ALREADY_MANAGED'),
      );

      items.findLiveProvisionedWithActiveModule.mockResolvedValue([
        { id: 'item-1', subscriptionId: 'sub-1', subscription: { planId: 'plan-1' } },
      ]);
      planZones.findByPlanAndZone.mockResolvedValue({ id: 'offer' });

      await expect(service.create('user-1', 'shop.spirde.com', { asAdmin: false })).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'DNS_DOMAIN_COVERED_BY_OFFER',
          offer: { zoneName: 'spirde.com', subscriptionId: 'sub-1', itemId: 'item-1' },
        }),
      });
    });

    it('applies the limit to customers, not to admins', async () => {
      process.env['BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER'] = '1';

      await expect(service.create('user-1', 'new.org', { asAdmin: false })).rejects.toMatchObject(
        code('DNS_DOMAIN_LIMIT_REACHED'),
      );
      await expect(service.create('user-1', 'new.org', { asAdmin: true })).resolves.toMatchObject({
        createdBy: 'admin',
      });
    });

    it('takes a domain back that went over the limit through a parallel request', async () => {
      process.env['BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER'] = '2';
      zones.countByOwner.mockResolvedValueOnce(1).mockResolvedValueOnce(3);

      await expect(service.create('user-1', 'new.org', { asAdmin: false })).rejects.toMatchObject(
        code('DNS_DOMAIN_LIMIT_REACHED'),
      );
      expect(zonesService.deleteAtProvider).toHaveBeenCalledTimes(1);
      expect(zones.delete).toHaveBeenCalledWith('zone-n');
    });
  });

  it('removes a zone at the provider only when Decabill created it there', async () => {
    await service.remove({ ...OWN, createdAtProvider: false } as never);
    expect(zonesService.deleteAtProvider).not.toHaveBeenCalled();

    await service.remove({ ...OWN, createdAtProvider: true } as never);
    expect(zonesService.deleteAtProvider).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(
      'dns_zone.deleted',
      expect.objectContaining({ id: 'zone-o', ownerUserId: 'user-1' }),
      'user-1',
      undefined,
    );
  });
});
