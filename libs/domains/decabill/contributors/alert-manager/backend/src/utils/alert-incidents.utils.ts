import type { AlertIncidentDto } from '../dto/alert-manager.dto';
import type { AlertIncidentEntity } from '../entities/alert-incident.entity';
import type { AlertRuleEntity } from '../entities/alert-rule.entity';

/** Muted rules are checked, but tell nobody. */
export function isAlertMuted(rule: Pick<AlertRuleEntity, 'mutedUntil'>, now: Date): boolean {
  return !!rule.mutedUntil && rule.mutedUntil.getTime() > now.getTime();
}

/** The notice of an add-on that the rule follows, if it does. */
export function noticeCodeOf(rule: AlertRuleEntity): string | null {
  return rule.condition.type === 'notice' ? rule.condition.code : null;
}

/** An alert of the history, without its messages. */
export function toAlertIncidentDto(incident: AlertIncidentEntity): Omit<AlertIncidentDto, 'messages'> {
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
