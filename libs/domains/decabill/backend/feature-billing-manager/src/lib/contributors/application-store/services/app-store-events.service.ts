import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { InAppNotificationRelayService } from '@forepath/shared/backend';
import { Injectable, Logger, Optional } from '@nestjs/common';

import { BILLING_RESOLVE_KEYS } from '../../../notifications/billing-in-app-notification.rules';
import type { BillingNotificationEventType } from '../../../notifications/billing-notification.events';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import type { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import type { AppStoreRepositoryEntity } from '../entities/app-store-repository.entity';

/** Webhook / in-app events of the Application Store (ids, names, versions and statuses only). */
export type AppStoreEventType = Extract<
  BillingNotificationEventType,
  | 'app_installation.installed'
  | 'app_installation.updated'
  | 'app_installation.uninstalled'
  | 'app_installation.failed'
  | 'app_installation.taken_down'
  | 'app_repository.synced'
  | 'app_repository.sync_failed'
>;

export interface AppInstallationEventData {
  installationId: string;
  /** Null in a swarm. */
  subscriptionId: string | null;
  itemId: string | null;
  /** Set in a swarm. */
  swarmId?: string;
  app: string;
  name: string;
  version: string;
  previousVersion?: string | null;
  operation?: string;
  errorMessage?: string | null;
  reason?: string | null;
}

/**
 * Publishes Application Store events: installation events to the subscription owner, repository events tenant-wide
 * (staff). Thin wrapper so payloads never carry values, secrets or outputs by accident.
 */
@Injectable()
export class AppStoreEventsService {
  private readonly logger = new Logger(AppStoreEventsService.name);

  constructor(
    private readonly publisher: BillingNotificationPublisher,
    @Optional() private readonly relay?: InAppNotificationRelayService,
  ) {}

  installation(
    type: Extract<AppStoreEventType, `app_installation.${string}`>,
    installation: AppStoreInstallationEntity,
    extra: Pick<AppInstallationEventData, 'previousVersion' | 'operation' | 'errorMessage' | 'reason'> = {},
  ): void {
    const data: AppInstallationEventData = {
      installationId: installation.id,
      subscriptionId: installation.subscriptionId,
      itemId: installation.subscriptionItemId,
      ...(installation.swarmId ? { swarmId: installation.swarmId } : {}),
      app: installation.app,
      name: installation.name,
      version: installation.version,
      ...(extra.previousVersion !== undefined ? { previousVersion: extra.previousVersion } : {}),
      ...(extra.operation ? { operation: extra.operation } : {}),
      ...(extra.errorMessage !== undefined ? { errorMessage: extra.errorMessage?.slice(0, 500) ?? null } : {}),
      ...(extra.reason !== undefined ? { reason: extra.reason?.slice(0, 500) ?? null } : {}),
    };

    this.emit(type, data as unknown as Record<string, unknown>, installation.userId);
  }

  /** It runs again on its own: the notification about its failure is no current problem any more. */
  async recovered({ id }: AppStoreInstallationEntity): Promise<void> {
    const key = BILLING_RESOLVE_KEYS.appInstallationFailed({ installationId: id });

    try {
      if (key) await this.relay?.resolve(getRequiredTenantId(), key);
    } catch (error) {
      this.logger.warn(`Notifications of application ${id} not resolved: ${(error as Error).message}`);
    }
  }

  installationTakenDown(installation: AppStoreInstallationEntity, reason: string): void {
    this.installation('app_installation.taken_down', installation, { reason });
  }

  repositorySynced(
    repository: AppStoreRepositoryEntity,
    result: { apps: number; versions: number; installable: number },
  ): void {
    this.emit('app_repository.synced', {
      repositoryId: repository.id,
      name: repository.name,
      commit: repository.resolvedCommit,
      apps: result.apps,
      versions: result.versions,
      installable: result.installable,
    });
  }

  repositorySyncFailed(repository: AppStoreRepositoryEntity, errorMessage: string): void {
    this.emit('app_repository.sync_failed', {
      repositoryId: repository.id,
      name: repository.name,
      errorMessage: errorMessage.slice(0, 500),
    });
  }

  private emit(type: AppStoreEventType, data: Record<string, unknown>, userId?: string): void {
    try {
      this.publisher.publish(type, data, userId);
    } catch (error) {
      this.logger.warn(`Publishing ${type} failed: ${(error as Error).message}`);
    }
  }
}
