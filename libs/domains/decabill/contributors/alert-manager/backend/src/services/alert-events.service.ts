import { AUDIT_LOG, type AuditLogApi, EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  ALERT_ADDON_KEY,
  ALERT_EVENT_RESOLVED,
  ALERT_EVENT_TRIGGERED,
  ALERT_MODULE_KEY,
} from '../constants/alert-manager.constants';
import type { AlertIncidentEntity } from '../entities/alert-incident.entity';
import type { AlertActor } from '../types/alert-access.types';

/** Webhooks, live notifications and the audit trail of the add-on (ids, names, numbers and codes only). */
@Injectable()
export class AlertEventsService {
  private readonly logger = new Logger(AlertEventsService.name);

  constructor(
    @Inject(EVENTS) private readonly events: EventsApi,
    @Inject(AUDIT_LOG) private readonly auditLog: AuditLogApi,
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
    this.events.publish('addon.action_performed', event, ownerUserId);
  }

  private emit(type: string, incident: AlertIncidentEntity, extra: Record<string, unknown>): void {
    try {
      this.events.publish(
        type,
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
