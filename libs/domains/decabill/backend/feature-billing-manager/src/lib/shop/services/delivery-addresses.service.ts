import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { Inject, BadRequestException, Injectable } from '@nestjs/common';

import { DELIVERY_ADDRESSES_MAX_PER_USER, type DeliveryAddressSnapshot } from '../constants/shop.constants';
import type {
  DeliveryAddressDto,
  DeliveryAddressesResponseDto,
  DeliveryAddressResponseDto,
} from '../dto/delivery-address.dto';
import { CustomerDeliveryAddressesRepository } from '../repositories/customer-delivery-addresses.repository';
import { mapDeliveryAddress, toDeliveryAddressSnapshot } from '../utils/delivery-address.util';

/** Message clients can rely on when an order needs a delivery address and none is set. */
export const DELIVERY_ADDRESS_REQUIRED_MESSAGE = 'A default delivery address is required to order goods';

/**
 * Saved delivery addresses of the calling customer. Exactly one address is the default once any exist; orders that
 * ship goods snapshot the chosen (or default) address.
 */
@Injectable()
export class DeliveryAddressesService {
  constructor(
    private readonly repository: CustomerDeliveryAddressesRepository,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  async list(userId: string): Promise<DeliveryAddressesResponseDto> {
    const rows = await this.repository.findAllByUser(userId);

    return { items: rows.map(mapDeliveryAddress), isComplete: rows.some((row) => row.isDefault) };
  }

  async isComplete(userId: string): Promise<boolean> {
    return (await this.repository.findDefault(userId)) !== null;
  }

  async create(userId: string, dto: DeliveryAddressDto): Promise<DeliveryAddressResponseDto> {
    if ((await this.repository.countByUser(userId)) >= DELIVERY_ADDRESSES_MAX_PER_USER) {
      throw new BadRequestException(`At most ${DELIVERY_ADDRESSES_MAX_PER_USER} delivery addresses can be saved`);
    }

    const saved = await this.repository.transaction(async (manager) => {
      const hasDefault = (await this.repository.findDefault(userId)) !== null;
      const makeDefault = dto.isDefault === true || !hasDefault;

      if (makeDefault) {
        await this.repository.clearDefault(manager, userId);
      }

      return await this.repository.save(manager, { ...normalize(dto), userId, isDefault: makeDefault });
    });

    await this.audit(userId, 'created', saved.id);

    return mapDeliveryAddress(saved);
  }

  async update(userId: string, id: string, dto: DeliveryAddressDto): Promise<DeliveryAddressResponseDto> {
    const existing = await this.repository.findOwnedOrThrow(userId, id);
    // The default can only move to another address (never cleared to "no default" while addresses exist).
    const makeDefault = existing.isDefault || dto.isDefault === true;
    const saved = await this.repository.transaction(async (manager) => {
      if (makeDefault) {
        await this.repository.clearDefault(manager, userId, id);
      }

      return await this.repository.save(manager, { ...existing, ...normalize(dto), isDefault: makeDefault });
    });

    await this.audit(userId, 'updated', id);

    return mapDeliveryAddress(saved);
  }

  async setDefault(userId: string, id: string): Promise<DeliveryAddressResponseDto> {
    const existing = await this.repository.findOwnedOrThrow(userId, id);
    const saved = await this.repository.transaction(async (manager) => {
      await this.repository.clearDefault(manager, userId, id);

      return await this.repository.save(manager, { ...existing, isDefault: true });
    });

    await this.audit(userId, 'default_changed', id);

    return mapDeliveryAddress(saved);
  }

  /** Deleting the default promotes the oldest remaining address. Orders keep their snapshots. */
  async delete(userId: string, id: string): Promise<void> {
    const existing = await this.repository.findOwnedOrThrow(userId, id);

    await this.repository.transaction(async (manager) => {
      await this.repository.delete(manager, id);

      if (existing.isDefault) {
        const next = await this.repository.findOldest(manager, userId);

        if (next) {
          await this.repository.save(manager, { ...next, isDefault: true });
        }
      }
    });

    await this.audit(userId, 'deleted', id);
  }

  /**
   * Address an order ships to: the given saved address of the customer, else the default.
   *
   * @throws BadRequestException when the customer has no (matching) delivery address.
   */
  async resolveForOrder(userId: string, addressId?: string | null): Promise<DeliveryAddressSnapshot> {
    const row = addressId
      ? await this.repository.findOwnedOrThrow(userId, addressId).catch(() => null)
      : await this.repository.findDefault(userId);

    if (!row) {
      throw new BadRequestException(addressId ? 'Delivery address not found' : DELIVERY_ADDRESS_REQUIRED_MESSAGE);
    }

    return toDeliveryAddressSnapshot(row);
  }

  /** Default address snapshot or null (admin-driven flows such as offers must not fail without one). */
  async defaultSnapshot(userId: string): Promise<DeliveryAddressSnapshot | null> {
    const row = await this.repository.findDefault(userId);

    return row ? toDeliveryAddressSnapshot(row) : null;
  }

  private async audit(userId: string, action: string, addressId: string): Promise<void> {
    await this.auditLog.log({
      process: `customer.delivery_address.${action}`,
      level: 'info',
      message: `Delivery address ${action.replace('_', ' ')}`,
      userId,
      context: { addressId },
    });
  }
}

function normalize(dto: DeliveryAddressDto) {
  const optional = (value: string | null | undefined) => {
    const trimmed = value?.trim();

    return trimmed ? trimmed : null;
  };

  return {
    label: optional(dto.label),
    recipientName: dto.recipientName.trim(),
    company: optional(dto.company),
    addressLine1: dto.addressLine1.trim(),
    addressLine2: optional(dto.addressLine2),
    postalCode: dto.postalCode.trim(),
    city: dto.city.trim(),
    state: optional(dto.state),
    country: dto.country.trim().toUpperCase(),
    phone: optional(dto.phone),
  };
}
