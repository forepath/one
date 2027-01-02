import { applyUserTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { isUniqueConstraintViolation } from '@forepath/shared/backend/util-database';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { OpenPositionEntity } from '../entities/open-position.entity';
import {
  configChangeCarrySourceRef,
  configChangePrimarySourceRef,
} from '../utils/config-change-billing-source-ref.util';

/** Corrections that charged the used part of a period themselves (written by earlier versions only). */
const PERIOD_CHARGE_ADJUSTMENT_KINDS = ['config_change_arrear', 'price_recalc_arrear', 'plan_price_migrate_arrear'];

/** `adjustment_kind` of setup fees: charged once on their own line, never discounted. */
export const SETUP_FEE_ADJUSTMENT_KIND = 'setup_fee';

@Injectable()
export class OpenPositionsRepository {
  constructor(
    @InjectRepository(OpenPositionEntity)
    private readonly repository: Repository<OpenPositionEntity>,
  ) {}

  async create(dto: Partial<OpenPositionEntity>): Promise<OpenPositionEntity> {
    const entity = this.repository.create(dto);

    return await this.repository.save(entity);
  }

  /** Removes a position that was not billed yet (no-op once billed); true when it was removed. */
  async deleteUnbilled(id: string): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .delete()
      .from(OpenPositionEntity)
      .where('id = :id', { id })
      .andWhere('invoice_ref_id IS NULL')
      .execute();

    return (result.affected ?? 0) > 0;
  }

  async findBySourceRef(sourceRef: string): Promise<OpenPositionEntity | null> {
    const qb = this.repository
      .createQueryBuilder('pos')
      .innerJoin('users', 'user', 'user.id = pos.user_id')
      .where('pos.source_ref = :sourceRef', { sourceRef })
      .take(1);

    applyUserTenantFilter(qb, 'user');

    return await qb.getOne();
  }

  async createUniqueBySourceRef(
    dto: Partial<OpenPositionEntity> & { sourceRef: string },
    manager?: EntityManager,
  ): Promise<{ entity: OpenPositionEntity; created: boolean }> {
    const repository = manager ? manager.getRepository(OpenPositionEntity) : this.repository;
    const entity = repository.create(dto);

    try {
      const saved = await repository.save(entity);

      return { entity: saved, created: true };
    } catch (error) {
      if (!isUniqueConstraintViolation(error)) {
        throw error;
      }

      const existing = await this.findBySourceRef(dto.sourceRef);

      if (!existing) {
        throw error;
      }

      return { entity: existing, created: false };
    }
  }

  async findUnbilledByUserId(userId: string, manager?: EntityManager): Promise<OpenPositionEntity[]> {
    const repository = manager ? manager.getRepository(OpenPositionEntity) : this.repository;
    const qb = repository
      .createQueryBuilder('pos')
      .innerJoin('users', 'user', 'user.id = pos.user_id')
      .where('pos.user_id = :userId', { userId })
      .andWhere('pos.invoice_ref_id IS NULL')
      .orderBy('pos.createdAt', 'ASC');

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }

  async findUnbilledByUserIdForUpdate(userId: string, manager: EntityManager): Promise<OpenPositionEntity[]> {
    const qb = manager
      .getRepository(OpenPositionEntity)
      .createQueryBuilder('pos')
      .innerJoin('users', 'user', 'user.id = pos.user_id')
      .where('pos.user_id = :userId', { userId })
      .andWhere('pos.invoice_ref_id IS NULL')
      .orderBy('pos.createdAt', 'ASC')
      .setLock('pessimistic_write');

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }

  async findUnbilledBySubscription(subscriptionId: string): Promise<OpenPositionEntity[]> {
    const qb = this.repository
      .createQueryBuilder('pos')
      .innerJoin('users', 'user', 'user.id = pos.user_id')
      .where('pos.subscription_id = :subscriptionId', { subscriptionId })
      .andWhere('pos.invoice_ref_id IS NULL')
      .orderBy('pos.createdAt', 'ASC');

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }

  /** Unbilled recurring charges of the subscription (no corrections, shipping or offer lines). */
  async findUnbilledPeriodCharges(subscriptionId: string): Promise<OpenPositionEntity[]> {
    return (await this.findUnbilledBySubscription(subscriptionId)).filter((position) => position.adjustmentNet == null);
  }

  /**
   * End of the time already charged or waiting to be invoiced; the next charge starts here. Corrections of the kinds
   * `*_arrear` (written by earlier versions) charged the used part of a period, too.
   */
  async findChargedUntil(subscriptionId: string): Promise<Date | null> {
    const qb = this.repository
      .createQueryBuilder('pos')
      .innerJoin('users', 'user', 'user.id = pos.user_id')
      .where('pos.subscription_id = :subscriptionId', { subscriptionId })
      .andWhere('(pos.adjustment_net IS NULL OR pos.adjustment_kind IN (:...kinds))', {
        kinds: PERIOD_CHARGE_ADJUSTMENT_KINDS,
      })
      .orderBy('pos.billUntil', 'DESC')
      .take(1);

    applyUserTenantFilter(qb, 'user');

    return (await qb.getOne())?.billUntil ?? null;
  }

  /** True when a recurring or one-time charge of the subscription was invoiced. */
  async hasBilledPeriodCharge(subscriptionId: string): Promise<boolean> {
    const qb = this.repository
      .createQueryBuilder('pos')
      .innerJoin('users', 'user', 'user.id = pos.user_id')
      .where('pos.subscription_id = :subscriptionId', { subscriptionId })
      .andWhere('pos.invoice_ref_id IS NOT NULL')
      .andWhere('pos.adjustment_net IS NULL');

    applyUserTenantFilter(qb, 'user');

    return (await qb.getCount()) > 0;
  }

  /** Setup fees of a subscription and its add-ons, invoiced or not. */
  async findSetupFees(subscriptionId: string): Promise<OpenPositionEntity[]> {
    const qb = this.repository
      .createQueryBuilder('pos')
      .innerJoin('users', 'user', 'user.id = pos.user_id')
      .where('pos.subscription_id = :subscriptionId', { subscriptionId })
      .andWhere('pos.adjustment_kind = :kind', { kind: SETUP_FEE_ADJUSTMENT_KIND })
      .orderBy('pos.createdAt', 'ASC');

    applyUserTenantFilter(qb, 'user');

    return await qb.getMany();
  }

  /** Net sum of the corrections of a subscription that wait for their invoice (negative: credits; no setup fees). */
  async sumUnbilledCorrections(subscriptionId: string): Promise<number> {
    const qb = this.repository
      .createQueryBuilder('pos')
      .innerJoin('users', 'user', 'user.id = pos.user_id')
      .select('COALESCE(SUM(pos.adjustment_net), 0)', 'net')
      .where('pos.subscription_id = :subscriptionId', { subscriptionId })
      .andWhere('pos.invoice_ref_id IS NULL')
      .andWhere('pos.adjustment_net IS NOT NULL')
      .andWhere('pos.adjustment_kind IS DISTINCT FROM :setupFee', { setupFee: SETUP_FEE_ADJUSTMENT_KIND });

    applyUserTenantFilter(qb, 'user');

    return Number((await qb.getRawOne<{ net: string }>())?.net ?? 0);
  }

  /** Extends an unbilled period charge; false when it was invoiced in the meantime. */
  async extendUnbilled(id: string, from: Date, billUntil: Date): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(OpenPositionEntity)
      .set({ billUntil })
      .where('id = :id AND bill_until = :from AND invoice_ref_id IS NULL', { id, from })
      .andWhere(`user_id IN (SELECT id FROM users WHERE tenant_id = :tenantId)`, { tenantId: getRequiredTenantId() })
      .execute();

    return (result.affected ?? 0) > 0;
  }

  /**
   * Finds a config-change adjustment whether or not it has already been invoiced.
   * Used as a durable idempotency marker across billing retries.
   */
  async findConfigChangeAdjustment(subscriptionId: string, configChangeId: string): Promise<OpenPositionEntity | null> {
    const bySourceRef = await this.findBySourceRef(configChangePrimarySourceRef(configChangeId));

    if (bySourceRef?.subscriptionId === subscriptionId) {
      return bySourceRef;
    }

    const carry = await this.findBySourceRef(configChangeCarrySourceRef(configChangeId));

    if (carry?.subscriptionId === subscriptionId) {
      return carry;
    }

    const qb = this.repository
      .createQueryBuilder('pos')
      .innerJoin('users', 'user', 'user.id = pos.user_id')
      .where('pos.subscription_id = :subscriptionId', { subscriptionId })
      .andWhere('pos.adjustment_kind LIKE :kindPrefix', { kindPrefix: 'config_change_%' })
      .andWhere('pos.description LIKE :marker', { marker: `%${configChangeId}%` })
      .orderBy('pos.createdAt', 'ASC')
      .take(1);

    applyUserTenantFilter(qb, 'user');

    return await qb.getOne();
  }

  /** Ends the unbilled period charges at `billUntil` (never extends them; corrections keep their date). */
  async limitUnbilledPeriodCharges(subscriptionId: string, billUntil: Date): Promise<number> {
    const result = await this.repository
      .createQueryBuilder()
      .update(OpenPositionEntity)
      .set({ billUntil })
      .where('subscription_id = :subscriptionId', { subscriptionId })
      .andWhere('invoice_ref_id IS NULL')
      .andWhere('adjustment_net IS NULL')
      .andWhere('bill_until > :billUntil', { billUntil })
      .andWhere(`user_id IN (SELECT id FROM users WHERE tenant_id = :tenantId)`, { tenantId: getRequiredTenantId() })
      .execute();

    return result.affected ?? 0;
  }

  async findDistinctUserIdsWithUnbilled(): Promise<string[]> {
    const qb = this.repository
      .createQueryBuilder('pos')
      .innerJoin('users', 'user', 'user.id = pos.user_id')
      .select('DISTINCT pos.user_id', 'userId')
      .where('pos.invoice_ref_id IS NULL');

    applyUserTenantFilter(qb, 'user');

    const rows = await qb.getRawMany<{ userId: string }>();

    return rows.map((row) => row.userId);
  }

  /**
   * Marks a period charge as invoiced up to `billUntil`: a due period added to the position while its invoice was
   * created is not on that invoice and is charged by the next billing run.
   */
  async markPeriodChargeBilled(id: string, invoiceRefId: string, billUntil: Date): Promise<void> {
    await this.findByIdInTenant(id);
    await this.repository
      .createQueryBuilder()
      .update(OpenPositionEntity)
      .set({ invoiceRefId, billUntil })
      .where('id = :id AND invoice_ref_id IS NULL', { id })
      .execute();
  }

  async markBilled(id: string, invoiceRefId: string, manager?: EntityManager): Promise<OpenPositionEntity> {
    const entity = await this.findByIdInTenant(id, manager);

    entity.invoiceRefId = invoiceRefId;

    const repository = manager ? manager.getRepository(OpenPositionEntity) : this.repository;

    return await repository.save(entity);
  }

  async markManyBilled(ids: string[], invoiceRefId: string, manager?: EntityManager): Promise<void> {
    if (ids.length === 0) {
      return;
    }

    for (const id of ids) {
      await this.findByIdInTenant(id, manager);
    }

    const repository = manager ? manager.getRepository(OpenPositionEntity) : this.repository;

    await repository
      .createQueryBuilder()
      .update(OpenPositionEntity)
      .set({ invoiceRefId })
      .whereInIds(ids)
      .andWhere('invoice_ref_id IS NULL')
      .execute();
  }

  private async findByIdInTenant(id: string, manager?: EntityManager): Promise<OpenPositionEntity> {
    const repository = manager ? manager.getRepository(OpenPositionEntity) : this.repository;
    const entity = await repository
      .createQueryBuilder('pos')
      .innerJoin('users', 'user', 'user.id = pos.user_id')
      .where('pos.id = :id', { id })
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .getOne();

    if (!entity) {
      throw new NotFoundException(`Open position ${id} not found`);
    }

    return entity;
  }
}
