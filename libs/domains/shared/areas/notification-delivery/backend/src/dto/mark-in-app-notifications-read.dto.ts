import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsUUID } from 'class-validator';

import { IN_APP_NOTIFICATION_MAX_BULK_IDS } from '../constants/in-app-notification.constants';

/** The given notices, or all of them. */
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
