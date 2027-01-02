import {
  ADDON_CATALOG,
  ADDON_OFFERS,
  type AddonCatalogApi,
  type AddonOffersApi,
  isLiveAccessibleSubscriptionStatus,
  ProvisioningStatus,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
  SUSPENDED_SERVICE_MESSAGE,
} from '@forepath/decabill/backend/util-contributor-host';
import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { INTERCONNECT_READ_ONLY_CODE } from '../constants/interconnect-codes.constants';
import { INTERCONNECT_MODULE_KEY } from '../constants/interconnect.constants';
import type { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
import type { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import type {
  InterconnectAccessOptions,
  InterconnectCustomerState,
  InterconnectServiceTarget,
} from '../types/interconnect-access.types';
import { findInterconnectRow, strictestInterconnectAccess } from '../utils/interconnect-config.utils';
import { readOnlyError } from '../utils/interconnect-errors.utils';

/**
 * Access rules of Interconnect: networks belong to their owner (other customers get 404), admins see and manage every
 * network, customers are read-only when any of their active Interconnect add-ons says so (`INTERCONNECT_CUSTOMER_ACCESS`,
 * read live from the catalog add-on), and customer changes touching a suspended server are refused. Before the first
 * service has Interconnect, customers can prepare networks (create, edit, delete), but change nothing inside them.
 */
@Injectable()
export class InterconnectAccessService {
  constructor(
    private readonly networksRepository: InterconnectNetworksRepository,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi,
    @Inject(ADDON_CATALOG) private readonly catalog: AddonCatalogApi,
    @Inject(ADDON_OFFERS) private readonly offers: AddonOffersApi,
  ) {}

  /** Network of the caller (admins: any network of the tenant); 404 otherwise. */
  async network(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectNetworkEntity> {
    const network = options.asAdmin
      ? await this.networksRepository.findById(networkId)
      : options.userId
        ? await this.networksRepository.findByIdAndUserId(networkId, options.userId)
        : null;

    if (!network) throw new NotFoundException('Network not found');

    return network;
  }

  /** Network the caller may change (customer write access checked). */
  async writableNetwork(networkId: string, options: InterconnectAccessOptions): Promise<InterconnectNetworkEntity> {
    const network = await this.network(networkId, options);

    await this.assertWritable(network.userId, options);

    return network;
  }

  /** Network whose own settings the caller may change (possible before a service has Interconnect). */
  async preparableNetwork(
    networkId: string,
    options: InterconnectAccessOptions,
    action: 'change' | 'delete' = 'change',
  ): Promise<InterconnectNetworkEntity> {
    const network = await this.network(networkId, options);

    await this.assertCanPrepare(network.userId, options, action);

    return network;
  }

  /** What the customer may change; without a service the active catalog add-ons decide about read-only. */
  async customerState(userId: string, options: InterconnectAccessOptions): Promise<InterconnectCustomerState> {
    if (options.asAdmin) return { readOnly: false, serviceRequired: false };

    const rows = await this.subscriptionAddons.findActiveModuleRowsForUser(userId, INTERCONNECT_MODULE_KEY);

    if (rows.length > 0) {
      return {
        readOnly: strictestInterconnectAccess(rows.map((row) => row.addon?.configDefaultValues)) === 'read',
        serviceRequired: false,
      };
    }

    const offered = (await this.catalog.findByModuleKey(INTERCONNECT_MODULE_KEY)).filter((addon) => addon.isActive);

    return {
      readOnly:
        offered.length === 0 ||
        strictestInterconnectAccess(offered.map((addon) => addon.configDefaultValues)) === 'read',
      serviceRequired: true,
    };
  }

  /**
   * Creating, editing and deleting networks: refused while the customer is read-only and, without a service, when no
   * plan offers Interconnect (403 `ADDON_NOT_OFFERED`; deleting stays possible, so nothing is left behind).
   */
  async assertCanPrepare(
    userId: string,
    options: InterconnectAccessOptions,
    action: 'change' | 'delete' = 'change',
  ): Promise<void> {
    const state = await this.customerState(userId, options);

    if (state.readOnly) throw readOnlyError();

    if (state.serviceRequired && action === 'change') {
      await this.offers.assertAvailable(userId, INTERCONNECT_MODULE_KEY);
    }
  }

  /**
   * Customers need at least one active Interconnect add-on to change anything inside a network (members, links,
   * subnets, policy, routing, peerings); any add-on configured read-only makes
   * them read-only (403 `INTERCONNECT_READ_ONLY`).
   */
  async assertWritable(userId: string, options: InterconnectAccessOptions): Promise<void> {
    const state = await this.customerState(userId, options);

    if (state.serviceRequired) {
      throw new ForbiddenException({
        message: 'Interconnect is not enabled for any of your services',
        code: INTERCONNECT_READ_ONLY_CODE,
      });
    }

    if (state.readOnly) throw readOnlyError();
  }

  /**
   * A service with Interconnect active. Customers: own subscription only (404 otherwise), 403 while suspended.
   * `internal` (jobs, lifecycle): no ownership and suspension checks.
   */
  async serviceTarget(
    subscriptionId: string,
    itemId: string,
    options: InterconnectAccessOptions,
    internal = false,
  ): Promise<InterconnectServiceTarget> {
    const subscription = await this.subscriptions.findById(subscriptionId);
    const notFound = (): NotFoundException => new NotFoundException(`Subscription item ${itemId} not found`);

    if (!subscription) throw notFound();

    if (!internal && !options.asAdmin && (!options.userId || subscription.userId !== options.userId)) {
      throw notFound();
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) throw notFound();

    const moduleRow = findInterconnectRow(await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId));

    if (!moduleRow) throw new NotFoundException('Interconnect is not enabled for this service');

    const item = await this.services.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) {
      throw notFound();
    }

    if (item.suspendedAt && !options.asAdmin && !internal) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return { subscription, item, moduleRow };
  }

  /** Customer changes of a member whose server is suspended are refused (403). */
  async assertMemberHostWritable(member: InterconnectMemberEntity, options: InterconnectAccessOptions): Promise<void> {
    if (options.asAdmin || member.kind !== 'server' || !member.itemId || !member.subscriptionId) return;

    const item = await this.services.findByIdAndSubscriptionId(member.itemId, member.subscriptionId);

    if (item?.suspendedAt) throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
  }
}
