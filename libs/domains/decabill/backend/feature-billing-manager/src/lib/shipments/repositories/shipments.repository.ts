import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { InventoryWithdrawalRequestStatus } from '../../inventory/constants/inventory.constants';
import { InventoryWithdrawalRequestEntity } from '../../inventory/entities/inventory-withdrawal-request.entity';
import { ShipmentStatus } from '../constants/shipment.constants';
import { ShipmentEntity } from '../entities/shipment.entity';

export interface ShipmentFilters {
  userId?: string;
  status?: ShipmentStatus;
  statuses?: readonly ShipmentStatus[];
  search?: string;
}

/** One article of a shipment (a withdrawal request with its article). */
export interface ShipmentItemRow {
  requestId: string;
  shipmentId: string;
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

@Injectable()
export class ShipmentsRepository {
  constructor(
    @InjectRepository(ShipmentEntity)
    private readonly repository: Repository<ShipmentEntity>,
    @InjectRepository(InventoryWithdrawalRequestEntity)
    private readonly requests: Repository<InventoryWithdrawalRequestEntity>,
  ) {}

  /** `userId` restricts to the customer's own dispatched shipments (others are "not found"). */
  async findByIdOrThrow(
    id: string,
    scope?: { userId: string; statuses: readonly ShipmentStatus[] },
    manager?: EntityManager,
  ): Promise<ShipmentEntity> {
    const repository = manager ? manager.getRepository(ShipmentEntity) : this.repository;
    const row = await repository.findOne({
      where: {
        id,
        tenantId: getRequiredTenantId(),
        ...(scope ? { userId: scope.userId, status: In([...scope.statuses]) } : {}),
      },
      ...(manager ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });

    if (!row) {
      throw new NotFoundException('Shipment not found');
    }

    return row;
  }

  async findAll(
    limit: number,
    offset: number,
    filters: ShipmentFilters,
  ): Promise<{ items: ShipmentEntity[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('s')
      .where('s.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .orderBy('s.created_at', 'DESC')
      .addOrderBy('s.id', 'ASC');

    if (filters.userId) {
      qb.andWhere('s.user_id = :userId', { userId: filters.userId });
    }

    if (filters.status) {
      qb.andWhere('s.status = :status', { status: filters.status });
    }

    if (filters.statuses?.length) {
      qb.andWhere('s.status IN (:...statuses)', { statuses: [...filters.statuses] });
    }

    const search = filters.search?.trim();

    if (search) {
      const term = `%${search.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;

      qb.andWhere(
        `(s.shipment_number ILIKE :term OR s.tracking_number ILIKE :term
          OR s.delivery_address->>'recipientName' ILIKE :term OR s.delivery_address->>'city' ILIKE :term
          OR EXISTS (SELECT 1 FROM users u WHERE u.id = s.user_id AND u.email ILIKE :term)
          OR EXISTS (
            SELECT 1 FROM billing_inventory_withdrawal_requests r
             WHERE r.shipment_id = s.id AND r.source_label ILIKE :term
          ))`,
        { term },
      );
    }

    const [items, total] = await qb.take(limit).skip(offset).getManyAndCount();

    return { items, total };
  }

  /** `userId` counts one customer's shipments only. */
  async countByStatus(userId?: string): Promise<Map<ShipmentStatus, number>> {
    const rows: Array<{ status: ShipmentStatus; count: string }> = await this.repository.query(
      `SELECT status, COUNT(*) AS count FROM billing_shipments
        WHERE tenant_id = $1 ${userId ? 'AND user_id = $2' : ''} GROUP BY status`,
      userId ? [getRequiredTenantId(), userId] : [getRequiredTenantId()],
    );

    return new Map(rows.map((row) => [row.status, Number(row.count)]));
  }

  /** Shipments marked delivered in `from`–`to` (admin overview). */
  async countDeliveredInPeriod(from: Date, to: Date): Promise<number> {
    const rows: Array<{ count: string }> = await this.repository.query(
      `SELECT COUNT(*) AS count FROM billing_shipments WHERE tenant_id = $1 AND delivered_at >= $2 AND delivered_at <= $3`,
      [getRequiredTenantId(), from, to],
    );

    return Number(rows[0]?.count ?? 0);
  }

  async insert(manager: EntityManager, data: Partial<ShipmentEntity>): Promise<ShipmentEntity> {
    const repository = manager.getRepository(ShipmentEntity);

    return await repository.save(repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async update(id: string, patch: Partial<ShipmentEntity>, manager?: EntityManager): Promise<void> {
    const repository = manager ? manager.getRepository(ShipmentEntity) : this.repository;

    await repository.update({ id, tenantId: getRequiredTenantId() }, patch);
  }

  /** Compare-and-set on the status: false when another writer moved the shipment first. */
  async transition(
    id: string,
    from: readonly ShipmentStatus[],
    patch: Partial<ShipmentEntity> & { status: ShipmentStatus },
    manager?: EntityManager,
  ): Promise<boolean> {
    const result = await (manager ?? this.repository.manager)
      .createQueryBuilder()
      .update(ShipmentEntity)
      .set(patch)
      .where('id = :id', { id })
      .andWhere('tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('status IN (:...from)', { from: [...from] })
      .execute();

    return (result.affected ?? 0) > 0;
  }

  async delete(manager: EntityManager, id: string): Promise<void> {
    await manager.getRepository(ShipmentEntity).delete({ id, tenantId: getRequiredTenantId() });
  }

  /** Open shipments of one customer (the caller narrows them to the matching destination). */
  async findOpenForUser(userId: string): Promise<ShipmentEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId(), userId, status: ShipmentStatus.OPEN },
      order: { createdAt: 'DESC' },
    });
  }

  /** Status of each shipment (for order fulfilment and request responses). */
  async findByIds(ids: string[]): Promise<ShipmentEntity[]> {
    if (ids.length === 0) {
      return [];
    }

    return await this.repository.find({ where: { id: In(ids), tenantId: getRequiredTenantId() } });
  }

  // ---- Contents (withdrawal requests) ----

  async findRequests(ids: string[], manager?: EntityManager): Promise<InventoryWithdrawalRequestEntity[]> {
    if (ids.length === 0) {
      return [];
    }

    const repository = manager ? manager.getRepository(InventoryWithdrawalRequestEntity) : this.requests;

    return await repository.find({ where: { id: In(ids), tenantId: getRequiredTenantId() } });
  }

  /** Accepted requests of a customer with a delivery address that are in no shipment yet. */
  async findShippableRequestsOfUser(userId: string): Promise<InventoryWithdrawalRequestEntity[]> {
    return await this.requests
      .createQueryBuilder('r')
      .where('r.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('r.user_id = :userId', { userId })
      .andWhere('r.status = :status', { status: InventoryWithdrawalRequestStatus.ACCEPTED })
      .andWhere('r.shipment_id IS NULL')
      .andWhere('r.delivery_address IS NOT NULL')
      .orderBy('r.decided_at', 'ASC')
      .addOrderBy('r.created_at', 'ASC')
      .take(200)
      .getMany();
  }

  /**
   * Puts requests into a shipment; only accepted requests that are in no shipment yet move. Returns how many moved,
   * so the caller can roll back when another shipment took one first.
   */
  async assignRequests(manager: EntityManager, shipmentId: string, requestIds: string[]): Promise<number> {
    const result = await manager
      .createQueryBuilder()
      .update(InventoryWithdrawalRequestEntity)
      .set({ shipmentId })
      .where('id IN (:...requestIds)', { requestIds })
      .andWhere('tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('status = :status', { status: InventoryWithdrawalRequestStatus.ACCEPTED })
      .andWhere('shipment_id IS NULL')
      .execute();

    return result.affected ?? 0;
  }

  async releaseRequest(manager: EntityManager, shipmentId: string, requestId: string): Promise<number> {
    const result = await manager
      .createQueryBuilder()
      .update(InventoryWithdrawalRequestEntity)
      .set({ shipmentId: null })
      .where('id = :requestId', { requestId })
      .andWhere('shipment_id = :shipmentId', { shipmentId })
      .andWhere('tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .execute();

    return result.affected ?? 0;
  }

  async releaseAll(manager: EntityManager, shipmentId: string): Promise<void> {
    await manager
      .createQueryBuilder()
      .update(InventoryWithdrawalRequestEntity)
      .set({ shipmentId: null })
      .where('shipment_id = :shipmentId', { shipmentId })
      .andWhere('tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .execute();
  }

  /** Requests in the shipment (inside the caller's transaction, so a locked shipment counts its committed contents). */
  async countRequests(manager: EntityManager, shipmentId: string): Promise<number> {
    return await manager.getRepository(InventoryWithdrawalRequestEntity).count({
      where: { shipmentId, tenantId: getRequiredTenantId() },
    });
  }

  /** Articles of the shipments, in request order (customer-facing article name). */
  async findItems(shipmentIds: string[]): Promise<ShipmentItemRow[]> {
    if (shipmentIds.length === 0) {
      return [];
    }

    const rows: Array<Record<string, unknown>> = await this.requests.query(
      `
      SELECT r.id AS request_id, r.shipment_id, r.article_id, a.article_number,
             COALESCE(NULLIF(a.shop_title, ''), a.name) AS name, a.unit, r.quantity, r.kind, r.source_label,
             r.article_order_id, r.subscription_id
        FROM billing_inventory_withdrawal_requests r
        JOIN billing_inventory_articles a ON a.id = r.article_id
       WHERE r.tenant_id = $1 AND r.shipment_id = ANY($2::uuid[])
       ORDER BY r.created_at ASC, r.id ASC
      `,
      [getRequiredTenantId(), shipmentIds],
    );

    return rows.map((row) => ({
      requestId: String(row['request_id']),
      shipmentId: String(row['shipment_id']),
      articleId: String(row['article_id']),
      articleNumber: String(row['article_number']),
      name: String(row['name']),
      unit: String(row['unit']),
      quantity: Number(row['quantity']),
      kind: String(row['kind']),
      sourceLabel: String(row['source_label']),
      articleOrderId: (row['article_order_id'] as string | null) ?? null,
      subscriptionId: (row['subscription_id'] as string | null) ?? null,
    }));
  }
}
