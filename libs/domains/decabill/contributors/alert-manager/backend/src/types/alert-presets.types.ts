import type { AlertCondition, AlertSeverity } from '@forepath/decabill/backend/util-contributor-host';

/** Rule of a preset. The id is stable, so services recognise a changed rule. */
export interface AlertPresetRule {
  id: string;
  name: string;
  severity: AlertSeverity;
  condition: AlertCondition;
  enabled: boolean;
  reminderMinutes: number | null;
  /** Null: the default channel of the customer. */
  channelIds: string[] | null;
}
