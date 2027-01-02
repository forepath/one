import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { UsersRepository } from '@forepath/identity/backend';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, ConflictException, Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { CostCenterResolverService } from '../../cost-centers/services/cost-center-resolver.service';
import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { InventoryWithdrawalRequestStatus } from '../../inventory/constants/inventory.constants';
import type { InventoryWithdrawalRequestEntity } from '../../inventory/entities/inventory-withdrawal-request.entity';
import { InventoryNumberSequencesRepository } from '../../inventory/repositories/inventory-number-sequences.repository';
import type { BillingNotificationEventType } from '../../notifications/billing-notification.events';
import { toShipmentWebhookPayload } from '../../notifications/billing-notification.payloads';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { ArticleOrdersService } from '../../shop/services/article-orders.service';
import {
  DISPATCHED_SHIPMENT_STATUSES,
  SHIPMENT_NUMBER_PREFIX,
  OTHER_CARRIER,
  ShipmentStatus,
} from '../constants/shipment.constants';
import type {
  ShipmentCarrierCostDto,
  AddShipmentRequestsDto,
  CreateShipmentDto,
  ListOwnShipmentsQueryDto,
  ListShipmentsQueryDto,
  ShipmentCarrierDataDto,
  ShipmentResponseDto,
  ShipmentsPageDto,
  ShipmentsSummaryDto,
} from '../dto/shipment.dto';
import type { ShipmentEntity } from '../entities/shipment.entity';
import { ShipmentsRepository } from '../repositories/shipments.repository';
import { sameDestination } from '../utils/shipment-address.utils';

import { ShipmentCarriersService } from './shipment-carriers.service';

const DEFAULT_PAGE_SIZE = 25;

/**
 * Shipments of withdrawn goods: one customer, one destination, a delivery service and a tracking number. Open
 * shipments collect accepted requests; shipping locks them, tells the customer (e-mail, webhook) and completes article
 * orders whose lines are all dispatched.
 */
@Injectable()
export class ShipmentsService {
  private readonly logger = new Logger(ShipmentsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly shipments: ShipmentsRepository,
    private readonly numberSequences: InventoryNumberSequencesRepository,
    private readonly usersRepository: UsersRepository,
    private readonly notifications: BillingNotificationPublisher,
    private readonly auditLog: BillingAuditLogService,
    private readonly articleOrders: ArticleOrdersService,
    private readonly carriers: ShipmentCarriersService,
    @Optional() private readonly emails?: BillingEmailPublisher,
    @Optional() private readonly costCenters?: CostCenterResolverService,
  ) {}

  // ---- Customer ----

  async listOwn(userId: string, query: ListOwnShipmentsQueryDto): Promise<ShipmentsPageDto> {
    const { items, total } = await this.shipments.findAll(query.limit ?? DEFAULT_PAGE_SIZE, query.offset ?? 0, {
      userId,
      statuses: DISPATCHED_SHIPMENT_STATUSES,
    });

    return { items: await this.toResponses(items, false), total };
  }

  /** Counts of the caller's dispatched shipments (open ones stay hidden: always 0). */
  async summaryOwn(userId: string): Promise<ShipmentsSummaryDto> {
    const [counts, toShip] = await Promise.all([
      this.shipments.countByStatus(userId),
      this.articleOrders.countAwaitingDispatch(userId),
    ]);
    const shipped = counts.get(ShipmentStatus.SHIPPED) ?? 0;

    return {
      open: 0,
      shipped,
      delivered: counts.get(ShipmentStatus.DELIVERED) ?? 0,
      toShip,
      awaitingDelivery: toShip + shipped,
    };
  }

  async getOwn(id: string, userId: string): Promise<ShipmentResponseDto> {
    const shipment = await this.shipments.findByIdOrThrow(id, { userId, statuses: DISPATCHED_SHIPMENT_STATUSES });

    return (await this.toResponses([shipment], false))[0]!;
  }

  // ---- Administration ----

  async list(query: ListShipmentsQueryDto): Promise<ShipmentsPageDto> {
    const { items, total } = await this.shipments.findAll(query.limit ?? DEFAULT_PAGE_SIZE, query.offset ?? 0, {
      status: query.status,
      search: query.search,
      userId: query.userId,
    });

    return { items: await this.toResponses(items, true), total };
  }

  async summary(): Promise<ShipmentsSummaryDto> {
    const [counts, toShip] = await Promise.all([
      this.shipments.countByStatus(),
      this.articleOrders.countAwaitingDispatch(),
    ]);
    const shipped = counts.get(ShipmentStatus.SHIPPED) ?? 0;

    return {
      open: counts.get(ShipmentStatus.OPEN) ?? 0,
      shipped,
      delivered: counts.get(ShipmentStatus.DELIVERED) ?? 0,
      toShip,
      awaitingDelivery: toShip + shipped,
    };
  }

  async get(id: string): Promise<ShipmentResponseDto> {
    return (await this.toResponses([await this.shipments.findByIdOrThrow(id)], true))[0]!;
  }

  /** Open shipments the request may join (same customer and destination). */
  async openForRequest(requestId: string): Promise<ShipmentResponseDto[]> {
    const [request] = await this.shipments.findRequests([requestId]);

    if (!request) {
      throw new BadRequestException('Withdrawal request not found');
    }

    this.assertShippable(request);

    const open = (await this.shipments.findOpenForUser(request.userId!)).filter((shipment) =>
      sameDestination(shipment.deliveryAddress, request.deliveryAddress),
    );

    return await this.toResponses(open, true);
  }

  /** Accepted, unshipped requests that may join the open shipment. */
  async candidates(id: string): Promise<InventoryWithdrawalRequestEntity[]> {
    const shipment = await this.shipments.findByIdOrThrow(id);

    if (shipment.status !== ShipmentStatus.OPEN) {
      return [];
    }

    return (await this.shipments.findShippableRequestsOfUser(shipment.userId)).filter((request) =>
      sameDestination(shipment.deliveryAddress, request.deliveryAddress),
    );
  }

  async create(dto: CreateShipmentDto, adminUserId?: string): Promise<ShipmentResponseDto> {
    const requestIds = uniqueIds(dto.requestIds);
    const data = this.carrierPatch(dto);
    const created = await this.dataSource.transaction(async (manager) => {
      const requests = await this.loadShippable(manager, requestIds);
      const first = requests[0]!;

      this.assertSameDestination(requests, first.userId!, first.deliveryAddress!);

      const { number, numberScope } = await this.numberSequences.nextDocumentNumber(
        SHIPMENT_NUMBER_PREFIX,
        new Date().getFullYear(),
        manager,
      );
      const shipment = await this.shipments.insert(manager, {
        shipmentNumber: number,
        numberScope,
        status: ShipmentStatus.OPEN,
        userId: first.userId!,
        deliveryAddress: first.deliveryAddress!,
        createdByUserId: adminUserId ?? null,
        ...data,
      });

      await this.assign(manager, shipment.id, requestIds);

      return shipment;
    });

    await this.audit('shipment.created', created, adminUserId, `Shipment ${created.shipmentNumber} opened`, {
      requestIds,
    });

    return await this.get(created.id);
  }

  async addRequests(id: string, dto: AddShipmentRequestsDto, adminUserId?: string): Promise<ShipmentResponseDto> {
    const requestIds = uniqueIds(dto.requestIds);
    const shipment = await this.dataSource.transaction(async (manager) => {
      // Locked: shipping waits until the requests are in (and adding fails once it is shipped).
      const locked = await this.shipments.findByIdOrThrow(id, undefined, manager);

      this.assertOpen(locked);

      const requests = await this.loadShippable(manager, requestIds);

      this.assertSameDestination(requests, locked.userId, locked.deliveryAddress);
      await this.assign(manager, locked.id, requestIds);

      return locked;
    });

    await this.audit('shipment.requests_added', shipment, adminUserId, `Articles added to ${shipment.shipmentNumber}`, {
      requestIds,
    });

    return await this.get(id);
  }

  async removeRequest(id: string, requestId: string, adminUserId?: string): Promise<ShipmentResponseDto> {
    const shipment = await this.dataSource.transaction(async (manager) => {
      const locked = await this.shipments.findByIdOrThrow(id, undefined, manager);

      this.assertOpen(locked);

      if ((await this.shipments.releaseRequest(manager, locked.id, requestId)) === 0) {
        throw new BadRequestException('The request is not part of this shipment');
      }

      return locked;
    });

    await this.audit(
      'shipment.request_removed',
      shipment,
      adminUserId,
      `Article removed from ${shipment.shipmentNumber}`,
      { requestId },
    );

    return await this.get(id);
  }

  /** Carrier, tracking and note of an open shipment. */
  async update(id: string, dto: ShipmentCarrierDataDto): Promise<ShipmentResponseDto> {
    // Locked: a concurrent "ship" waits, so a shipped (customer-notified) shipment never changes afterwards.
    await this.dataSource.transaction(async (manager) => {
      const locked = await this.shipments.findByIdOrThrow(id, undefined, manager);

      this.assertOpen(locked);

      const patch = this.carrierPatch(dto, locked.carrier);

      if (Object.keys(patch).length > 0) {
        await this.shipments.update(id, patch, manager);
      }
    });

    return await this.get(id);
  }

  /**
   * What the carrier charged for the shipment (any status, also after shipping): controlling only, booked by the cost
   * center ledger as an expense of the goods' cost center. Every change raises the revision (the ledger reverses the
   * previous booking). An empty amount clears it.
   */
  async setCarrierCost(id: string, dto: ShipmentCarrierCostDto, actorUserId: string): Promise<ShipmentResponseDto> {
    const cleared = dto.carrierCostNet === null || dto.carrierCostNet === undefined;

    if (!cleared && !dto.carrierCostCurrency) {
      throw new BadRequestException('Choose the currency of the carrier cost');
    }

    if (!cleared && dto.carrierCostCenterId) {
      await this.costCenters?.assertInTenant(getRequiredTenantId(), [dto.carrierCostCenterId]);
    }

    await this.dataSource.transaction(async (manager) => {
      const shipment = await this.shipments.findByIdOrThrow(id, undefined, manager);

      await this.shipments.update(
        id,
        {
          carrierCostNet: cleared ? null : Number(dto.carrierCostNet).toFixed(4),
          carrierCostCurrency: cleared ? null : normalizeCurrency(dto.carrierCostCurrency),
          carrierCostCenterId: cleared ? null : (dto.carrierCostCenterId ?? null),
          carrierCostRevision: (shipment.carrierCostRevision ?? 0) + 1,
        },
        manager,
      );
    });

    await this.auditLog.log({
      process: 'shipment.carrier_cost',
      level: 'info',
      message: cleared ? 'Carrier cost cleared' : `Carrier cost set: ${dto.carrierCostNet} ${dto.carrierCostCurrency}`,
      userId: actorUserId,
      context: { shipmentId: id },
    });

    return await this.get(id);
  }

  /**
   * Hands the shipment to the carrier: needs contents, a carrier (with a name for `other`) and a tracking number (optional
   * for `other`). Locks the shipment, notifies the customer and completes fully dispatched article orders.
   */
  async ship(id: string, dto: ShipmentCarrierDataDto, adminUserId?: string): Promise<ShipmentResponseDto> {
    // One transaction on the locked shipment: adding / removing contents and edits wait, so the contents checked here
    // are the contents shipped (and listed in the customer's e-mail).
    const current = await this.dataSource.transaction(async (manager) => {
      const locked = await this.shipments.findByIdOrThrow(id, undefined, manager);

      this.assertOpen(locked);

      const merged = { ...locked, ...this.carrierPatch(dto, locked.carrier) } as ShipmentEntity;

      assertDispatchable(merged);

      if ((await this.shipments.countRequests(manager, id)) === 0) {
        throw new BadRequestException('An empty shipment cannot be shipped');
      }

      const moved = await this.shipments.transition(
        id,
        [ShipmentStatus.OPEN],
        {
          status: ShipmentStatus.SHIPPED,
          carrier: merged.carrier ?? null,
          carrierName: merged.carrier === OTHER_CARRIER ? (merged.carrierName ?? null) : null,
          trackingNumber: merged.trackingNumber ?? null,
          trackingUrl: merged.carrier === OTHER_CARRIER ? (merged.trackingUrl ?? null) : null,
          note: merged.note ?? null,
          shippedAt: new Date(),
        },
        manager,
      );

      if (!moved) {
        throw new ConflictException('The shipment was shipped or deleted in the meantime');
      }

      return locked;
    });
    const response = await this.get(id);

    await this.audit('shipment.shipped', current, adminUserId, `Shipment ${current.shipmentNumber} shipped`, {
      carrier: response.carrier,
      trackingNumber: response.trackingNumber,
    });
    this.publish('shipment.shipped', response);

    try {
      await this.emails?.publishShipmentShipped(response);
    } catch (error) {
      this.logger.error(`Shipment e-mail for ${current.shipmentNumber} failed: ${(error as Error).message}`);
    }

    // Article orders whose lines are all dispatched now become shipped (contents read after the status change).
    const orderIds = response.items.map((item) => item.articleOrderId).filter((value): value is string => !!value);

    for (const orderId of new Set(orderIds)) {
      try {
        await this.articleOrders.syncFulfilment(orderId);
      } catch (error) {
        this.logger.error(`Order status sync for ${orderId} failed: ${(error as Error).message}`);
      }
    }

    return response;
  }

  async deliver(id: string, adminUserId?: string): Promise<ShipmentResponseDto> {
    const current = await this.shipments.findByIdOrThrow(id);

    if (
      !(await this.shipments.transition(id, [ShipmentStatus.SHIPPED], {
        status: ShipmentStatus.DELIVERED,
        deliveredAt: new Date(),
      }))
    ) {
      throw new ConflictException('Only shipped shipments can be marked as delivered');
    }

    const response = await this.get(id);

    await this.audit('shipment.delivered', current, adminUserId, `Shipment ${current.shipmentNumber} delivered`, {});
    this.publish('shipment.delivered', response);

    return response;
  }

  /** Deletes an open shipment; its requests can be shipped again. */
  async delete(id: string, adminUserId?: string): Promise<void> {
    const shipment = await this.dataSource.transaction(async (manager) => {
      const locked = await this.shipments.findByIdOrThrow(id, undefined, manager);

      this.assertOpen(locked);
      await this.shipments.releaseAll(manager, locked.id);
      await this.shipments.delete(manager, locked.id);

      return locked;
    });

    await this.audit('shipment.deleted', shipment, adminUserId, `Shipment ${shipment.shipmentNumber} deleted`, {});
  }

  // ---- Internals ----

  private async loadShippable(
    manager: EntityManager,
    requestIds: string[],
  ): Promise<InventoryWithdrawalRequestEntity[]> {
    const requests = await this.shipments.findRequests(requestIds, manager);

    if (requests.length !== requestIds.length) {
      throw new BadRequestException('Withdrawal request not found');
    }

    for (const request of requests) {
      this.assertShippable(request);
    }

    return requests;
  }

  private assertShippable(request: InventoryWithdrawalRequestEntity): void {
    if (request.status !== InventoryWithdrawalRequestStatus.ACCEPTED) {
      throw new BadRequestException(`Request ${request.sourceLabel} is not accepted: only withdrawn goods can ship`);
    }

    if (!request.userId || !request.deliveryAddress) {
      throw new BadRequestException(`Request ${request.sourceLabel} has no customer delivery address`);
    }

    if (request.shipmentId) {
      throw new ConflictException(`Request ${request.sourceLabel} is already in a shipment`);
    }
  }

  private assertSameDestination(
    requests: InventoryWithdrawalRequestEntity[],
    userId: string,
    address: ShipmentEntity['deliveryAddress'],
  ): void {
    for (const request of requests) {
      if (request.userId !== userId || !sameDestination(request.deliveryAddress, address)) {
        throw new BadRequestException(
          `Request ${request.sourceLabel} goes to another recipient or address than the shipment`,
        );
      }
    }
  }

  private assertOpen(shipment: ShipmentEntity): void {
    if (shipment.status !== ShipmentStatus.OPEN) {
      throw new ConflictException('Only open shipments can be changed');
    }
  }

  private async assign(manager: EntityManager, shipmentId: string, requestIds: string[]): Promise<void> {
    if ((await this.shipments.assignRequests(manager, shipmentId, requestIds)) !== requestIds.length) {
      // Another shipment took a request first: the transaction rolls back.
      throw new ConflictException('A request was added to another shipment in the meantime');
    }
  }

  /** Only the fields present in the body; `other`-only fields are cleared for known carriers. */
  private carrierPatch(dto: ShipmentCarrierDataDto, stored?: string | null): Partial<ShipmentEntity> {
    const patch: Partial<ShipmentEntity> = {};

    // A stored service stays valid when its contributor was removed
    if (dto.carrier && dto.carrier !== stored && !this.carriers.isKnown(dto.carrier)) {
      throw new BadRequestException('This delivery service is not available');
    }

    if (dto.carrier !== undefined) {
      patch.carrier = dto.carrier;

      if (dto.carrier !== OTHER_CARRIER) {
        patch.carrierName = null;
        patch.trackingUrl = null;
      }
    }

    if (dto.carrierName !== undefined && (dto.carrier ?? OTHER_CARRIER) === OTHER_CARRIER) {
      patch.carrierName = dto.carrierName;
    }

    if (dto.trackingNumber !== undefined) {
      patch.trackingNumber = dto.trackingNumber;
    }

    if (dto.trackingUrl !== undefined && (dto.carrier ?? OTHER_CARRIER) === OTHER_CARRIER) {
      patch.trackingUrl = dto.trackingUrl;
    }

    if (dto.note !== undefined) {
      patch.note = dto.note;
    }

    return patch;
  }

  private publish(event: BillingNotificationEventType, response: ShipmentResponseDto): void {
    try {
      this.notifications.publish(event, toShipmentWebhookPayload(response), response.userId);
    } catch (error) {
      this.logger.error(`Publishing ${event} for ${response.id} failed: ${(error as Error).message}`);
    }
  }

  private async audit(
    process: string,
    shipment: ShipmentEntity,
    adminUserId: string | undefined,
    message: string,
    context: Record<string, unknown>,
  ): Promise<void> {
    await this.auditLog.log({
      process,
      level: 'info',
      message,
      userId: shipment.userId,
      context: { shipmentId: shipment.id, adminUserId: adminUserId ?? null, ...context },
    });
  }

  private async toResponses(shipments: ShipmentEntity[], admin: boolean): Promise<ShipmentResponseDto[]> {
    const items = await this.shipments.findItems(shipments.map((shipment) => shipment.id));
    const emails = new Map<string, string | null>();

    if (admin) {
      for (const userId of new Set(shipments.map((shipment) => shipment.userId))) {
        emails.set(userId, (await this.usersRepository.findByIdForTenant(userId))?.email ?? null);
      }
    }

    return shipments.map((shipment) => ({
      id: shipment.id,
      shipmentNumber: shipment.shipmentNumber,
      status: shipment.status,
      userId: shipment.userId,
      customerEmail: admin ? (emails.get(shipment.userId) ?? null) : null,
      deliveryAddress: shipment.deliveryAddress,
      carrier: shipment.carrier ?? null,
      carrierName: shipment.carrier === OTHER_CARRIER ? (shipment.carrierName ?? null) : null,
      carrierLabel: this.carriers.labelOf(shipment),
      trackingNumber: shipment.trackingNumber ?? null,
      trackingUrl: this.carriers.trackingUrlOf(shipment),
      note: admin ? (shipment.note ?? null) : null,
      shippedAt: shipment.shippedAt?.toISOString() ?? null,
      deliveredAt: shipment.deliveredAt?.toISOString() ?? null,
      carrierCostNet: admin && shipment.carrierCostNet != null ? Number(shipment.carrierCostNet) : null,
      carrierCostCurrency: admin ? (shipment.carrierCostCurrency ?? null) : null,
      carrierCostCenterId: admin ? (shipment.carrierCostCenterId ?? null) : null,
      createdAt: shipment.createdAt.toISOString(),
      updatedAt: shipment.updatedAt.toISOString(),
      items: items
        .filter((item) => item.shipmentId === shipment.id)
        .map(({ shipmentId: _shipmentId, ...item }) => item),
    }));
  }
}

/** A shipment handed to the carrier needs a carrier, a name for `other` and a tracking number (optional for `other`). */
export function assertDispatchable(shipment: Pick<ShipmentEntity, 'carrier' | 'carrierName' | 'trackingNumber'>): void {
  if (!shipment.carrier) {
    throw new BadRequestException('Choose the delivery service before shipping');
  }

  if (shipment.carrier === OTHER_CARRIER && !shipment.carrierName?.trim()) {
    throw new BadRequestException('Enter the name of the delivery service');
  }

  if (shipment.carrier !== OTHER_CARRIER && !shipment.trackingNumber?.trim()) {
    throw new BadRequestException('Enter the tracking number before shipping');
  }
}

function uniqueIds(ids: string[]): string[] {
  return [...new Set(ids)];
}
