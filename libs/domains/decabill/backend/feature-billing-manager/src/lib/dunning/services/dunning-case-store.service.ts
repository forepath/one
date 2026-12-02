import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import type { InvoiceEntity } from '../../entities/invoice.entity';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { DunningCloseReason, DunningStatus } from '../constants/dunning.constants';
import type { DunningCaseEntity } from '../entities/dunning-case.entity';
import { DunningCasesRepository } from '../repositories/dunning.repositories';

/**
 * Persistence of dunning cases: saves mirror level / status / collection case onto the invoice (list filters).
 * Kept free of settlement dependencies so the settlement listener can use it.
 */
@Injectable()
export class DunningCaseStore {
  constructor(
    private readonly dataSource: DataSource,
    private readonly cases: DunningCasesRepository,
    private readonly notifications: BillingNotificationPublisher,
  ) {}

  async save(dunningCase: DunningCaseEntity, manager?: EntityManager): Promise<DunningCaseEntity> {
    const saved = await this.cases.save(dunningCase, manager);

    await (manager ?? this.dataSource.manager).query(
      `UPDATE billing_invoices SET dunning_level = $1, dunning_status = $2, collection_case_id = $3 WHERE id = $4`,
      [saved.level, saved.status, saved.collectionCaseId, saved.invoiceId],
    );

    return saved;
  }

  /**
   * Lock order of every dunning / collection transaction: the invoice row first (like the settlement writer), then the
   * dunning case, then a collection case. Payments lock the invoice before the settlement listener locks the case, so
   * taking them in another order would deadlock.
   */
  async lockInvoiceAndCase(manager: EntityManager, invoiceId: string): Promise<DunningCaseEntity | null> {
    await manager.query(`SELECT id FROM billing_invoices WHERE id = $1 FOR UPDATE`, [invoiceId]);

    return await this.cases.lockByInvoiceId(invoiceId, manager);
  }

  /**
   * Locked read-modify-save of a case (invoice row lock first, see `lockInvoiceAndCase`). `mutate` returns `false` to
   * skip saving. Resolves the saved case, or `null` when the invoice has no case.
   */
  async mutate(
    invoiceId: string,
    mutate: (dunningCase: DunningCaseEntity, manager: EntityManager) => Promise<boolean | void> | boolean | void,
  ): Promise<DunningCaseEntity | null> {
    return await this.dataSource.transaction(async (manager) => {
      const dunningCase = await this.lockInvoiceAndCase(manager, invoiceId);

      if (!dunningCase) {
        return null;
      }

      if ((await mutate(dunningCase, manager)) === false) {
        return dunningCase;
      }

      return await this.save(dunningCase, manager);
    });
  }

  async close(dunningCase: DunningCaseEntity, reason: DunningCloseReason, manager?: EntityManager): Promise<void> {
    dunningCase.status = DunningStatus.CLOSED;
    dunningCase.closeReason = reason;
    dunningCase.closedAt = new Date();
    dunningCase.nextActionOn = null;
    dunningCase.pausedUntil = null;
    await this.save(dunningCase, manager);
    this.notifications.publish('dunning_case.closed', casePayload(dunningCase), dunningCase.userId);
  }
}

export function casePayload(dunningCase: DunningCaseEntity, invoice?: InvoiceEntity): Record<string, unknown> {
  return {
    caseId: dunningCase.id,
    invoiceId: dunningCase.invoiceId,
    invoiceNumber: invoice?.invoiceNumber ?? null,
    status: dunningCase.status,
    level: dunningCase.level,
    nextActionOn: dunningCase.nextActionOn,
    pausedUntil: dunningCase.pausedUntil,
    closeReason: dunningCase.closeReason,
    collectionCaseId: dunningCase.collectionCaseId,
  };
}
