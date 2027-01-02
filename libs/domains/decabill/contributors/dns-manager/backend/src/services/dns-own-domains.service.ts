import {
  ADDON_CATALOG,
  ADDON_OFFERS,
  type AddonCatalogApi,
  type AddonOffersApi,
  CUSTOMER_DNS_ACCOUNTS,
  type CustomerDnsAccountRecord,
  type CustomerDnsAccountsApi,
  DNS_ZONE_HOSTING,
  DNS_ZONE_OFFERS,
  DNS_ZONES,
  type DnsZoneCreator,
  type DnsZoneHostingApi,
  type DnsZoneLocation,
  type DnsZoneOffersApi,
  type DnsZoneRecord,
  type DnsZonesApi,
  isWithinRoot,
  normalizeZoneName,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
  toDnsHttpException,
} from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';

import {
  DNS_DOMAIN_ERROR_CODES,
  DNS_MANAGER_MODULE_KEY,
  MAX_DNS_ACCOUNT_DOMAINS_PER_CUSTOMER,
} from '../constants/dns-manager.constants';
import { DNS_MANAGER_SETTINGS } from '../constants/dns-manager.settings';
import type { DnsCustomerState } from '../types/dns-domains.types';
import { alreadyManaged, domainLimitReached } from '../utils/dns-errors.utils';
import { resolveDnsManagerLimits } from '../utils/dns-manager-limits.utils';

import { DnsEventsService } from './dns-events.service';

/** Own domains of customers: adding (limits, overlaps) and removing them, with or without a service. */
@Injectable()
export class DnsOwnDomainsService {
  private readonly logger = new Logger(DnsOwnDomainsService.name);

  constructor(
    @Inject(DNS_ZONES) private readonly zones: DnsZonesApi,
    @Inject(DNS_ZONE_OFFERS) private readonly offers: DnsZoneOffersApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(ADDON_CATALOG) private readonly catalog: AddonCatalogApi,
    @Inject(ADDON_OFFERS) private readonly offering: AddonOffersApi,
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
    private readonly events: DnsEventsService,
    @Inject(CUSTOMER_DNS_ACCOUNTS) private readonly accounts: CustomerDnsAccountsApi,
    @Inject(DNS_MANAGER_SETTINGS.token) private readonly settings: SettingsOf<typeof DNS_MANAGER_SETTINGS>,
  ) {}

  async customerState(userId: string): Promise<DnsCustomerState> {
    const allowDnsAccounts = this.accounts.isSupported();
    const rows = await this.subscriptionAddons.findActiveModuleRowsForUser(userId, DNS_MANAGER_MODULE_KEY);

    if (rows.length > 0) {
      const limits = rows.map((row) => resolveDnsManagerLimits(row.addon?.configDefaultValues));

      return {
        available: true,
        allowCustomerZones: limits.some((entry) => entry.allowCustomerZones),
        allowDnsAccounts,
        defaultAccess: limits.some((entry) => entry.defaultAccess === 'read') ? 'read' : 'write',
        recordQuota: Math.max(...limits.map((entry) => entry.recordQuota)),
      };
    }

    const catalog = (await this.catalog.findByModuleKey(DNS_MANAGER_MODULE_KEY)).filter((addon) => addon.isActive);
    const limits = catalog.map((addon) => resolveDnsManagerLimits(addon.configDefaultValues));

    if (limits.length === 0) {
      return {
        available: false,
        allowCustomerZones: false,
        allowDnsAccounts: false,
        defaultAccess: 'read',
        recordQuota: 0,
      };
    }

    const offered = await this.offering.findAvailableModuleKeys(userId, [DNS_MANAGER_MODULE_KEY]);

    // Without a service it is not known which add-on applies: the strictest configuration counts.
    return {
      available: offered.length > 0,
      allowCustomerZones: limits.every((entry) => entry.allowCustomerZones),
      allowDnsAccounts,
      defaultAccess: limits.some((entry) => entry.defaultAccess === 'read') ? 'read' : 'write',
      recordQuota: Math.min(...limits.map((entry) => entry.recordQuota)),
    };
  }

  /** At the operator's DNS: while the add-on is available to the customer and allows it (403 otherwise). */
  async assertMayAdd(userId: string, hosting: DnsZoneLocation = 'operator'): Promise<void> {
    const state = await this.customerState(userId);

    if (!(hosting === 'account' ? state.allowDnsAccounts : state.available && state.allowCustomerZones)) {
      throw new ForbiddenException({
        statusCode: HttpStatus.FORBIDDEN,
        error: 'Forbidden',
        code: DNS_DOMAIN_ERROR_CODES.notAllowed,
        message: 'Own domains are not available',
      });
    }
  }

  /**
   * Adds a domain of a customer (active after its nameservers are delegated). The caller has checked that own domains
   * are allowed; admins are not bound by the limit. At the operator's provider the zone is always new; in the
   * customer's own account an existing zone is connected with its records, or a new one is created.
   */
  async create(
    userId: string,
    rawName: string,
    options: {
      asAdmin: boolean;
      account?: CustomerDnsAccountRecord;
      /** Zones of registered domains: made without the limits, but the customer's own like any added by them. */
      createdBy?: DnsZoneCreator;
      /** The caller knows that a zone found in the operator's account belongs to this domain. */
      adoptExisting?: boolean;
    },
  ): Promise<DnsZoneRecord> {
    const { account } = options;
    const location = account ? 'account' : 'operator';
    const name = normalizeZoneName(rawName);

    if (!name) {
      throw new BadRequestException('Invalid domain name');
    }

    const limit = account ? MAX_DNS_ACCOUNT_DOMAINS_PER_CUSTOMER : this.settings.maxDomainsPerCustomer;

    if (!options.asAdmin && (await this.zones.countByOwner(userId, location)) >= limit) {
      throw domainLimitReached(limit);
    }

    await this.assertNotManaged(name, userId);

    const requireNew = !account && options.adoptExisting !== true;

    if (requireNew) await this.assertNewAtOperator(name);

    const zone = await this.hosting.create({
      name,
      kind: 'customer',
      ...(account ? { customerDnsAccount: account } : { providerType: this.hosting.defaultProviderType() }),
      createAtProvider: true,
      requireNew,
      ownerUserId: userId,
      createdBy: options.createdBy ?? (options.asAdmin ? 'admin' : 'customer'),
    });

    // Parallel requests pass the check above together: whoever ends up over the limit is taken back.
    if (!options.asAdmin && (await this.zones.countByOwner(userId, location)) > limit) {
      await this.remove(zone);

      throw domainLimitReached(limit);
    }

    return zone;
  }

  /**
   * Removes a domain nothing uses anymore; at the provider too when Decabill created it in the operator's account.
   * Zones in accounts of customers are only disconnected.
   */
  async remove(zone: DnsZoneRecord): Promise<void> {
    if (zone.createdAtProvider && !zone.customerDnsAccountId) {
      await this.hosting.deleteAtProvider(zone);
    }

    await this.zones.delete(zone.id);
    this.events.publishZone('dns_zone.deleted', zone);
    this.logger.log(`Removed DNS zone ${zone.name}`);
  }

  /**
   * Never overlap a managed zone (same name, parent or child). The reason is only given for the caller's own domains
   * and for platform zones offered to one of their services; everything else stays a general refusal, so nobody can
   * find out which domains other customers have.
   */
  private async assertNotManaged(name: string, userId: string): Promise<void> {
    const overlapping = (await this.zones.findAll()).filter(
      (zone) => isWithinRoot(name, zone.name) || isWithinRoot(zone.name, name),
    );

    if (overlapping.length === 0) return;

    const own = overlapping.find((zone) => zone.kind === 'customer' && zone.ownerUserId === userId);

    if (own) {
      throw new ConflictException({
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        code: DNS_DOMAIN_ERROR_CODES.coveredByOwnDomain,
        message:
          own.name === name
            ? `You already have the domain ${name}`
            : isWithinRoot(name, own.name)
              ? `${name} is part of your domain ${own.name}: add it there as a record`
              : `Your domain ${own.name} is part of ${name}: remove it first`,
        relation: own.name === name ? 'same' : isWithinRoot(name, own.name) ? 'parent' : 'child',
        parent: { id: own.id, name: own.name },
      });
    }

    for (const zone of overlapping) {
      if (zone.kind !== 'platform' || !zone.allowCustomerSubdomains || !isWithinRoot(name, zone.name)) continue;

      const service = await this.findServiceOffering(zone.id, userId);

      if (service) {
        throw new ConflictException({
          statusCode: HttpStatus.CONFLICT,
          error: 'Conflict',
          code: DNS_DOMAIN_ERROR_CODES.coveredByOffer,
          message: `Subdomains of ${zone.name} are added in the DNS tab of a service`,
          offer: { zoneName: zone.name, ...service },
        });
      }
    }

    throw alreadyManaged();
  }

  private async findServiceOffering(
    zoneId: string,
    userId: string,
  ): Promise<{ subscriptionId: string; itemId: string } | null> {
    const items = await this.services.findLiveProvisionedWithActiveModule(userId, DNS_MANAGER_MODULE_KEY);

    for (const item of items) {
      const planId = item.subscription?.planId;

      if (planId && (await this.offers.findByPlanAndZone(planId, zoneId))) {
        return { subscriptionId: item.subscriptionId, itemId: item.id };
      }
    }

    return null;
  }

  /** Customers may never adopt a zone that already exists in the operator's account. */
  private async assertNewAtOperator(name: string): Promise<void> {
    const provider = this.hosting.requireConfiguredProvider(this.hosting.defaultProviderType());

    try {
      if (provider.findZoneByName && (await provider.findZoneByName(name))) {
        throw alreadyManaged();
      }
    } catch (error) {
      throw toDnsHttpException(error);
    }
  }
}
