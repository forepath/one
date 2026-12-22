import { IN_APP_NOTIFICATION_MAX_BULK_IDS, IN_APP_NOTIFICATION_PAGE_SIZE } from '@forepath/shared/backend';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsISO8601, IsOptional, IsUUID, Max, Min } from 'class-validator';

/** Query of `GET /in-app-notifications` (newest first; `before` = `nextBefore` of the previous page). */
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

/** Body of `POST /in-app-notifications/read`: the given notifications, or all with `all: true`. */
export class MarkInAppNotificationsReadDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(IN_APP_NOTIFICATION_MAX_BULK_IDS)
  @IsUUID('all', { each: true })
  ids?: string[];

  @IsOptional()
  @IsBoolean()
  all?: boolean;
}
