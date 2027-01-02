import {
  AUDIT_LOG,
  type AuditLogApi,
  CUSTOMER_LANGUAGES,
  type CustomerEventEmailDetails,
  type CustomerLanguagesApi,
  EVENTS,
  type EventsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { BACKUP_MODULE_KEY, BACKUP_ADDON_KEY } from '../constants/backup-manager.constants';
import type { BackupPlanEntity } from '../entities/backup-plan.entity';
import type { BackupRestoreEntity } from '../entities/backup-restore.entity';
import type { BackupRunEntity } from '../entities/backup-run.entity';
import type { BackupActor, BackupAuditAction } from '../types/backup-access.types';
import { backupErrorLabel } from '../utils/backup-error-labels.utils';
import { errorMessage } from '../utils/backup-errors.utils';

/** Webhooks, live notifications, emails and the audit trail of the add-on (ids, names, sizes and codes only). */
@Injectable()
export class BackupEventsService {
  private readonly logger = new Logger(BackupEventsService.name);

  constructor(
    @Inject(EVENTS) private readonly events: EventsApi,
    @Inject(AUDIT_LOG) private readonly auditLog: AuditLogApi,
    @Inject(CUSTOMER_LANGUAGES) private readonly languages: CustomerLanguagesApi,
  ) {}

  async runFinished(run: BackupRunEntity, targetName: string | null): Promise<void> {
    const failed = run.status === 'failed';
    // Safety backups belong to a restore, which reports its own result.
    const email = failed && run.kind === 'backup' ? await this.failedEmail(run) : undefined;

    this.emit(
      failed ? 'backup.failed' : 'backup.completed',
      run.userId,
      {
        backupId: run.id,
        subscriptionId: run.subscriptionId,
        itemId: run.subscriptionItemId,
        serviceName: run.serviceName,
        planId: run.planId,
        planName: run.planName,
        targetName,
        kind: run.kind,
        mode: run.mode,
        status: run.status,
        bytesTotal: run.bytesTotal === null ? null : Number(run.bytesTotal),
        bytesAdded: run.bytesAdded === null ? null : Number(run.bytesAdded),
        errorCode: run.error,
      },
      email,
    );
  }

  reportOverdue(plan: BackupPlanEntity, serviceName: string, lastSuccessAt: Date | null): void {
    this.emit(
      'backup.overdue',
      plan.userId,
      {
        subscriptionId: plan.subscriptionId,
        itemId: plan.subscriptionItemId,
        serviceName,
        planId: plan.id,
        planName: plan.name,
        lastSuccessAt: lastSuccessAt?.toISOString() ?? null,
      },
      {
        userId: plan.userId,
        context: { serviceName, planName: plan.name, ...(lastSuccessAt ? { lastSuccessAt } : {}) },
      },
    );
  }

  restoreFinished(restore: BackupRestoreEntity): void {
    this.emit(restore.status === 'failed' ? 'backup_restore.failed' : 'backup_restore.completed', restore.userId, {
      restoreId: restore.id,
      backupId: restore.runId,
      subscriptionId: restore.subscriptionId,
      itemId: restore.subscriptionItemId,
      serviceName: restore.serviceName,
      scope: restore.selection.scope,
      status: restore.status,
      errorCode: restore.error,
    });
  }

  targetMissing(userId: string, service: { subscriptionId: string; itemId: string; serviceName: string }): void {
    this.emit('backup_target.missing', userId, { ...service });
  }

  /** Audit entry plus the generic `addon.action_performed` webhook. */
  async record(ownerUserId: string, actor: BackupActor, action: BackupAuditAction): Promise<void> {
    const event = {
      ...(action.subscriptionId ? { subscriptionId: action.subscriptionId } : {}),
      ...(action.itemId ? { itemId: action.itemId } : {}),
      addonKey: BACKUP_ADDON_KEY,
      moduleKey: BACKUP_MODULE_KEY,
      action: action.action,
      resourceType: action.resourceType,
      resourceId: action.resourceId,
    };

    await this.auditLog.log({
      process: `backups.${action.resourceType}.${action.action}`,
      level: 'info',
      message: `Backups: ${action.action} ${action.resourceType} ${action.resourceId}`,
      userId: ownerUserId,
      correlationId: `backups:${action.itemId ?? action.resourceId}`,
      context: {
        ...event,
        ...(action.context ?? {}),
        actorUserId: actor.actorUserId ?? actor.userId ?? null,
        asAdmin: actor.asAdmin === true,
      },
    });
    this.events.publish('addon.action_performed', event, ownerUserId);
  }

  /** The reason is written in the language of the customer. Without it the event is still sent. */
  private async failedEmail(run: BackupRunEntity): Promise<CustomerEventEmailDetails | undefined> {
    try {
      const reason = run.error ? backupErrorLabel(run.error, await this.languages.getLanguage(run.userId)) : null;

      return {
        userId: run.userId,
        context: { serviceName: run.serviceName, planName: run.planName ?? '', ...(reason ? { reason } : {}) },
      };
    } catch (error) {
      this.logger.warn(`backup.failed email not sent: ${errorMessage(error)}`);

      return undefined;
    }
  }

  private emit(type: string, userId: string, data: Record<string, unknown>, email?: CustomerEventEmailDetails): void {
    try {
      this.events.publish(type, data, userId, email);
    } catch (error) {
      this.logger.warn(`Publishing ${type} failed: ${errorMessage(error)}`);
    }
  }
}
