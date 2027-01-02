import {
  ADDON_OFFERS,
  type AddonOffersApi,
  isLiveAccessibleSubscriptionStatus,
  ProvisioningStatus,
  type ServiceRecord,
  SERVICES,
  type ServicesApi,
  SUBSCRIPTION_ADDONS,
  type SubscriptionAddonsApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
  SUSPENDED_SERVICE_MESSAGE,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import {
  BACKUP_MODULE_KEY,
  BACKUP_APP_STORE_MODULE_KEY,
  BACKUP_CONTAINER_MODULE_KEY,
} from '../constants/backup-manager.constants';
import type { BackupActor, BackupServiceContext } from '../types/backup-access.types';
import { backupServiceName } from '../utils/backup-access.utils';

/** Access checks of the Backups add-on. */
@Injectable()
export class BackupAccessService {
  constructor(
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(SERVICES) private readonly items: ServicesApi,
    @Inject(SUBSCRIPTION_ADDONS) private readonly addons: SubscriptionAddonsApi,
    @Inject(ADDON_OFFERS) private readonly offering: AddonOffersApi,
  ) {}

  /** Customers prepare targets only for an add-on they can get (403 `ADDON_NOT_OFFERED`); admins always can. */
  async assertAvailable(actor: BackupActor): Promise<void> {
    if (actor.asAdmin !== true) await this.offering.assertAvailable(actor.userId ?? '', BACKUP_MODULE_KEY);
  }

  /** The caller's service (admins: any) with the active add-on; changes are refused while it is suspended. */
  async assertService(
    subscriptionId: string,
    itemId: string,
    actor: BackupActor,
    options: { change?: boolean } = {},
  ): Promise<BackupServiceContext> {
    const context = await this.find(subscriptionId, itemId);

    if (!context || (actor.asAdmin !== true && (!actor.userId || context.ownerUserId !== actor.userId))) {
      throw new NotFoundException('Backups are not enabled for this service');
    }

    if (context.item.suspendedAt && (options.change || actor.asAdmin !== true)) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return context;
  }

  /**
   * A service (by item) of one given customer that can run the add-on's scripts. The owner is always compared, for
   * admins too: backups and credentials of a customer only ever reach that customer's servers.
   */
  async assertOwnItem(itemId: string, ownerUserId: string): Promise<BackupServiceContext> {
    const item = await this.items.findByIdWithRelations(itemId);
    const context = item ? await this.find(item.subscriptionId, itemId) : null;

    if (!context || context.ownerUserId !== ownerUserId) {
      throw new NotFoundException('Backups are not enabled for this service');
    }

    if (context.item.suspendedAt) throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);

    return context;
  }

  /** Null when the service is gone, not provisioned or without the active add-on. Used by the worker as well. */
  async find(subscriptionId: string, itemId: string): Promise<BackupServiceContext | null> {
    const subscription = await this.subscriptions.findById(subscriptionId);

    if (!subscription || !isLiveAccessibleSubscriptionStatus(subscription.status)) return null;

    const item = await this.items.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item || item.provisioningStatus !== ProvisioningStatus.ACTIVE || !item.providerReference?.trim()) return null;

    const modules = new Set(
      (await this.addons.findActiveBySubscriptionId(subscriptionId)).flatMap((row) =>
        row.status === 'active' && row.addon?.implementationType === 'module' && row.addon.moduleKey
          ? [row.addon.moduleKey]
          : [],
      ),
    );

    if (!modules.has(BACKUP_MODULE_KEY)) return null;

    return {
      subscription,
      item,
      ownerUserId: subscription.userId,
      serviceName: backupServiceName(item, subscription),
      modules: {
        containerManager: modules.has(BACKUP_CONTAINER_MODULE_KEY),
        applicationStore: modules.has(BACKUP_APP_STORE_MODULE_KEY),
      },
    };
  }

  /** Usable services of a customer with the active add-on. */
  async listServicesOf(userId: string): Promise<ServiceRecord[]> {
    return await this.items.findLiveProvisionedWithActiveModule(userId, BACKUP_MODULE_KEY);
  }

  /** The customer a customer-level request is about: the caller, or the one an admin names. */
  ownerOf(actor: BackupActor, requestedUserId?: string): string {
    if (actor.asAdmin !== true) {
      if (!actor.userId) throw new BadRequestException('User not authenticated');

      return actor.userId;
    }

    if (!requestedUserId) throw new BadRequestException('userId is required');

    return requestedUserId;
  }

  assertOwner(resource: { userId: string } | null, actor: BackupActor, message: string): void {
    if (!resource || (actor.asAdmin !== true && resource.userId !== actor.userId)) {
      throw new NotFoundException(message);
    }
  }
}
