import {
  type CustomerEventEmailDetails,
  EVENTS,
  type EventsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import type { AppStoreRepositoryEntity } from '../entities/app-store-repository.entity';
import type {
  AppInstallationEventData,
  AppInstallationEventExtra,
  AppInstallationEventType,
  AppStoreEventType,
} from '../types/app-store-events.types';

/**
 * Publishes Application Store events: installation events to the subscription owner, repository events tenant-wide
 * (staff). Thin wrapper so payloads never carry values, secrets or outputs by accident.
 */
@Injectable()
export class AppStoreEventsService {
  private readonly logger = new Logger(AppStoreEventsService.name);

  constructor(@Inject(EVENTS) private readonly events: EventsApi) {}

  installation(
    type: AppInstallationEventType,
    installation: AppStoreInstallationEntity,
    extra: AppInstallationEventExtra = {},
    email?: CustomerEventEmailDetails,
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

    this.emit(type, { ...data }, installation.userId, email);
  }

  /** It runs again on its own: the notification about its failure is no current problem any more. */
  async recovered({ id }: AppStoreInstallationEntity): Promise<void> {
    try {
      await this.events.resolve('app_installation.failed', { installationId: id });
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

  private emit(
    type: AppStoreEventType,
    data: Record<string, unknown>,
    userId?: string,
    email?: CustomerEventEmailDetails,
  ): void {
    try {
      this.events.publish(type, data, userId, email);
    } catch (error) {
      this.logger.warn(`Publishing ${type} failed: ${(error as Error).message}`);
    }
  }
}
