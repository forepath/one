import { WEBHOOK_AUTH_WITH_VALUE, WebhookAuthType, WebhookHttpMethod } from '@forepath/notification-delivery-api';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import { WEBHOOK_ENDPOINT_URL_OPTIONS } from '../constants/webhook.constants';

export class UpdateWebhookEndpointDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsUrl(WEBHOOK_ENDPOINT_URL_OPTIONS)
  url?: string;

  @IsOptional()
  @IsEnum(WebhookHttpMethod)
  httpMethod?: WebhookHttpMethod;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  subscribedEvents?: string[];

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsEnum(WebhookAuthType)
  authType?: WebhookAuthType;

  @ValidateIf((dto: UpdateWebhookEndpointDto) => dto.authType === WebhookAuthType.CUSTOM_HEADER)
  @IsString()
  @IsNotEmpty()
  authHeaderName?: string;

  @ValidateIf(
    (dto: UpdateWebhookEndpointDto) => dto.authType !== undefined && WEBHOOK_AUTH_WITH_VALUE.includes(dto.authType),
  )
  @IsString()
  @IsNotEmpty()
  authValue?: string;

  @IsOptional()
  @IsUUID('4')
  clientId?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  deliveryLogRetentionDays?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  deliveryLogMaxEntries?: number | null;
}
