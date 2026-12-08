import type { DeliveryAddressSnapshot } from '../constants/shop.constants';
import type { DeliveryAddressResponseDto } from '../dto/delivery-address.dto';
import type { CustomerDeliveryAddressEntity } from '../entities/customer-delivery-address.entity';

export function mapDeliveryAddress(row: CustomerDeliveryAddressEntity): DeliveryAddressResponseDto {
  return {
    id: row.id,
    label: row.label ?? null,
    recipientName: row.recipientName,
    company: row.company ?? null,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2 ?? null,
    postalCode: row.postalCode,
    city: row.city,
    state: row.state ?? null,
    country: row.country,
    phone: row.phone ?? null,
    isDefault: row.isDefault,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function toDeliveryAddressSnapshot(
  row: Pick<
    CustomerDeliveryAddressEntity,
    | 'recipientName'
    | 'company'
    | 'addressLine1'
    | 'addressLine2'
    | 'postalCode'
    | 'city'
    | 'state'
    | 'country'
    | 'phone'
  >,
): DeliveryAddressSnapshot {
  return {
    recipientName: row.recipientName,
    company: row.company ?? null,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2 ?? null,
    postalCode: row.postalCode,
    city: row.city,
    state: row.state ?? null,
    country: row.country,
    phone: row.phone ?? null,
  };
}

/** Single-line rendering for labels, documents and audit messages. */
export function formatDeliveryAddress(address: DeliveryAddressSnapshot | null | undefined): string {
  if (!address) {
    return '';
  }

  return [
    address.company,
    address.recipientName,
    address.addressLine1,
    address.addressLine2,
    `${address.postalCode} ${address.city}`.trim(),
    address.state,
    address.country,
  ]
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .join(', ');
}
