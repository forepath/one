import type { AuditLogEntry, AuditLogPage, AuditLogRecord, AuditLogsApi } from '@decabill/platform-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable, Logger } from '@nestjs/common';

import { CORRELATION_ID_MAX_LENGTH } from '../constants/audit-logs.constants';
import type { BillingAuditLogEntity } from '../entities/billing-audit-log.entity';
import { AuditLogsRepository } from '../repositories/audit-logs.repository';

/** Writes down what administrators and jobs did, in the table and in the log of the process. */
@Injectable()
export class AuditLogsService implements AuditLogsApi {
  private readonly logger = new Logger(AuditLogsService.name);

  constructor(private readonly auditLogs: AuditLogsRepository) {}

  async log(entry: AuditLogEntry): Promise<void> {
    const { process, level, message, invoiceId, offerId, userId, context } = entry;
    const correlationId = this.shortenCorrelationId(entry.correlationId);

    this.logger[level === 'info' ? 'log' : level](`[${process}] ${message}`, context);
    await this.auditLogs.create({
      process,
      level,
      message,
      invoiceId,
      offerId,
      userId,
      correlationId,
      tenantId: getTenantIdOrDefault(),
      context: context ?? {},
    });
  }

  async listForOffer(offerId: string, limit: number, offset: number): Promise<AuditLogPage> {
    return this.toPage(await this.auditLogs.listByOfferId(offerId, limit, offset));
  }

  async listForInvoice(invoiceId: string, limit: number, offset: number): Promise<AuditLogPage> {
    return this.toPage(await this.auditLogs.listByInvoiceId(invoiceId, limit, offset));
  }

  async listForSupplierInvoice(supplierInvoiceId: string, limit: number, offset: number): Promise<AuditLogPage> {
    return this.toPage(await this.auditLogs.listBySupplierInvoiceId(supplierInvoiceId, limit, offset));
  }

  private shortenCorrelationId(correlationId?: string): string | undefined {
    if (!correlationId) return undefined;

    if (correlationId.length > CORRELATION_ID_MAX_LENGTH) {
      this.logger.warn(`Audit correlationId exceeds ${CORRELATION_ID_MAX_LENGTH} chars; truncating`, {
        length: correlationId.length,
      });
    }

    return correlationId.slice(0, CORRELATION_ID_MAX_LENGTH);
  }

  private toPage({ items, total }: { items: BillingAuditLogEntity[]; total: number }): AuditLogPage {
    return { items: items.map((entry) => this.toRecord(entry)), total };
  }

  private toRecord(entry: BillingAuditLogEntity): AuditLogRecord {
    return {
      id: entry.id,
      process: entry.process,
      level: entry.level,
      message: entry.message,
      invoiceId: entry.invoiceId,
      offerId: entry.offerId,
      userId: entry.userId,
      context: entry.context ?? {},
      createdAt: entry.createdAt,
    };
  }
}
