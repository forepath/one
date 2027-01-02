import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';

import { BillingAuditLogEntity } from '../entities/billing-audit-log.entity';

@Injectable()
export class AuditLogsRepository {
  constructor(
    @InjectRepository(BillingAuditLogEntity)
    private readonly repository: Repository<BillingAuditLogEntity>,
  ) {}

  async create(dto: Partial<BillingAuditLogEntity>): Promise<BillingAuditLogEntity> {
    const entity = this.repository.create(dto);

    return await this.repository.save(entity);
  }

  async listByInvoiceId(
    invoiceId: string,
    limit: number,
    offset: number,
  ): Promise<{ items: BillingAuditLogEntity[]; total: number }> {
    return await this.listWhere({ invoiceId }, limit, offset);
  }

  async listByOfferId(
    offerId: string,
    limit: number,
    offset: number,
  ): Promise<{ items: BillingAuditLogEntity[]; total: number }> {
    return await this.listWhere({ offerId }, limit, offset);
  }

  async listBySupplierInvoiceId(
    supplierInvoiceId: string,
    limit: number,
    offset: number,
  ): Promise<{ items: BillingAuditLogEntity[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('log')
      .where('log.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere(`log.context->>'supplierInvoiceId' = :supplierInvoiceId`, { supplierInvoiceId })
      .orderBy('log.created_at', 'DESC')
      .take(limit)
      .skip(offset);
    const [items, total] = await qb.getManyAndCount();

    return { items, total };
  }

  private async listWhere(
    where: Pick<BillingAuditLogEntity, 'invoiceId' | 'offerId'>,
    take: number,
    skip: number,
  ): Promise<{ items: BillingAuditLogEntity[]; total: number }> {
    const [items, total] = await this.repository.findAndCount({
      where: { ...where, tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
      take,
      skip,
    });

    return { items, total };
  }
}
