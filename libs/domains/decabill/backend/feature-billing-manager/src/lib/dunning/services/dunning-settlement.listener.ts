import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { OPEN_OVERDUE_INVOICE_STATUSES } from '../../constants/invoice-status.constants';
import {
  BALANCE_INCREASING_SETTLEMENT_TYPES,
  BALANCE_REDUCING_SETTLEMENT_TYPES,
  DUNNING_CHARGE_REVERSAL_SETTLEMENT_TYPES,
  DUNNING_CHARGE_SETTLEMENT_TYPES,
  SettlementDocumentType,
  SettlementSource,
  SettlementType,
} from '../../constants/settlement.constants';
import { DocumentSettlementEntity } from '../../entities/document-settlement.entity';
import { InvoiceEntity } from '../../entities/invoice.entity';
import type { ApplySettlementInput, ApplySettlementResult } from '../../services/document-settlement.service';
import type { InvoiceSettlementListener } from '../../services/invoice-settlement-listener.port';
import { roundMoney } from '../../utils/settlement-state.util';
import { DunningStatus, OPEN_DUNNING_STATUSES } from '../constants/dunning.constants';
import { DUNNING_ENQUEUE, type DunningEnqueuePort } from '../dunning-enqueue.token';
import { DunningCaseEntity } from '../entities/dunning-case.entity';
import { isoDateOf } from '../utils/dunning-interest.util';

import { DunningCaseStore } from './dunning-case-store.service';
import { DunningChargesService } from './dunning-charges.service';
import { closeReasonFor } from './dunning-close-reason.util';

/** Follow-up sync after the settlement committed (lifts dunning suspensions, reopens cases). */
const FOLLOW_UP_DELAY_MS = 5_000;
/** Settlements that take money back from the customer side (may undo collected charges). */
const CASH_BACK_TYPES: SettlementType[] = [
  SettlementType.PAYMENT_REVERSAL,
  SettlementType.REFUND,
  SettlementType.CREDIT_TRANSFER_OUT,
];

type ApplyFn = (input: ApplySettlementInput) => Promise<ApplySettlementResult>;

function sumOf(settlements: DocumentSettlementEntity[], types: SettlementType[]): number {
  return roundMoney(
    settlements.filter((s) => types.includes(s.type)).reduce((total, s) => total + Number(s.amount), 0),
  );
}

/**
 * Hooks dunning into the settlement writer (inside the settlement transaction):
 *
 * - A payment on a dunned invoice that exceeds the open principal settles the open charges with the excess (fees
 *   first, then interest; § 367 BGB order for costs and interest) as `dunning_charge` / `default_interest`
 *   settlements, which book the income; anything beyond the charges stays customer credit.
 * - Collected charges are bounded by the money received above the principal: when a payment reversal, refund or
 *   outgoing credit transfer lowers that, the excess charges are taken back (`interest_reversal` first, then
 *   `dunning_charge_reversal`), reversing their income; the charges are open again.
 * - When the principal is settled, an open (active / paused) case closes; services suspended by dunning are lifted
 *   and reopened cases resume by a follow-up sync after the commit (provider calls never run inside the transaction).
 */
@Injectable()
export class DunningSettlementListener implements InvoiceSettlementListener {
  private readonly logger = new Logger(DunningSettlementListener.name);

  constructor(
    private readonly charges: DunningChargesService,
    private readonly store: DunningCaseStore,
    @Optional() @Inject(DUNNING_ENQUEUE) private readonly enqueuer?: DunningEnqueuePort,
  ) {}

  async afterInvoiceSettlement({
    manager,
    settlement,
    invoice,
    apply,
  }: Parameters<InvoiceSettlementListener['afterInvoiceSettlement']>[0]): Promise<void> {
    const dunningCase = await manager
      .getRepository(DunningCaseEntity)
      .createQueryBuilder('c')
      .where('c.invoice_id = :invoiceId', { invoiceId: invoice.id })
      .setLock('pessimistic_write')
      .getOne();

    if (!dunningCase) {
      return;
    }

    let current = invoice;
    const wasClosed = dunningCase.status === DunningStatus.CLOSED;

    if (
      settlement.type === SettlementType.PAYMENT &&
      Number(invoice.balanceDue) < -0.005 &&
      !dunningCase.chargesWaivedAt &&
      dunningCase.status !== DunningStatus.CLOSED
    ) {
      current = await this.collectCharges(manager, dunningCase, invoice, settlement, apply);
    } else if (CASH_BACK_TYPES.includes(settlement.type) && Number(dunningCase.chargesCollected) > 0.005) {
      current = await this.takeBackCharges(manager, dunningCase, invoice, settlement, apply);
    }

    const principalOpen = OPEN_OVERDUE_INVOICE_STATUSES.includes(current.status) && Number(current.balanceDue) > 0.005;

    if (!principalOpen && OPEN_DUNNING_STATUSES.includes(dunningCase.status)) {
      await this.store.close(dunningCase, closeReasonFor(current.status), manager);
    } else {
      await this.store.save(dunningCase, manager);
    }

    if (!principalOpen || dunningCase.servicesSuspendedAt || (wasClosed && principalOpen)) {
      // Payment webhooks may run outside a tenant context: the follow-up runs in the invoice owner's tenant.
      try {
        await this.enqueuer?.enqueueInvoice(
          { tenantId: dunningCase.tenantId, invoiceId: invoice.id },
          { delayMs: FOLLOW_UP_DELAY_MS },
        );
      } catch (error) {
        this.logger.warn(`Scheduling dunning follow-up for invoice ${invoice.id} failed: ${(error as Error).message}`);
      }
    }
  }

  private async collectCharges(
    manager: EntityManager,
    dunningCase: DunningCaseEntity,
    invoice: InvoiceEntity,
    settlement: DocumentSettlementEntity,
    apply: ApplyFn,
  ): Promise<InvoiceEntity> {
    let current = invoice;
    const settlements = await this.settlementsOf(manager, invoice.id);
    const breakdown = this.charges.compute(dunningCase, invoice, settlements, isoDateOf(settlement.occurredAt));
    const excess = roundMoney(-Number(invoice.balanceDue));
    const fees = Math.min(excess, breakdown.feesOpen);
    const interest = Math.min(roundMoney(excess - fees), breakdown.interestOpen);
    let collected = 0;

    for (const [type, amount, suffix] of [
      [SettlementType.DUNNING_CHARGE, fees, 'charge'],
      [SettlementType.DEFAULT_INTEREST, interest, 'interest'],
    ] as const) {
      if (amount > 0.005) {
        const result = await apply({
          documentType: SettlementDocumentType.INVOICE,
          documentId: invoice.id,
          type,
          amount: roundMoney(amount),
          currency: invoice.currency,
          occurredAt: settlement.occurredAt,
          source: SettlementSource.DUNNING,
          sourceRef: `dunning:${settlement.id}:${suffix}`,
          note: `Collected with payment ${settlement.id}`,
        });

        current = result.document as InvoiceEntity;
        collected = roundMoney(collected + amount);
      }
    }

    if (collected > 0) {
      dunningCase.chargesCollected = roundMoney(Number(dunningCase.chargesCollected) + collected);
      dunningCase.interestAccrued = breakdown.interest;
      dunningCase.interestAccruedUntil = isoDateOf(settlement.occurredAt);
      this.logger.log(`Invoice ${invoice.id}: ${collected} of dunning charges collected`);
    }

    return current;
  }

  /**
   * Keeps collected charges within the money received above the principal: reverses the part that no longer has a
   * payment behind it (interest first, then fees).
   */
  private async takeBackCharges(
    manager: EntityManager,
    dunningCase: DunningCaseEntity,
    invoice: InvoiceEntity,
    settlement: DocumentSettlementEntity,
    apply: ApplyFn,
  ): Promise<InvoiceEntity> {
    let current = invoice;
    const settlements = await this.settlementsOf(manager, invoice.id);
    const chargeTypes = [...DUNNING_CHARGE_SETTLEMENT_TYPES, ...DUNNING_CHARGE_REVERSAL_SETTLEMENT_TYPES];
    const reducing = sumOf(
      settlements,
      BALANCE_REDUCING_SETTLEMENT_TYPES.filter((type) => !chargeTypes.includes(type)),
    );
    const increasing = sumOf(
      settlements,
      BALANCE_INCREASING_SETTLEMENT_TYPES.filter((type) => !chargeTypes.includes(type)),
    );
    const coverable = Math.max(0, roundMoney(reducing - increasing - Number(invoice.totalGross)));
    const interestNet = roundMoney(
      sumOf(settlements, [SettlementType.DEFAULT_INTEREST]) - sumOf(settlements, [SettlementType.INTEREST_REVERSAL]),
    );
    const feesNet = roundMoney(
      sumOf(settlements, [SettlementType.DUNNING_CHARGE]) -
        sumOf(settlements, [SettlementType.DUNNING_CHARGE_REVERSAL]),
    );
    let surplus = roundMoney(interestNet + feesNet - coverable);

    if (surplus <= 0.005) {
      return current;
    }

    let reversed = 0;

    for (const [type, available, suffix] of [
      [SettlementType.INTEREST_REVERSAL, interestNet, 'interest'],
      [SettlementType.DUNNING_CHARGE_REVERSAL, feesNet, 'charge'],
    ] as const) {
      const amount = roundMoney(Math.min(surplus, Math.max(0, available)));

      if (amount > 0.005) {
        const result = await apply({
          documentType: SettlementDocumentType.INVOICE,
          documentId: invoice.id,
          type,
          amount,
          currency: invoice.currency,
          occurredAt: settlement.occurredAt,
          source: SettlementSource.DUNNING,
          sourceRef: `dunning-reversal:${settlement.id}:${suffix}`,
          note: `Taken back with ${settlement.type} ${settlement.id}`,
        });

        current = result.document as InvoiceEntity;
        surplus = roundMoney(surplus - amount);
        reversed = roundMoney(reversed + amount);
      }
    }

    if (reversed > 0) {
      dunningCase.chargesCollected = Math.max(0, roundMoney(Number(dunningCase.chargesCollected) - reversed));
      this.logger.log(`Invoice ${invoice.id}: ${reversed} of collected dunning charges taken back`);
    }

    return current;
  }

  private async settlementsOf(manager: EntityManager, invoiceId: string): Promise<DocumentSettlementEntity[]> {
    return await manager.getRepository(DocumentSettlementEntity).find({
      where: { documentType: SettlementDocumentType.INVOICE, documentId: invoiceId },
    });
  }
}
