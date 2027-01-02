import {
  AUDIT_LOG,
  type AuditLogApi,
  type CustomerEventEmailDetails,
  EVENTS,
  type EventsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { APP_STORE_MODULE_KEY } from '../constants/application-store.constants';
import type { AppStoreInstallationEntity } from '../entities/app-store-installation.entity';
import type { AppStoreOperationEntity } from '../entities/app-store-operation.entity';
import type { AppInstallationFailure, AppInstallationFailureEmail } from '../types/app-store-events.types';
import { toFailureEmail } from '../utils/app-store-emails.utils';
import { errorMessage } from '../utils/app-store-errors.utils';

import { AppStoreAccessService } from './app-store-access.service';
import { AppStoreEventsService } from './app-store-events.service';
import { AppStoreCatalogService } from './catalog/app-store-catalog.service';

/** Tells the owner of an application what happened to it, and keeps it in the audit trail. Nothing here may fail a change. */
@Injectable()
export class AppStoreReportsService {
  private readonly logger = new Logger(AppStoreReportsService.name);

  constructor(
    private readonly access: AppStoreAccessService,
    private readonly catalog: AppStoreCatalogService,
    private readonly events: AppStoreEventsService,
    @Inject(AUDIT_LOG) private readonly auditLog: AuditLogApi,
    @Inject(EVENTS) private readonly hostEvents: EventsApi,
  ) {}

  /** With an email to the owner. */
  async failed(
    installation: AppStoreInstallationEntity,
    failure: AppInstallationFailure,
    email: AppInstallationFailureEmail = {},
  ): Promise<void> {
    this.events.installation(
      'app_installation.failed',
      installation,
      failure,
      await this.emailDetails(installation, failure.operation, email),
    );
  }

  async audit(
    installation: AppStoreInstallationEntity,
    operation: Pick<AppStoreOperationEntity, 'kind' | 'actorUserId' | 'asAdmin'>,
    level: 'info' | 'warn',
    error?: string,
  ): Promise<void> {
    const event = {
      subscriptionId: installation.subscriptionId,
      itemId: installation.subscriptionItemId,
      ...(installation.swarmId ? { swarmId: installation.swarmId } : {}),
      addonKey: APP_STORE_MODULE_KEY,
      moduleKey: APP_STORE_MODULE_KEY,
      action: operation.kind,
      resourceType: 'app_installation',
      resourceId: installation.id,
      status: level === 'info' ? 'succeeded' : 'failed',
    };

    try {
      await this.auditLog.log({
        process: `application_store.installation.${operation.kind}`,
        level,
        message: `Application Store: ${operation.kind} ${installation.app} ${installation.version} as ${installation.name}${error ? ` failed: ${error.slice(0, 300)}` : ''}`,
        userId: installation.userId,
        correlationId: `application-store:${installation.id}`,
        context: { ...event, actorUserId: operation.actorUserId, asAdmin: operation.asAdmin },
      });

      // Failures are announced by `app_installation.failed` (one notification, not two).
      if (level === 'info') this.hostEvents.publish('addon.action_performed', event, installation.userId);
    } catch (auditError) {
      this.logger.warn(`Application Store audit failed: ${errorMessage(auditError)}`);
    }
  }

  private async emailDetails(
    installation: AppStoreInstallationEntity,
    operation: string,
    { swarmName, others = [] }: AppInstallationFailureEmail,
  ): Promise<CustomerEventEmailDetails | undefined> {
    try {
      const app = installation.repositoryId
        ? await this.catalog.getApp(installation.repositoryId, installation.app).catch(() => null)
        : null;
      const { subscriptionId, subscriptionItemId } = installation;
      const service =
        subscriptionId && subscriptionItemId
          ? await this.access.assertService(subscriptionId, subscriptionItemId, { asAdmin: true }).catch(() => null)
          : null;

      return toFailureEmail(installation.userId, {
        appTitle: app?.title.en ?? installation.app,
        installationName: [installation, ...others].map(({ name }) => name).join(', '),
        serviceName: service
          ? ((await this.access.serviceFqdn(service.item)) ?? service.item.hostname ?? service.item.id)
          : (swarmName ?? subscriptionItemId ?? ''),
        operation,
        inSwarm: !!installation.swarmId,
      });
    } catch (error) {
      this.logger.warn(`Application Store failure email not sent: ${errorMessage(error)}`);

      return undefined;
    }
  }
}
