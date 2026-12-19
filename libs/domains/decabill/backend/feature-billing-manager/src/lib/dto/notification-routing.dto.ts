import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import {
  NOTIFICATION_ROUTE_EMAIL_MAX_LENGTH,
  NOTIFICATION_ROUTE_MAX_CC,
  type NotificationRoute,
  type NotificationRouting,
} from '../constants/notification-routing.constants';

/**
 * One notification route: the recipient and its carbon copies. An empty `email` clears the route; carbon copies
 * need a recipient (checked by the services, after trimming).
 */
export class NotificationRouteDto {
  @IsString({ message: 'Routing email must be a string' })
  @ValidateIf((_, value) => value !== '')
  @IsEmail({}, { message: 'Routing email must be valid' })
  @MaxLength(NOTIFICATION_ROUTE_EMAIL_MAX_LENGTH)
  email!: string;

  @IsOptional()
  @IsArray({ message: 'Carbon copies must be a list' })
  @ArrayMaxSize(NOTIFICATION_ROUTE_MAX_CC, {
    message: `At most ${NOTIFICATION_ROUTE_MAX_CC} carbon-copy addresses per route`,
  })
  @IsEmail({}, { each: true, message: 'Carbon-copy addresses must be valid emails' })
  @MaxLength(NOTIFICATION_ROUTE_EMAIL_MAX_LENGTH, { each: true })
  cc?: string[];
}

/** Routes by notification group (whitelisted keys only; `null` or an empty `email` clears a group). */
export class NotificationRoutingDto {
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NotificationRouteDto)
  invoicing?: NotificationRouteDto | null;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NotificationRouteDto)
  payments?: NotificationRouteDto | null;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NotificationRouteDto)
  sales?: NotificationRouteDto | null;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NotificationRouteDto)
  contracts?: NotificationRouteDto | null;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NotificationRouteDto)
  service?: NotificationRouteDto | null;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NotificationRouteDto)
  documents?: NotificationRouteDto | null;
}

/** Nested `notificationRouting` field of the profile DTOs. */
export function NotificationRoutingField(): PropertyDecorator {
  return (target: object, propertyKey: string | symbol) => {
    IsOptional()(target, propertyKey);
    IsObject()(target, propertyKey);
    ValidateNested()(target, propertyKey);
    Type(() => NotificationRoutingDto)(target, propertyKey);
  };
}

/** Nested `notificationRoute` field (customer references); `null` clears it. */
export function NotificationRouteField(): PropertyDecorator {
  return (target: object, propertyKey: string | symbol) => {
    IsOptional()(target, propertyKey);
    IsObject()(target, propertyKey);
    ValidateNested()(target, propertyKey);
    Type(() => NotificationRouteDto)(target, propertyKey);
  };
}

export type NotificationRoutingResponseDto = NotificationRouting;
export type NotificationRouteResponseDto = NotificationRoute;
