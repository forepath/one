import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { socketBroadcastRooms } from '@forepath/identity/backend';
import { Injectable, Logger } from '@nestjs/common';
import type { Server } from 'socket.io';

export interface CartUpdatedPayload {
  revision: number;
  count: number;
}

/**
 * Pushes `cartUpdated` ({ revision, count }, nothing else) to every billing socket of the cart's owner, so the top
 * bar counter and an open cart stay in sync across tabs and devices. The billing status gateway attaches the server
 * and joins sockets to their user room on `subscribeCart`.
 */
@Injectable()
export class CartRealtimeService {
  private readonly logger = new Logger(CartRealtimeService.name);
  private server: Server | null = null;

  /** Room of one customer in one tenant (tenant included: user ids are per tenant). */
  static userRoom(tenantId: string, userId: string): string {
    return `cart:${tenantId}:${userId}`;
  }

  attachServer(server: Server): void {
    this.server = server;
  }

  /** Never throws: live updates are best effort (clients also reload on focus). */
  emitCartUpdated(userId: string, payload: CartUpdatedPayload): void {
    if (!this.server) {
      return;
    }

    try {
      const room = CartRealtimeService.userRoom(getRequiredTenantId(), userId);

      this.server.to(socketBroadcastRooms(room, 'cartUpdated')).emit('cartUpdated', payload);
    } catch (error) {
      this.logger.warn(`Emitting cartUpdated failed: ${(error as Error).message}`);
    }
  }
}
