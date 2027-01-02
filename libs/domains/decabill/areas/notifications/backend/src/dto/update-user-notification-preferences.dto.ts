import { IsBoolean, IsOptional } from 'class-validator';

/** Body of `PATCH /notification-preferences` (omitted fields stay unchanged). */
export class UpdateUserNotificationPreferencesDto {
  /** Receive live notifications about customers' services, payments and documents (admins and managers). */
  @IsOptional()
  @IsBoolean()
  customerEvents?: boolean;
}
