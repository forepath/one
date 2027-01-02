import type { AlertSeverity } from '@forepath/decabill/backend/util-contributor-host';

import type { AlertMessageKind } from './alert-manager.types';

export type AlertLanguage = 'en' | 'de';
/** What an add-on says about its notice. */
export type AlertNoticeMessage = Partial<Record<AlertLanguage, string>>;

/** Everything a message says. Names, numbers and ids only. */
export interface AlertMessage {
  kind: AlertMessageKind;
  incidentId: string | null;
  ruleName: string;
  /** German name of predefined rules. */
  ruleNameDe: string | null;
  severity: AlertSeverity;
  serviceName: string;
  subscriptionId: string | null;
  itemId: string | null;
  value: number | null;
  threshold: number | null;
  unit: string | null;
  startedAt: Date;
  resolvedAt: Date | null;
  message?: AlertNoticeMessage;
}

export interface AlertMessageText {
  title: string;
  facts: Array<{ label: string; value: string }>;
}
