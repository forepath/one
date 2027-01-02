import type { AlertMetricCondition, DeclaredAlertRule } from '@forepath/decabill/backend/util-contributor-host';

/** Customers and staff of the tests. */
export const ALICE = { userId: 'alice' };
export const BOB = { userId: 'bob' };
export const ADMIN = { asAdmin: true, actorUserId: 'staff' };
export const NOW = new Date();
export const later = (minutes: number): Date => new Date(NOW.getTime() + minutes * 60_000);
export const condition: AlertMetricCondition = {
  type: 'metric',
  dataset: { kind: 'signal', signal: 'cpu_percent' },
  aggregation: 'last',
  windowMinutes: 15,
  comparator: 'gt',
  threshold: 90,
  forMinutes: 0,
  noData: 'ignore',
};
export const ruleInput = (
  over: object = {},
): { name: string; severity: 'warning'; condition: Record<string, unknown> } => ({
  name: 'CPU',
  severity: 'warning',
  condition: condition as unknown as Record<string, unknown>,
  ...over,
});
export const DECLARED: DeclaredAlertRule = {
  key: 'cpu-high',
  name: { en: 'High CPU', de: 'Hohe CPU' },
  severity: 'warning',
  condition,
};
export const NOTICE: DeclaredAlertRule = {
  key: 'down',
  name: { en: 'Down', de: 'Aus' },
  severity: 'danger',
  condition: { type: 'notice', code: 'example.down' },
};
