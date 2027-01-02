import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsOptional, Max, Min } from 'class-validator';

import { IN_APP_NOTIFICATION_PAGE_SIZE } from '../constants/in-app-notification.constants';

/** Size of the page, and the time of the last notice on the page before. */
export class ListInAppNotificationsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(IN_APP_NOTIFICATION_PAGE_SIZE.max)
  limit?: number;

  @IsOptional()
  @IsISO8601({ strict: true })
  before?: string;
}
