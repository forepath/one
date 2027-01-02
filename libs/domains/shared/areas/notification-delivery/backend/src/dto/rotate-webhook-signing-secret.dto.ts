import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

import { WEBHOOK_SIGNING_SECRET_ROTATION_MAX_OVERLAP_HOURS } from '../constants/notification-delivery.constants';

export class RotateWebhookSigningSecretDto {
  /**
   * Hours during which deliveries carry a signature with the previous secret as well (default 24). `0` revokes the
   * previous secret immediately (for example after a leak).
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(WEBHOOK_SIGNING_SECRET_ROTATION_MAX_OVERLAP_HOURS)
  overlapHours?: number;
}
