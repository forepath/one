import type { AlertMetricCondition, DeclaredAlertRule } from '@forepath/decabill/backend/util-contributor-host';

import type { AlertRuleState } from './alert-manager.types';

/** `[unix milliseconds, value]`, ascending. */
export type AlertPoints = Array<[number, number]>;

export interface AlertStateInput {
  state: AlertRuleState;
  pendingSince: Date | null;
}

export interface AlertStateResult extends AlertStateInput {
  transition: 'fire' | 'resolve' | null;
}

/** Predefined rule of a module that is active on the service. */
export interface AvailableDeclaredRule {
  originKey: string;
  /** Name of the add-on or provider. */
  originName: string;
  rule: DeclaredAlertRule;
}

export interface AlertRuleQuery {
  id: string;
  condition: AlertMetricCondition;
  /** Whether values that are not stored may be read for this rule now (provider API, usage meters). */
  remoteDue: boolean;
  /** Last answer or failure of the source (ms), 0 when it was never asked. */
  waitingSince?: number;
}

/**
 * The state stays as it is with `deferred` (not asked: not due, or no request left) and with `failed` (asked, but the
 * source did not answer).
 */
export type AlertRuleReading = { value: number | null; unit: string | null } | 'deferred' | 'failed';
