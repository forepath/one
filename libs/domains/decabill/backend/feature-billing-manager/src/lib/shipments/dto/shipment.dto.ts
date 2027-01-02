import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import type { DeliveryAddressSnapshot } from '../../shop/constants/shop.constants';
import {
  SHIPMENT_CARRIER_NAME_MAX_LENGTH,
  SHIPMENT_MAX_REQUESTS_PER_CALL,
  SHIPMENT_NOTE_MAX_LENGTH,
  SHIPMENT_STATUSES,
  SHIPMENT_TRACKING_NUMBER_MAX_LENGTH,
  SHIPMENT_TRACKING_NUMBER_PATTERN,
  SHIPMENT_TRACKING_URL_MAX_LENGTH,
  type ShipmentStatus,
} from '../constants/shipment.constants';

const trimToNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') {
    return value;
  }

  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : null;
};

/** Delivery service data of a shipment; `null` clears a field, an omitted field stays as it is. */
export class ShipmentCarrierDataDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(24)
  carrier?: string | null;

  /** Name of the delivery service when `carrier` is `other`. */
  @IsOptional()
  @Transform(trimToNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(SHIPMENT_CARRIER_NAME_MAX_LENGTH)
  carrierName?: string | null;

  @IsOptional()
  @Transform(trimToNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(SHIPMENT_TRACKING_NUMBER_MAX_LENGTH)
  @Matches(SHIPMENT_TRACKING_NUMBER_PATTERN, {
    message: 'The tracking number may contain letters, digits, spaces, dashes and underscores',
  })
  trackingNumber?: string | null;

  /** Tracking link for `other` carriers (https only; known carriers get theirs computed). */
  @IsOptional()
  @Transform(trimToNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(SHIPMENT_TRACKING_URL_MAX_LENGTH)
  @IsUrl({ protocols: ['https'], require_protocol: true }, { message: 'The tracking URL must be an https link' })
  trackingUrl?: string | null;

  /** Internal note (never shown to the customer). */
  @IsOptional()
  @Transform(trimToNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(SHIPMENT_NOTE_MAX_LENGTH)
  note?: string | null;
}

export class CreateShipmentDto extends ShipmentCarrierDataDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'At least one request is required' })
  @ArrayMaxSize(SHIPMENT_MAX_REQUESTS_PER_CALL)
  @IsUUID('4', { each: true })
  requestIds!: string[];
}

export class AddShipmentRequestsDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'At least one request is required' })
  @ArrayMaxSize(SHIPMENT_MAX_REQUESTS_PER_CALL)
  @IsUUID('4', { each: true })
  requestIds!: string[];
}

/** Listing query: validated so a repeated parameter (an array) is rejected instead of being used as text. */
export class ListShipmentsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  offset?: number;

  @IsOptional()
  @IsIn(SHIPMENT_STATUSES)
  status?: ShipmentStatus;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  /** Only the shipments of this customer (user id). */
  @IsOptional()
  @IsUUID('4')
  userId?: string;
}

/** Customer listing (own dispatched shipments only). */
export class ListOwnShipmentsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  offset?: number;
}

export interface ShipmentItemResponseDto {
  requestId: string;
  articleId: string;
  articleNumber: string;
  name: string;
  unit: string;
  quantity: number;
  kind: string;
  sourceLabel: string;
  articleOrderId: string | null;
  subscriptionId: string | null;
}

/** Actual carrier cost of a shipment (any status; empty amount clears it). */
export class ShipmentCarrierCostDto {
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 4 })
  @Min(0)
  @Max(1_000_000)
  carrierCostNet?: number | null;

  @IsOptional()
  @IsKnownCurrency()
  carrierCostCurrency?: string | null;

  @IsOptional()
  @IsUUID('4')
  carrierCostCenterId?: string | null;
}

export interface ShipmentResponseDto {
  id: string;
  shipmentNumber: string;
  status: ShipmentStatus;
  userId: string;
  /** Administrators only (null for customers). */
  customerEmail: string | null;
  deliveryAddress: DeliveryAddressSnapshot;
  carrier: string | null;
  carrierName: string | null;
  /** Display name of the delivery service. */
  carrierLabel: string | null;
  trackingNumber: string | null;
  /** Carrier tracking page (computed for known carriers, stored for `other`). */
  trackingUrl: string | null;
  /** Internal note: administrators only (null for customers). */
  note: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  /** Administrators only (null for customers): what the carrier charged (net) and its cost center. */
  carrierCostNet: number | null;
  carrierCostCurrency: string | null;
  carrierCostCenterId: string | null;
  createdAt: string;
  updatedAt: string;
  items: ShipmentItemResponseDto[];
}

export interface ShipmentsPageDto {
  items: ShipmentResponseDto[];
  total: number;
}

export interface ShipmentsSummaryDto {
  open: number;
  shipped: number;
  delivered: number;
  /** Goods orders not dispatched yet (awaiting confirmation, backordered or confirmed). */
  toShip: number;
  /** Deliveries still to arrive: goods orders not dispatched yet plus dispatched shipments not delivered yet. */
  awaitingDelivery: number;
}

/** A delivery service to choose from. */
export class ShipmentCarrierDto {
  code!: string;
  label!: string;
}
