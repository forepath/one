import { ALERT_SEVERITIES, type AlertSeverity } from '@forepath/decabill/backend/util-contributor-host';
import { IsBoolean, IsIn, IsInt, IsISO8601, IsNumber, IsObject, IsOptional, IsString, IsUUID } from 'class-validator';

import { ALERT_END_REASONS } from '../constants/alert-manager.constants';
import type { AlertEndReason } from '../types/alert-manager.types';

/** Names, numbers and ids only. Never the address of a channel. */
export class AlertTriggeredPayload {
  @IsUUID()
  alertId!: string;

  @IsOptional()
  @IsUUID()
  ruleId!: string | null;

  @IsString()
  ruleName!: string;

  /** German name of predefined rules. */
  @IsOptional()
  @IsString()
  ruleNameDe!: string | null;

  @IsIn(ALERT_SEVERITIES)
  severity!: AlertSeverity;

  @IsUUID()
  subscriptionId!: string;

  @IsUUID()
  itemId!: string;

  @IsString()
  serviceName!: string;

  @IsOptional()
  @IsNumber()
  value!: number | null;

  @IsOptional()
  @IsNumber()
  threshold!: number | null;

  @IsOptional()
  @IsString()
  unit!: string | null;

  @IsISO8601()
  startedAt!: string;

  /** The notice of an add-on that the alert follows. It already shows in the consoles. */
  @IsOptional()
  @IsString()
  noticeCode!: string | null;
}

export class AlertResolvedPayload extends AlertTriggeredPayload {
  @IsOptional()
  @IsIn(ALERT_END_REASONS)
  reason!: AlertEndReason | null;

  @IsOptional()
  @IsISO8601()
  resolvedAt!: string | null;
}

/** Only for the email to a channel, no webhook gets it. */
export class AlertChannelMessagePayload {
  @IsString()
  title!: string;

  @IsObject({ each: true })
  facts!: Array<{ label: string; value: string }>;

  @IsBoolean()
  isTest!: boolean;

  @IsBoolean()
  isResolved!: boolean;
}

/** Only for the email with the code, no webhook gets it. */
export class AlertChannelCodePayload {
  @IsInt()
  minutes!: number;
}
