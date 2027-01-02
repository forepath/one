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

export class CreateWebhookEndpointDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @IsUrl(WEBHOOK_ENDPOINT_URL_OPTIONS)
  url!: string;

  @IsEnum(WebhookHttpMethod)
  httpMethod!: WebhookHttpMethod;

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  subscribedEvents!: string[];

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsEnum(WebhookAuthType)
  authType!: WebhookAuthType;

  @ValidateIf((dto: CreateWebhookEndpointDto) => dto.authType === WebhookAuthType.CUSTOM_HEADER)
  @IsString()
  @IsNotEmpty()
  authHeaderName?: string;

  @ValidateIf((dto: CreateWebhookEndpointDto) => WEBHOOK_AUTH_WITH_VALUE.includes(dto.authType))
  @IsString()
  @IsNotEmpty()
  authValue?: string;

  @IsOptional()
  @IsUUID('4')
  clientId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  deliveryLogRetentionDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  deliveryLogMaxEntries?: number;
}
