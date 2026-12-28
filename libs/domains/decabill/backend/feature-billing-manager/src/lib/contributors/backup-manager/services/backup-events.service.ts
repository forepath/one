import { Injectable, Logger } from '@nestjs/common';

import { BillingEmailPublisher } from '../../../email/billing-email.publisher';
import type { BillingNotificationEventType } from '../../../notifications/billing-notification.events';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import { BillingAuditLogService } from '../../../services/billing-audit-log.service';
import { BACKUP_ADDON_KEY, BACKUP_MODULE_KEY } from '../constants/backup-manager.constants';
import type { BackupPlanEntity } from '../entities/backup-plan.entity';
import type { BackupRestoreEntity } from '../entities/backup-restore.entity';
import type { BackupRunEntity } from '../entities/backup-run.entity';

import type { BackupActor } from './backup-access.service';

type BackupEventType = Extract<
  BillingNotificationEventType,
  `backup.${string}` | `backup_restore.${string}` | `backup_target.${string}`
>;

/** Webhooks, live notifications, emails and the audit trail of the add-on (ids, names, sizes and codes only). */
@Injectable()
export class BackupEventsService {
  private readonly logger = new Logger(BackupEventsService.name);

  constructor(
    private readonly publisher: BillingNotificationPublisher,
    private readonly emails: BillingEmailPublisher,
    private readonly auditLog: BillingAuditLogService,
  ) {}

  async runFinished(run: BackupRunEntity, targetName: string | null): Promise<void> {
    const failed = run.status === 'failed';

    this.emit(failed ? 'backup.failed' : 'backup.completed', run.userId, {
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
    });

    // Safety backups belong to a restore, which reports its own result.
    if (failed && run.kind === 'backup') {
      await this.guard('backup.failed email', () =>
        this.emails.publishBackupProblem('backup.failed', run.userId, {
          serviceName: run.serviceName,
          planName: run.planName ?? '',
          errorCode: run.error,
        }),
      );
    }
  }

  async overdue(plan: BackupPlanEntity, serviceName: string, lastSuccessAt: Date | null): Promise<void> {
    this.emit('backup.overdue', plan.userId, {
      subscriptionId: plan.subscriptionId,
      itemId: plan.subscriptionItemId,
      serviceName,
      planId: plan.id,
      planName: plan.name,
      lastSuccessAt: lastSuccessAt?.toISOString() ?? null,
    });
    await this.guard('backup.overdue email', () =>
      this.emails.publishBackupProblem('backup.overdue', plan.userId, {
        serviceName,
        planName: plan.name,
        errorCode: null,
        lastSuccessAt,
      }),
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

  /** Audit entry plus the generic `addon.action_performed` webhook. Never pass secrets in `context`. */
  async record(
    ownerUserId: string,
    actor: BackupActor,
    action: {
      resourceType: 'target' | 'plan' | 'backup' | 'restore' | 'recovery_kit';
      action: string;
      resourceId: string;
      subscriptionId?: string;
      itemId?: string;
      context?: Record<string, unknown>;
    },
  ): Promise<void> {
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
    this.publisher.publish('addon.action_performed', event, ownerUserId);
  }

  private emit(type: BackupEventType, userId: string, data: Record<string, unknown>): void {
    try {
      this.publisher.publish(type, data, userId);
    } catch (error) {
      this.logger.warn(`Publishing ${type} failed: ${(error as Error).message}`);
    }
  }

  private async guard(what: string, run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (error) {
      this.logger.warn(`${what} not sent: ${(error as Error).message}`);
    }
  }
}
