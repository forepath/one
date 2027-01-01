import { Injectable } from '@nestjs/common';

import type { AlertEndReason, AlertIncidentStatus } from '../constants/alert-manager.constants';
import type { AlertIncidentDto, AlertIncidentListDto } from '../dto/alert-manager.dto';
import type { AlertIncidentEntity } from '../entities/alert-incident.entity';
import type { AlertRuleEntity } from '../entities/alert-rule.entity';
import { AlertDeliveriesRepository, AlertIncidentsRepository } from '../repositories/alert-incidents.repository';
import { AlertRulesRepository } from '../repositories/alert-rules.repository';
import type { AlertNoticeMessage } from '../utils/alert-message.utils';

import { AlertAccessService, type AlertActor } from './alert-access.service';
import { AlertDeliveryService } from './alert-delivery.service';
import { AlertEventsService } from './alert-events.service';

const DEFAULT_PAGE = 25;

/** Alerts from firing to their end: history, messages to the channels and notifications in the console. */
@Injectable()
export class AlertIncidentsService {
  constructor(
    private readonly incidents: AlertIncidentsRepository,
    private readonly messages: AlertDeliveriesRepository,
    private readonly rules: AlertRulesRepository,
    private readonly delivery: AlertDeliveryService,
    private readonly events: AlertEventsService,
    private readonly access: AlertAccessService,
  ) {}

  async list(
    actor: AlertActor,
    query: { userId?: string; itemId?: string; status?: AlertIncidentStatus; limit?: number; offset?: number },
  ): Promise<AlertIncidentListDto> {
    const userId = actor.asAdmin ? query.userId : this.access.ownerOf(actor);
    const { items, total } = await this.incidents.findPage(
      { userId, subscriptionItemId: query.itemId, status: query.status },
      query.limit ?? DEFAULT_PAGE,
      query.offset ?? 0,
    );
    const messages = await this.messages.findByIncidents(items.map((incident) => incident.id));

    return {
      total,
      items: items.map((incident) => ({
        ...toDto(incident),
        messages: messages
          .filter((message) => message.incidentId === incident.id)
          .map((message) => ({
            channelId: message.channelId,
            kind: message.kind,
            status: message.status,
            error: message.error ?? null,
            createdAt: message.createdAt.toISOString(),
          })),
      })),
    };
  }

  /** The rule has just turned to firing. Muted rules are only listed in the history. */
  async start(
    rule: AlertRuleEntity,
    reading: { value: number | null; unit: string | null; message?: AlertNoticeMessage },
    serviceName: string,
    now: Date,
  ): Promise<void> {
    const incident = await this.incidents.create({
      userId: rule.userId,
      subscriptionId: rule.subscriptionId,
      subscriptionItemId: rule.subscriptionItemId,
      serviceName,
      ruleId: rule.id,
      ruleName: rule.name,
      ruleNameDe: rule.nameDe,
      severity: rule.severity,
      status: 'firing',
      value: reading.value,
      threshold: rule.condition.type === 'metric' ? rule.condition.threshold : null,
      unit: reading.unit,
      startedAt: now,
      resolvedAt: null,
      endReason: null,
      notifiedAt: null,
    });

    await this.rules.update(rule.id, { incidentId: incident.id });
    rule.incidentId = incident.id;

    if (!isMuted(rule, now)) await this.announce(rule, incident, now, reading.message);
  }

  /** While firing: the first message once a mute is over, and reminders. */
  async keepUp(rule: AlertRuleEntity, now: Date): Promise<void> {
    if (!rule.incidentId || isMuted(rule, now)) return;

    const incident = await this.incidents.findById(rule.incidentId);

    if (!incident || incident.status !== 'firing') return;

    if (!incident.notifiedAt) {
      await this.announce(rule, incident, now);
    } else if (rule.reminderMinutes && now.getTime() - incident.notifiedAt.getTime() >= rule.reminderMinutes * 60_000) {
      await this.incidents.update(incident.id, { notifiedAt: now });
      await this.delivery.queueIncident(incident, 'reminder', rule.channelIds);
    }
  }

  /** Ends the alert of a rule. Channels hear only of recoveries, the console of every end. */
  async end(rule: AlertRuleEntity, reason: AlertEndReason, now: Date): Promise<void> {
    if (!rule.incidentId) return;

    const incident = await this.incidents.findById(rule.incidentId);

    await this.rules.update(rule.id, { incidentId: null });
    rule.incidentId = null;

    if (!incident || !(await this.incidents.end(incident.id, { resolvedAt: now, endReason: reason }))) return;

    Object.assign(incident, { status: 'resolved', resolvedAt: now, endReason: reason });

    // Never announced (muted from start to end): nothing to take back.
    if (!incident.notifiedAt) return;

    this.events.resolved(incident, noticeCodeOf(rule));

    if (reason === 'recovered' && !isMuted(rule, now)) {
      await this.delivery.queueIncident(incident, 'resolved', rule.channelIds);
    }
  }

  private async announce(
    rule: AlertRuleEntity,
    incident: AlertIncidentEntity,
    now: Date,
    message?: AlertNoticeMessage,
  ): Promise<void> {
    await this.incidents.update(incident.id, { notifiedAt: now });
    incident.notifiedAt = now;
    this.events.triggered(incident, noticeCodeOf(rule));
    await this.delivery.queueIncident(incident, 'triggered', rule.channelIds, message);
  }
}

export function isMuted(rule: Pick<AlertRuleEntity, 'mutedUntil'>, now: Date): boolean {
  return !!rule.mutedUntil && rule.mutedUntil.getTime() > now.getTime();
}

function noticeCodeOf(rule: AlertRuleEntity): string | null {
  return rule.condition.type === 'notice' ? rule.condition.code : null;
}

function toDto(incident: AlertIncidentEntity): Omit<AlertIncidentDto, 'messages'> {
  return {
    id: incident.id,
    userId: incident.userId,
    subscriptionId: incident.subscriptionId,
    itemId: incident.subscriptionItemId,
    serviceName: incident.serviceName,
    ruleId: incident.ruleId ?? null,
    ruleName: incident.ruleName,
    ruleNameDe: incident.ruleNameDe ?? null,
    severity: incident.severity,
    status: incident.status,
    value: incident.value ?? null,
    threshold: incident.threshold ?? null,
    unit: incident.unit ?? null,
    startedAt: incident.startedAt.toISOString(),
    resolvedAt: incident.resolvedAt?.toISOString() ?? null,
    endReason: incident.endReason ?? null,
  };
}
