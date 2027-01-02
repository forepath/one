import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { InventoryEventType } from './inventory-events.types';

@Injectable()
export class InventoryEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: InventoryEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }

  publishWarehouse(
    type: 'warehouse.created' | 'warehouse.updated' | 'warehouse.deleted',
    warehouse: { id: string; code: string; isActive?: boolean | null },
  ): void {
    this.events.publish(type, { id: warehouse.id, code: warehouse.code, isActive: warehouse.isActive ?? null });
  }

  publishWarehouseCompartment(
    type: 'warehouse.compartment.created' | 'warehouse.compartment.updated' | 'warehouse.compartment.deleted',
    compartment: { id: string; code: string; warehouseId: string; isActive?: boolean | null },
  ): void {
    this.events.publish(type, {
      id: compartment.id,
      code: compartment.code,
      warehouseId: compartment.warehouseId,
      isActive: compartment.isActive ?? null,
    });
  }
}
