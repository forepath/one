import type { ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';

import {
  ALERT_PROVIDER_INTERVAL_MS,
  ALERT_PROVIDER_MAX_BACKOFF_MS,
  ALERT_WRITE_INTERVAL_MS,
} from '../constants/alert-manager.constants';
import type { AlertRuleEntity } from '../entities/alert-rule.entity';

/** Every five minutes; a source that does not answer twice as late each time. */
export function isAlertSourceDue(rule: AlertRuleEntity, now: Date): boolean {
  const failures = Math.min(rule.sourceFailures ?? 0, 10);
  const backoff = Math.min(ALERT_PROVIDER_INTERVAL_MS * 2 ** (failures - 1), ALERT_PROVIDER_MAX_BACKOFF_MS) - 30_000;

  return (
    (!rule.lastEvaluatedAt || now.getTime() - rule.lastEvaluatedAt.getTime() >= ALERT_WRITE_INTERVAL_MS) &&
    (failures === 0 || !rule.sourceFailedAt || now.getTime() - rule.sourceFailedAt.getTime() >= backoff)
  );
}

/** Grants as many requests as the limit says. */
export function requestBudget(limit: number): () => boolean {
  let left = limit;

  return () => left-- > 0;
}

/**
 * Longest-waiting services first, but the customers in turns: the second service of a customer comes after the first one
 * of everybody else. Whatever the number of services, nobody gets more than an equal share while others wait.
 */
export function fairOrder(
  items: readonly ServiceRecord[],
  lastChecks: ReadonlyMap<string, Date | null>,
): ServiceRecord[] {
  const waitingSince = (item: ServiceRecord): number => lastChecks.get(item.id)?.getTime() ?? 0;
  const seen = new Map<string, number>();

  return [...items]
    .sort((a, b) => waitingSince(a) - waitingSince(b))
    .map((item) => {
      const owner = item.subscription?.userId ?? '';
      const turn = seen.get(owner) ?? 0;

      seen.set(owner, turn + 1);

      return { item, turn };
    })
    .sort((a, b) => a.turn - b.turn)
    .map(({ item }) => item);
}
