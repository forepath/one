import type { EntityManager } from 'typeorm';

import type { DocumentSettlementEntity } from '../entities/document-settlement.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';

import type { ApplySettlementInput, ApplySettlementResult } from './document-settlement.service';

export const INVOICE_SETTLEMENT_LISTENER = Symbol('INVOICE_SETTLEMENT_LISTENER');

/**
 * Called by `DocumentSettlementService` inside the settlement's transaction after a customer invoice settlement was
 * applied (balance and status already refreshed). `apply` applies a follow-up settlement in the same transaction
 * (no listener recursion for the follow-ups). Implementations must not call external services.
 */
export interface InvoiceSettlementListener {
  afterInvoiceSettlement(params: {
    manager: EntityManager;
    settlement: DocumentSettlementEntity;
    invoice: InvoiceEntity;
    apply: (input: ApplySettlementInput) => Promise<ApplySettlementResult>;
  }): Promise<void>;
}
