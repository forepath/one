import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import type { SubscriptionAddonEntity } from '../../../entities/subscription-addon.entity';
import { ProvisioningStatus, type SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import type { SubscriptionEntity } from '../../../entities/subscription.entity';
import { AddonsRepository } from '../../../repositories/addons.repository';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import { AddonOfferingService } from '../../../services/addon-offering.service';
import { SUSPENDED_SERVICE_MESSAGE } from '../../../services/service-suspension.service';
import { isLiveAccessibleSubscriptionStatus } from '../../../utils/subscription-live-access.utils';
import { INTERCONNECT_MODULE_KEY, INTERCONNECT_READ_ONLY_CODE } from '../constants/interconnect.constants';
import type { InterconnectMemberEntity } from '../entities/interconnect-member.entity';
import type { InterconnectNetworkEntity } from '../entities/interconnect-network.entity';
import { InterconnectNetworksRepository } from '../repositories/interconnect-networks.repository';
import { strictestInterconnectAccess } from '../utils/interconnect-config.utils';

/** Caller of an Interconnect operation: a customer (`userId`) or an admin / manager (`asAdmin`). */
export interface InterconnectAccessOptions {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

/** What a caller may change (admins: everything). */
export interface InterconnectCustomerState {
  /** Nothing can be changed (`INTERCONNECT_CUSTOMER_ACCESS=read`, or the catalog add-on is inactive). */
  readOnly: boolean;
  /** No service has Interconnect yet: only the networks themselves can be created, edited and deleted. */
  serviceRequired: boolean;
}

/** A service (subscription item) with Interconnect active. */
export interface InterconnectServiceTarget {
  subscription: SubscriptionEntity;
  item: SubscriptionItemEntity;
  moduleRow: SubscriptionAddonEntity;
}

/** The active Interconnect add-on row of a subscription, if any. */
export function findInterconnectRow(rows: readonly SubscriptionAddonEntity[]): SubscriptionAddonEntity | undefined {
  return rows.find(
    (row) =>
      row.status === 'active' &&
      row.addon?.implementationType === 'module' &&
      row.addon.moduleKey === INTERCONNECT_MODULE_KEY,
  );
}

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
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly addonsRepository: AddonsRepository,
    private readonly offering: AddonOfferingService,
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

    const rows = await this.subscriptionAddonsRepository.findActiveModuleRowsForUser(userId, INTERCONNECT_MODULE_KEY);

    if (rows.length > 0) {
      return {
        readOnly: strictestInterconnectAccess(rows.map((row) => row.addon?.configDefaultValues)) === 'read',
        serviceRequired: false,
      };
    }

    const offered = (await this.addonsRepository.findByModuleKey(INTERCONNECT_MODULE_KEY)).filter(
      (addon) => addon.isActive,
    );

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
      await this.offering.assertAvailable(userId, INTERCONNECT_MODULE_KEY);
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
    const subscription = await this.subscriptionsRepository.findById(subscriptionId);
    const notFound = () => new NotFoundException(`Subscription item ${itemId} not found`);

    if (!subscription) throw notFound();

    if (!internal && !options.asAdmin && (!options.userId || subscription.userId !== options.userId)) {
      throw notFound();
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) throw notFound();

    const moduleRow = findInterconnectRow(
      await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId),
    );

    if (!moduleRow) throw new NotFoundException('Interconnect is not enabled for this service');

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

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

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(member.itemId, member.subscriptionId);

    if (item?.suspendedAt) throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
  }
}

function readOnlyError(): ForbiddenException {
  return new ForbiddenException({
    message: 'Interconnect changes are not available',
    code: INTERCONNECT_READ_ONLY_CODE,
  });
}
