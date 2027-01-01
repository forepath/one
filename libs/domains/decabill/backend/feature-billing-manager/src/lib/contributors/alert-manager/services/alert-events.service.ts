import { Injectable, Logger } from '@nestjs/common';

import type { BillingNotificationEventType } from '../../../notifications/billing-notification.events';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import { BillingAuditLogService } from '../../../services/billing-audit-log.service';
import {
  ALERT_ADDON_KEY,
  ALERT_EVENT_RESOLVED,
  ALERT_EVENT_TRIGGERED,
  ALERT_MODULE_KEY,
} from '../constants/alert-manager.constants';
import type { AlertIncidentEntity } from '../entities/alert-incident.entity';

import type { AlertActor } from './alert-access.service';

/** Webhooks, live notifications and the audit trail of the add-on (ids, names, numbers and codes only). */
@Injectable()
export class AlertEventsService {
  private readonly logger = new Logger(AlertEventsService.name);

  constructor(
    private readonly publisher: BillingNotificationPublisher,
    private readonly auditLog: BillingAuditLogService,
  ) {}

  /** `noticeCode`: the alert follows a notice of an add-on, which already shows in the notification center. */
  triggered(incident: AlertIncidentEntity, noticeCode: string | null): void {
    this.emit(ALERT_EVENT_TRIGGERED, incident, { noticeCode });
  }

  resolved(incident: AlertIncidentEntity, noticeCode: string | null): void {
    this.emit(ALERT_EVENT_RESOLVED, incident, {
      noticeCode,
      reason: incident.endReason,
      resolvedAt: incident.resolvedAt?.toISOString() ?? null,
    });
  }

  /** Audit entry plus the generic `addon.action_performed` webhook. Never pass secrets or addresses in `context`. */
  async record(
    ownerUserId: string,
    actor: AlertActor,
    action: {
      resourceType: 'channel' | 'preset' | 'rule';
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
      addonKey: ALERT_ADDON_KEY,
      moduleKey: ALERT_MODULE_KEY,
      action: action.action,
      resourceType: action.resourceType,
      resourceId: action.resourceId,
    };

    await this.auditLog.log({
      process: `alerts.${action.resourceType}.${action.action}`,
      level: 'info',
      message: `Alerts: ${action.action} ${action.resourceType} ${action.resourceId}`,
      userId: ownerUserId,
      correlationId: `alerts:${action.itemId ?? action.resourceId}`,
      context: {
        ...event,
        ...(action.context ?? {}),
        actorUserId: actor.actorUserId ?? actor.userId ?? null,
        asAdmin: actor.asAdmin === true,
      },
    });
    this.publisher.publish('addon.action_performed', event, ownerUserId);
  }

  private emit(type: string, incident: AlertIncidentEntity, extra: Record<string, unknown>): void {
    try {
      this.publisher.publish(
        type as BillingNotificationEventType,
        {
          alertId: incident.id,
          ruleId: incident.ruleId,
          ruleName: incident.ruleName,
          ruleNameDe: incident.ruleNameDe,
          severity: incident.severity,
          subscriptionId: incident.subscriptionId,
          itemId: incident.subscriptionItemId,
          serviceName: incident.serviceName,
          value: incident.value,
          threshold: incident.threshold,
          unit: incident.unit,
          startedAt: incident.startedAt.toISOString(),
          ...extra,
        },
        incident.userId,
      );
    } catch (error) {
      this.logger.warn(`Publishing ${type} failed: ${(error as Error).message}`);
    }
  }
}
