import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';

import type { DnsGrantAccess, DnsZoneCreator } from '../../../dns/constants/dns.constants';
import type { CustomerDnsAccountEntity } from '../../../dns/entities/customer-dns-account.entity';
import type { DnsZoneEntity } from '../../../dns/entities/dns-zone.entity';
import { DnsZonesRepository } from '../../../dns/repositories/dns-zones.repository';
import { ServicePlanDnsZonesRepository } from '../../../dns/repositories/service-plan-dns-zones.repository';
import { CustomerDnsAccountsService } from '../../../dns/services/customer-dns-accounts.service';
import { DnsZonesService } from '../../../dns/services/dns-zones.service';
import { toDnsHttpException } from '../../../dns/utils/dns-errors.utils';
import { isWithinRoot, normalizeZoneName } from '../../../dns/utils/dns-name.utils';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import { AddonsRepository } from '../../../repositories/addons.repository';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { AddonOfferingService } from '../../../services/addon-offering.service';
import {
  DNS_DOMAIN_ERROR_CODES,
  DNS_MANAGER_MODULE_KEY,
  MAX_DNS_ACCOUNT_DOMAINS_PER_CUSTOMER,
} from '../constants/dns-manager.constants';
import { dnsMaxDomainsPerCustomer } from '../constants/dns-manager.settings';
import { resolveDnsManagerLimits } from '../utils/dns-manager-limits.utils';

/** What a customer may do with own domains, from the DNS add-ons of their services (or the offered catalog add-on). */
export interface DnsCustomerState {
  /** A service has the add-on or an orderable plan offers it. */
  available: boolean;
  allowCustomerZones: boolean;
  /**
   * Domains may be added to own DNS accounts of the customer. Independent of `available` and the plans, so they can be
   * prepared; assigning them to a service needs a plan that allows it.
   */
  allowDnsAccounts: boolean;
  /** Access of domains without a service (the strictest configured one). */
  defaultAccess: DnsGrantAccess;
  recordQuota: number;
}

/** Own domains of customers: adding (limits, overlaps) and removing them, with or without a service. */
@Injectable()
export class DnsOwnDomainsService {
  private readonly logger = new Logger(DnsOwnDomainsService.name);

  constructor(
    private readonly zonesRepository: DnsZonesRepository,
    private readonly planZonesRepository: ServicePlanDnsZonesRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly addonsRepository: AddonsRepository,
    private readonly offering: AddonOfferingService,
    private readonly zonesService: DnsZonesService,
    private readonly notifications: BillingNotificationPublisher,
    private readonly accounts: CustomerDnsAccountsService,
  ) {}

  async customerState(userId: string): Promise<DnsCustomerState> {
    const allowDnsAccounts = this.accounts.isSupported();
    const rows = await this.subscriptionAddonsRepository.findActiveModuleRowsForUser(userId, DNS_MANAGER_MODULE_KEY);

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

    const catalog = (await this.addonsRepository.findByModuleKey(DNS_MANAGER_MODULE_KEY)).filter(
      (addon) => addon.isActive,
    );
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
  async assertMayAdd(userId: string, hosting: 'operator' | 'account' = 'operator'): Promise<void> {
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
      account?: CustomerDnsAccountEntity;
      /** Zones of registered domains: made without the limits, but the customer's own like any added by them. */
      createdBy?: DnsZoneCreator;
      /** The caller knows that a zone found in the operator's account belongs to this domain. */
      adoptExisting?: boolean;
    },
  ): Promise<DnsZoneEntity> {
    const { account } = options;
    const hosting = account ? 'account' : 'operator';
    const name = normalizeZoneName(rawName);

    if (!name) {
      throw new BadRequestException('Invalid domain name');
    }

    const limit = account ? MAX_DNS_ACCOUNT_DOMAINS_PER_CUSTOMER : dnsMaxDomainsPerCustomer();

    if (!options.asAdmin && (await this.zonesRepository.countByOwner(userId, hosting)) >= limit) {
      throw limitReached(limit);
    }

    await this.assertNotManaged(name, userId);

    const requireNew = !account && options.adoptExisting !== true;

    if (requireNew) await this.assertNewAtOperator(name);

    const zone = await this.zonesService.create({
      name,
      kind: 'customer',
      ...(account ? { customerDnsAccount: account } : { providerType: this.zonesService.defaultProviderType() }),
      createAtProvider: true,
      requireNew,
      ownerUserId: userId,
      createdBy: options.createdBy ?? (options.asAdmin ? 'admin' : 'customer'),
    });

    // Parallel requests pass the check above together: whoever ends up over the limit is taken back.
    if (!options.asAdmin && (await this.zonesRepository.countByOwner(userId, hosting)) > limit) {
      await this.remove(zone);

      throw limitReached(limit);
    }

    return zone;
  }

  /** Customers may never adopt a zone that already exists in the operator's account. */
  private async assertNewAtOperator(name: string): Promise<void> {
    const provider = this.zonesService.requireConfiguredProvider(this.zonesService.defaultProviderType());

    try {
      if (provider.findZoneByName && (await provider.findZoneByName(name))) {
        throw alreadyManaged();
      }
    } catch (error) {
      throw toDnsHttpException(error);
    }
  }

  /**
   * Removes a domain nothing uses anymore; at the provider too when Decabill created it in the operator's account.
   * Zones in accounts of customers are only disconnected.
   */
  async remove(zone: DnsZoneEntity): Promise<void> {
    if (zone.createdAtProvider && !zone.customerDnsAccountId) {
      await this.zonesService.deleteAtProvider(zone);
    }

    await this.zonesRepository.delete(zone.id);
    this.notifications.publishDnsZone('dns_zone.deleted', zone);
    this.logger.log(`Removed DNS zone ${zone.name}`);
  }

  /**
   * Never overlap a managed zone (same name, parent or child). The reason is only given for the caller's own domains
   * and for platform zones offered to one of their services; everything else stays a general refusal, so nobody can
   * find out which domains other customers have.
   */
  private async assertNotManaged(name: string, userId: string): Promise<void> {
    const overlapping = (await this.zonesRepository.findAll()).filter(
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
    const items = await this.subscriptionItemsRepository.findLiveProvisionedWithActiveModule(
      userId,
      DNS_MANAGER_MODULE_KEY,
    );

    for (const item of items) {
      const planId = item.subscription?.planId;

      if (planId && (await this.planZonesRepository.findByPlanAndZone(planId, zoneId))) {
        return { subscriptionId: item.subscriptionId, itemId: item.id };
      }
    }

    return null;
  }
}

function alreadyManaged(): ConflictException {
  return new ConflictException({
    statusCode: HttpStatus.CONFLICT,
    error: 'Conflict',
    code: DNS_DOMAIN_ERROR_CODES.alreadyManaged,
    message: 'This domain is already managed',
  });
}

function limitReached(limit: number): BadRequestException {
  return new BadRequestException({
    statusCode: HttpStatus.BAD_REQUEST,
    error: 'Bad Request',
    code: DNS_DOMAIN_ERROR_CODES.limitReached,
    message: `The maximum of ${limit} own domains is reached`,
    limit,
  });
}
