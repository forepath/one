import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { publishAfterCommit } from '@forepath/shared/backend/util-database';
import { fromCents, toCents } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable, NotFoundException, Optional, Inject } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

import { SettlementDocumentType, SettlementSource, SettlementType } from '../../constants/settlement.constants';
import { DocumentSettlementEntity } from '../../entities/document-settlement.entity';
import { AccountingEventsService } from '../../notifications/accounting/accounting-events.service';
import type { BankMatchMode } from '../../notifications/types/event-context.types';
import { DocumentSettlementService } from '../../services/document-settlement.service';
import {
  CounterpartyType,
  JournalEntryKind,
  JournalLinkRole,
  JournalLinkType,
  JournalSourceType,
} from '../constants/accounting.constants';
import { AccountingBankTransactionEntity } from '../entities/accounting-bank-transaction.entity';
import { AccountingFinancialAccountEntity } from '../entities/accounting-financial-account.entity';
import { AccountingJournalEntryEntity } from '../entities/accounting-journal-entry.entity';
import { AccountingMatchRuleEntity } from '../entities/accounting-match-rule.entity';

import { AccountingChartService } from './accounting-chart.service';
import { AccountingConfigService } from './accounting-config.service';
import { AccountingFiscalYearService } from './accounting-fiscal-year.service';
import { FX_CLEARING_ROLES, AccountingFxClearingService } from './accounting-fx-clearing.service';
import { AccountingJournalService, type JournalLineInput } from './accounting-journal.service';

export type MatchTarget =
  /** `number`: the document number, for display (suggestions); matching goes by `id`. */
  | { type: 'invoice' | 'supplier_invoice'; id: string; amount: number; number?: string | null }
  | {
      type: 'account';
      accountNumber: string;
      amount: number;
      taxCode?: string | null;
      description?: string | null;
      /**
       * Processor payout (its line on the processor account) this amount clears from cash in transit. Used when the
       * payout is in another currency than this line: the clearing line carries the payout's original amount, so the
       * transit balance in that currency reaches zero and the exchange difference is booked.
       */
      payoutTransactionId?: string | null;
    };

/** A processor payout in cash in transit, in another currency than the bank line that receives it. */
interface ForeignPayout {
  id: string;
  amount: number;
  currency: string;
}

export interface MatchSuggestion {
  targets: MatchTarget[];
  score: number;
  reasons: string[];
  label?: string;
}

/** Comparable form of an order reference (upper case, separators removed like invoice numbers). */
function orderReferenceKey(value: string | null | undefined): string {
  return (value ?? '').toUpperCase().replace(/[\s./_-]/g, '');
}

interface OpenDoc {
  id: string;
  number: string | null;
  balance: number;
  /**
   * Other amounts that settle the document exactly: the balance plus open dunning charges and the latest dunning
   * notice's total (the payment's excess over the balance books the charges).
   */
  dueAmounts?: number[];
  party: string;
  reference: string | null;
  /**
   * The order reference of the document: the customer's purchase order on customer invoices, our purchase order on
   * supplier invoices. Payers often quote it instead of the invoice number.
   */
  orderReference?: string | null;
  currency: string;
  name: string | null;
}

/**
 * Bank reconciliation: suggests and applies matches of imported transactions to open customer / supplier invoices
 * (settlements) or books them directly against an account (fees, payouts, transfers). Confirmed matches can be
 * learned as IBAN / text rules.
 */
@Injectable()
export class AccountingReconciliationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly config: AccountingConfigService,
    private readonly settlements: DocumentSettlementService,
    private readonly journal: AccountingJournalService,
    private readonly charts: AccountingChartService,
    private readonly fiscalYears: AccountingFiscalYearService,
    /** Converts account bookings of lines in another currency than the functional one. */
    @Optional() @Inject(EXCHANGE_RATES) private readonly fx?: ExchangeRatesApi<EntityManager>,
    /** Books exchange residues of clearing accounts whose foreign balance a movement brought back to zero. */
    @Optional() private readonly fxClearing?: AccountingFxClearingService,
    @Optional() private readonly notifications?: AccountingEventsService,
  ) {}

  /** Whether `currency` differs from the functional currency of the books. */
  private isForeign(currency: string | null | undefined): boolean {
    return (
      (currency || 'EUR').trim().toUpperCase() !==
      (this.config.getConfig().functionalCurrency || 'EUR').trim().toUpperCase()
    );
  }

  /**
   * Account bookings of a line in another currency than the functional one (e.g. a USD processor balance): every
   * counter line is converted at the booking date's rate and keeps its original amount; the first (bank) line takes
   * the converted sum so the entry balances. `null` for lines in the functional currency (booked as they are). Throws
   * 400 without a rate, like any posting.
   */
  private async toFunctionalCurrency(
    lines: JournalLineInput[],
    currency: string,
    date: string,
    manager: EntityManager,
  ): Promise<{ rate: number; lines: JournalLineInput[] } | null> {
    const cur = (currency || 'EUR').trim().toUpperCase();

    if (!this.fx || !this.isForeign(cur)) {
      return null;
    }

    const { rate } = await this.fx.getRate(cur, date, manager);
    const convert = (amount: number) => fromCents(Math.round(toCents(amount) / rate));
    const [bank, ...counters] = lines;
    const converted = counters.map((line): JournalLineInput => {
      const debit = toCents(line.debit ?? 0);
      const credit = toCents(line.credit ?? 0);
      const original = fromCents(debit - credit);
      const amount = convert(Math.abs(original));

      return {
        ...line,
        ...(debit > 0 ? { debit: amount, credit: undefined } : { credit: amount, debit: undefined }),
        originalAmount: original,
        originalCurrency: cur,
      };
    });
    const net = converted.reduce((sum, l) => sum + toCents(l.debit ?? 0) - toCents(l.credit ?? 0), 0);
    const bankOriginal = fromCents(toCents(bank.debit ?? 0) - toCents(bank.credit ?? 0));

    return {
      rate,
      lines: [
        {
          ...bank,
          ...(net < 0 ? { debit: fromCents(-net), credit: undefined } : { credit: fromCents(net), debit: undefined }),
          originalAmount: bankOriginal,
          originalCurrency: cur,
        },
        ...converted,
      ],
    };
  }

  /** Computes suggestions for unmatched transactions and applies unique high-confidence ones. */
  async suggestAndAutoMatch(transactionIds: string[]): Promise<{ suggested: number; matched: number }> {
    let suggested = 0;
    let matched = 0;
    const threshold = this.config.getConfig().autoMatchThreshold;

    for (const id of transactionIds) {
      const tx = await this.dataSource.getRepository(AccountingBankTransactionEntity).findOne({ where: { id } });

      if (!tx || tx.status !== 'booked' || !['unmatched', 'suggested'].includes(tx.matchStatus)) {
        continue;
      }

      const suggestions = await this.suggest(tx);
      const best = suggestions[0];

      if (!best) {
        continue;
      }

      const unique = suggestions.length === 1 || suggestions[1].score < best.score - 0.1;

      if (best.score >= threshold && unique) {
        try {
          await this.apply(tx.id, best.targets, null, {
            learn: false,
            matchMode: best.reasons.some((reason) => reason.startsWith('rule:')) ? 'rule' : 'auto',
          });
          matched += 1;
          continue;
        } catch {
          // Fall through to a suggestion (e.g. the document changed meanwhile).
        }
      }

      await this.dataSource
        .getRepository(AccountingBankTransactionEntity)
        .update(tx.id, { matchStatus: 'suggested', suggestion: { ...best } as unknown as Record<string, unknown> });
      suggested += 1;
    }

    return { suggested, matched };
  }

  async suggest(tx: AccountingBankTransactionEntity): Promise<MatchSuggestion[]> {
    const amount = Number(tx.amount);
    const incoming = amount > 0;
    const abs = Math.abs(amount);
    const text = `${tx.remittance ?? ''} ${tx.endToEndId ?? ''} ${tx.bookingText ?? ''}`.toUpperCase();
    // A reference counts only as a whole token ("INV-2026-1" must not hit inside "INV-2026-10"); separators the payer
    // may have inserted or dropped between its characters are tolerated.
    const containsToken = (needle: string): boolean => {
      const pattern = needle
        .split('')
        .map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('[\\s./_-]*');

      return new RegExp(`(?<![A-Z0-9])${pattern}(?![A-Z0-9])`).test(text);
    };
    const out: MatchSuggestion[] = [];
    const docs = incoming
      ? await this.openCustomerDocs(tx.currency, tx.tenantId ?? null)
      : await this.openSupplierDocs(tx.currency, tx.tenantId ?? null);
    const docType: 'invoice' | 'supplier_invoice' = incoming ? 'invoice' : 'supplier_invoice';
    // 1) Structured creditor reference / end-to-end id = our RF reference or invoice number.
    const ref = (tx.structuredReference ?? '').toUpperCase();
    // Order references shared by several open documents (partial deliveries) identify none of them on their own.
    const orderReferenceCounts = new Map<string, number>();

    for (const doc of docs) {
      const key = orderReferenceKey(doc.orderReference);

      if (key) {
        orderReferenceCounts.set(key, (orderReferenceCounts.get(key) ?? 0) + 1);
      }
    }

    const isUniqueOrderReference = (doc: OpenDoc): boolean => {
      const key = orderReferenceKey(doc.orderReference);

      return key.length >= 5 && orderReferenceCounts.get(key) === 1;
    };

    for (const doc of docs) {
      const reasons: string[] = [];
      let score = 0;
      const number = (doc.number ?? '').toUpperCase().replace(/[\s./_-]/g, '');

      if (doc.reference && ref && doc.reference === ref) {
        score = 1;
        reasons.push('structured payment reference');
      } else if (doc.reference && containsToken(doc.reference)) {
        score = 0.98;
        reasons.push('payment reference in remittance');
      } else if (number && number.length >= 5 && containsToken(number)) {
        score = 0.9;
        reasons.push('invoice number in remittance');
      } else if (isUniqueOrderReference(doc) && containsToken(orderReferenceKey(doc.orderReference))) {
        score = 0.85;
        reasons.push('order reference in remittance');
      }

      if (score > 0) {
        const exact = matchesDue(doc, abs);

        if (!exact) {
          score -= 0.15;
          reasons.push(`amount differs (${doc.balance.toFixed(2)} open)`);
        } else {
          reasons.push('exact amount');
        }

        out.push({
          targets: [{ type: docType, id: doc.id, number: doc.number ?? null, amount: abs }],
          score,
          reasons,
          label: doc.number ?? doc.id,
        });
      }
    }

    // 2) Learned rules (IBAN → party / account, text → account).
    const rules = await this.matchingRules(tx);

    for (const rule of rules) {
      if (rule.targetType === 'account') {
        out.push({
          targets: [{ type: 'account', accountNumber: rule.targetId, amount, taxCode: rule.taxCode ?? null }],
          score: 0.92,
          reasons: [`rule: ${rule.kind} ${rule.pattern}`],
          label: `Account ${rule.targetId}`,
        });
        continue;
      }

      const partyDocs = docs.filter((d) => d.party === rule.targetId);
      const exact = partyDocs.filter((d) => matchesDue(d, abs));

      if (exact.length === 1) {
        out.push({
          targets: [{ type: docType, id: exact[0].id, number: exact[0].number ?? null, amount: abs }],
          score: 0.88,
          reasons: [`rule: ${rule.kind} ${rule.pattern}`, 'exact amount'],
          label: exact[0].number ?? exact[0].id,
        });
      } else if (partyDocs.length > 1 && partyDocs.length <= 8) {
        const combo = this.subsetSum(partyDocs, abs);

        if (combo) {
          out.push({
            targets: combo.map((d) => ({ type: docType, id: d.id, number: d.number ?? null, amount: d.balance })),
            score: 0.85,
            reasons: [`rule: ${rule.kind} ${rule.pattern}`, `${combo.length} invoices sum to the amount`],
            label: combo.map((d) => d.number).join(', '),
          });
        }
      }
    }

    // 3) Unique exact amount with matching counterparty name.
    if (out.length === 0 && tx.counterpartyName) {
      const name = this.normalizeName(tx.counterpartyName);
      const candidates = docs.filter(
        (d) => matchesDue(d, abs) && d.name && this.nameSimilarity(name, this.normalizeName(d.name)) >= 0.8,
      );

      if (candidates.length === 1) {
        out.push({
          targets: [{ type: docType, id: candidates[0].id, number: candidates[0].number ?? null, amount: abs }],
          score: 0.75,
          reasons: ['exact amount', 'counterparty name'],
          label: candidates[0].number ?? candidates[0].id,
        });
      }
    }

    // 4) Processor payouts arriving on the bank account → cash in transit / processor clearing. A payout in another
    //    currency (USD balance paid out to a EUR account) is matched to its own transit item.
    const foreignPayout =
      incoming && /STRIPE|PAYPAL|MOLLIE|ADYEN/.test(text) && this.fxClearing
        ? await this.foreignPayoutFor(tx, text)
        : null;

    if (foreignPayout) {
      out.push({
        targets: [
          {
            type: 'account',
            accountNumber: foreignPayout.transitNumber,
            amount,
            description: `Processor payout ${foreignPayout.payoutRef ?? ''}`.trim(),
            payoutTransactionId: foreignPayout.id,
          },
        ],
        score: foreignPayout.byReference ? 0.9 : 0.8,
        reasons: ['payment processor payout', foreignPayout.byReference ? 'payout reference' : 'converted amount'],
        label: `Payout ${foreignPayout.currency} ${Math.abs(foreignPayout.amount).toFixed(2)} → ${foreignPayout.transitNumber}`,
      });
    } else if (incoming && /STRIPE|PAYPAL|MOLLIE|ADYEN/.test(text)) {
      const clearing = await this.processorLedgerNumber(text);

      if (clearing) {
        out.push({
          targets: [{ type: 'account', accountNumber: clearing, amount, description: 'Processor payout' }],
          score: 0.8,
          reasons: ['payment processor payout'],
          label: `Payout → ${clearing}`,
        });
      }
    }

    return out.sort((a, b) => b.score - a.score).slice(0, 5);
  }

  /** Applies a match: settlements for documents, a direct journal entry for account targets. */
  async apply(
    transactionId: string,
    targets: MatchTarget[],
    userId: string | null,
    options: {
      learn?: boolean;
      /** How the match was made (webhook payloads); default `manual`. */
      matchMode?: BankMatchMode;
      /** Settlement origin for document webhooks: `bank_match` (default) or `processor_sync`. */
      webhookSource?: 'bank_match' | 'processor_sync';
      /**
       * Processor payment reference for the document settlements (payment intent / charge), so a late processor
       * webhook for the same payment recognises it; defaults to the bank reference of the line.
       */
      externalId?: string | null;
    } = {},
  ): Promise<AccountingBankTransactionEntity> {
    const matchMode: BankMatchMode = options.matchMode ?? 'manual';

    if (targets.length === 0 || targets.length > 50) {
      throw new BadRequestException('Provide 1–50 match targets');
    }

    await this.dataSource.transaction(async (manager) => {
      const tx = await manager
        .getRepository(AccountingBankTransactionEntity)
        .createQueryBuilder('t')
        .where('t.id = :id', { id: transactionId })
        .setLock('pessimistic_write')
        .getOne();

      if (!tx) {
        throw new NotFoundException('Bank transaction not found');
      }

      if (['matched', 'booked'].includes(tx.matchStatus)) {
        throw new BadRequestException('Transaction is already reconciled');
      }

      if (tx.matchStatus === 'superseded') {
        throw new BadRequestException('This line was replaced by or duplicates another bank line; reconcile that one');
      }

      if (tx.status !== 'booked') {
        throw new BadRequestException('Pending transactions cannot be reconciled');
      }

      const amount = Number(tx.amount);
      const totalCents = targets.reduce((s, t) => s + toCents(Math.abs(t.amount)), 0);

      if (totalCents !== toCents(Math.abs(amount))) {
        throw new BadRequestException(
          `Match amounts (${fromCents(totalCents)}) must equal the transaction amount (${Math.abs(amount).toFixed(2)})`,
        );
      }

      const account = await manager
        .getRepository(AccountingFinancialAccountEntity)
        .findOneOrFail({ where: { id: tx.financialAccountId } });
      const date = tx.valueDate ?? tx.bookingDate;
      const directTargets = targets.filter((t): t is Extract<MatchTarget, { type: 'account' }> => t.type === 'account');
      // A line can be matched, unmatched and matched again: every cycle gets its own idempotency keys, otherwise the
      // settlement / journal services would hand back the records the unmatch already reversed.
      const previous = await manager
        .getRepository(DocumentSettlementEntity)
        .find({ where: { bankTransactionId: tx.id } });
      const cycleSuffix = (n: number) => (n === 0 ? '' : `:${n + 1}`);

      for (const target of targets) {
        if (target.type === 'account') {
          continue;
        }

        const documentTenantId = await this.assertDocumentTenant(manager, target.type, target.id, tx.tenantId ?? null);

        await this.settlements.apply(
          {
            documentType:
              target.type === 'invoice' ? SettlementDocumentType.INVOICE : SettlementDocumentType.SUPPLIER_INVOICE,
            documentId: target.id,
            type: this.settlementTypeFor(target.type, amount),
            amount: Math.abs(target.amount),
            currency: tx.currency,
            occurredAt: new Date(`${date}T12:00:00Z`),
            source: SettlementSource.BANK_MATCH,
            sourceRef: `bank:${tx.id}:${target.id}${cycleSuffix(
              previous.filter((p) => !p.reversesSettlementId && p.documentId === target.id).length,
            )}`,
            bankTransactionId: tx.id,
            externalId: options.externalId ?? tx.bankReference ?? tx.endToEndId ?? null,
            createdByUserId: userId,
            webhook: {
              source: options.webhookSource ?? SettlementSource.BANK_MATCH,
              bankTransactionId: tx.id,
              matchMode,
              tenantId: documentTenantId,
            },
          },
          manager,
        );
      }

      let journalEntryId: string | null = null;

      if (directTargets.length > 0 && this.config.isEnabled()) {
        const target = await this.fiscalYears.resolvePostingTarget(date, manager);
        const chartId = target.fiscalYear.chartId;
        const bankAccount = await this.charts.findAccountByNumber(chartId, account.ledgerAccountNumber, manager);

        if (!bankAccount) {
          throw new BadRequestException(
            `Ledger account ${account.ledgerAccountNumber} of the financial account is missing`,
          );
        }

        const lines: JournalLineInput[] = [];
        const foreignPayouts: Array<{ payout: ForeignPayout; lineIndex: number }> = [];
        // Clearing accounts touched by the booking (processor balance, cash in transit): checked for FX residues.
        const clearingNumbers: string[] =
          account.kind === 'processor' || FX_CLEARING_ROLES.has(bankAccount.role ?? '') ? [bankAccount.number] : [];
        const sign = amount > 0 ? 1 : -1;
        // Only the account targets: document targets reach the bank account through their settlement postings.
        const directTotal = fromCents(directTargets.reduce((sum, t) => sum + toCents(Math.abs(t.amount)), 0));

        lines.push({
          accountId: bankAccount.id,
          ...(sign > 0 ? { debit: directTotal } : { credit: directTotal }),
          tenantId: tx.tenantId,
        });

        for (const t of directTargets) {
          const counter = await this.charts.findAccountByNumber(chartId, t.accountNumber, manager);

          if (!counter || !counter.isActive) {
            throw new BadRequestException(`Account ${t.accountNumber} does not exist or is inactive`);
          }

          if (FX_CLEARING_ROLES.has(counter.role ?? '')) {
            clearingNumbers.push(counter.number);
          }

          const payout = t.payoutTransactionId
            ? await this.loadForeignPayout(manager, t.payoutTransactionId, tx.currency, tx.tenantId ?? null)
            : null;

          if (payout) {
            foreignPayouts.push({ payout, lineIndex: lines.length });
            clearingNumbers.push(counter.number);
          }

          const taxCode = t.taxCode ? await this.charts.findTaxCode(chartId, t.taxCode, manager) : null;
          const gross = Math.abs(t.amount);
          const rate = taxCode?.rate != null ? Number(taxCode.rate) : 0;
          const tax = taxCode?.accountId && rate > 0 ? Math.round(((gross * rate) / (100 + rate)) * 100) / 100 : 0;

          lines.push({
            accountId: counter.id,
            ...(sign > 0 ? { credit: gross - tax } : { debit: gross - tax }),
            taxCodeId: taxCode?.id ?? null,
            taxRate: taxCode ? rate : null,
            taxRole: taxCode ? ('base' as const) : null,
            description: t.description ?? null,
            tenantId: tx.tenantId,
          });

          if (tax > 0 && taxCode?.accountId) {
            lines.push({
              accountId: taxCode.accountId,
              ...(sign > 0 ? { credit: tax } : { debit: tax }),
              taxCodeId: taxCode.id,
              taxRate: rate,
              taxRole: 'tax' as const,
              tenantId: tx.tenantId,
            });
          }
        }

        const fxBooking = await this.toFunctionalCurrency(lines, tx.currency, date, manager);
        const postedLines = fxBooking?.lines ?? lines;

        // The transit item of a foreign payout is cleared in the payout's currency (original amount of the payout).
        for (const { payout, lineIndex } of foreignPayouts) {
          postedLines[lineIndex] = {
            ...postedLines[lineIndex],
            originalAmount: payout.amount,
            originalCurrency: payout.currency,
          };
        }

        const directKey = `bank_transaction:${tx.id}:direct`;
        const directCycles = await manager
          .getRepository(AccountingJournalEntryEntity)
          .createQueryBuilder('e')
          .where('e.idempotency_key = :key OR e.idempotency_key LIKE :prefix', {
            key: directKey,
            prefix: `${directKey}:%`,
          })
          .getCount();
        const result = await this.journal.post(
          {
            documentDate: date,
            documentNumber: (tx.bankReference ?? tx.endToEndId ?? '').slice(0, 64) || null,
            description: (tx.remittance ?? tx.bookingText ?? tx.counterpartyName ?? 'Bank transaction').slice(0, 255),
            kind: JournalEntryKind.AUTOMATIC,
            sourceType: JournalSourceType.BANK_TRANSACTION,
            sourceId: tx.id,
            sourceEvent: 'direct',
            idempotencyKey: `${directKey}${cycleSuffix(directCycles)}`,
            tenantId: tx.tenantId,
            currency: tx.currency,
            ...(fxBooking ? { fxRate: fxBooking.rate } : {}),
            createdByUserId: userId,
            lines: postedLines,
            links: [
              { linkType: JournalLinkType.BANK_TRANSACTION, targetId: tx.id, role: JournalLinkRole.SOURCE },
              ...foreignPayouts.map(({ payout }) => ({
                linkType: JournalLinkType.BANK_TRANSACTION,
                targetId: payout.id,
                role: JournalLinkRole.SETTLES,
              })),
            ],
          },
          manager,
        );

        journalEntryId = result.entry.id;

        // Per foreign currency touched: the line's own (when converted) and each foreign payout's.
        const clearingCurrencies = new Set<string>([
          ...(fxBooking ? [tx.currency.toUpperCase()] : []),
          ...foreignPayouts.map(({ payout }) => payout.currency),
        ]);

        if (this.fxClearing && clearingNumbers.length > 0) {
          for (const currency of clearingCurrencies) {
            await this.fxClearing.clearResidues(manager, {
              chartId,
              accountNumbers: [...new Set(clearingNumbers)],
              currency,
              date,
              tenantId: tx.tenantId ?? null,
              triggerEntryId: result.entry.id,
              sourceType: JournalSourceType.BANK_TRANSACTION,
              sourceId: tx.id,
              documentNumber: (tx.bankReference ?? tx.endToEndId ?? '').slice(0, 64) || null,
            });
          }
        }
      }

      await manager.getRepository(AccountingBankTransactionEntity).update(tx.id, {
        matchStatus: directTargets.length === targets.length ? 'booked' : 'matched',
        journalEntryId,
        matchedAt: new Date(),
        matchedByUserId: userId,
        suggestion: null,
      });

      if (options.learn && tx.counterpartyIban) {
        await this.learnRule(manager, tx, targets, userId);
      }

      const matched = {
        ...tx,
        matchStatus: directTargets.length === targets.length ? 'booked' : 'matched',
        journalEntryId,
      } as AccountingBankTransactionEntity;

      publishAfterCommit(manager, () =>
        this.notifications?.publishAccountingBankTransaction('accounting.bank_transaction.matched', matched, {
          matchMode,
          userId,
          targets: targets.map((t) =>
            t.type === 'account' ? { type: 'account', id: t.accountNumber } : { type: t.type, id: t.id },
          ),
        }),
      );
    });

    return await this.dataSource
      .getRepository(AccountingBankTransactionEntity)
      .findOneOrFail({ where: { id: transactionId } });
  }

  /** Undoes a reconciliation: payments are reversed (settlement reversal), direct bookings reversed in the journal. */
  async unmatch(transactionId: string, userId: string | null): Promise<AccountingBankTransactionEntity> {
    await this.dataSource.transaction(async (manager) => {
      const tx = await manager
        .getRepository(AccountingBankTransactionEntity)
        .findOneOrFail({ where: { id: transactionId } });

      if (tx.matchStatus === 'superseded') {
        throw new BadRequestException('This line was replaced by or duplicates another bank line');
      }

      const linked = await manager
        .getRepository(DocumentSettlementEntity)
        .find({ where: { bankTransactionId: tx.id } });

      for (const s of linked.filter((x) => !x.reversesSettlementId)) {
        const reversalType =
          s.type === SettlementType.PAYMENT
            ? SettlementType.PAYMENT_REVERSAL
            : s.type === SettlementType.REFUND
              ? SettlementType.PAYMENT
              : null;

        if (!reversalType) {
          continue;
        }

        const documentTenantId = tx.tenantId ?? (await this.documentTenantOf(manager, s.documentType, s.documentId));

        await this.settlements.apply(
          {
            documentType: s.documentType,
            documentId: s.documentId,
            type: reversalType,
            amount: Number(s.amount),
            currency: s.currency,
            occurredAt: new Date(),
            source: SettlementSource.BANK_MATCH,
            sourceRef: `unmatch:${s.id}`,
            reversesSettlementId: s.id,
            note: 'Bank reconciliation undone',
            createdByUserId: userId,
            webhook: { source: SettlementSource.BANK_MATCH, bankTransactionId: tx.id, tenantId: documentTenantId },
          },
          manager,
        );
      }

      if (tx.journalEntryId) {
        await this.journal.reverse(
          tx.journalEntryId,
          { reason: 'Bank reconciliation undone', createdByUserId: userId },
          manager,
        );

        // Exchange differences the booking cleared go with it (the next zero balance clears again); a line in the
        // functional currency can have cleared a foreign payout as well.
        const residues: Array<{ id: string }> = this.fxClearing
          ? await manager.query(
              `SELECT id FROM billing_accounting_journal_entries
                  WHERE idempotency_key LIKE $1 AND reversed_by_entry_id IS NULL`,
              [`fx_residue:${tx.journalEntryId}:%`],
            )
          : [];

        for (const residue of residues) {
          await this.journal.reverse(
            residue.id,
            { reason: 'Bank reconciliation undone', createdByUserId: userId },
            manager,
          );
        }
      }

      await manager.getRepository(AccountingBankTransactionEntity).update(tx.id, {
        matchStatus: 'unmatched',
        journalEntryId: null,
        matchedAt: null,
        matchedByUserId: null,
      });

      const unmatched = { ...tx, matchStatus: 'unmatched', journalEntryId: null } as AccountingBankTransactionEntity;

      publishAfterCommit(manager, () =>
        this.notifications?.publishAccountingBankTransaction('accounting.bank_transaction.unmatched', unmatched, {
          userId,
          targets: linked
            .filter((x) => !x.reversesSettlementId)
            .map((x) => ({ type: x.documentType, id: x.documentId })),
        }),
      );
    });

    return await this.dataSource
      .getRepository(AccountingBankTransactionEntity)
      .findOneOrFail({ where: { id: transactionId } });
  }

  async ignore(transactionId: string, userId: string | null): Promise<void> {
    const tx = await this.dataSource
      .getRepository(AccountingBankTransactionEntity)
      .findOne({ where: { id: transactionId } });

    if (!tx) {
      throw new NotFoundException('Bank transaction not found');
    }

    if (['matched', 'booked'].includes(tx.matchStatus)) {
      throw new BadRequestException('Undo the reconciliation first');
    }

    if (tx.matchStatus === 'superseded') {
      throw new BadRequestException('This line was replaced by or duplicates another bank line');
    }

    await this.dataSource
      .getRepository(AccountingBankTransactionEntity)
      .update(transactionId, { matchStatus: 'ignored', matchedByUserId: userId, matchedAt: new Date() });

    try {
      this.notifications?.publishAccountingBankTransaction(
        'accounting.bank_transaction.ignored',
        { ...tx, matchStatus: 'ignored' } as AccountingBankTransactionEntity,
        { userId },
      );
    } catch {
      // Webhooks are best effort.
    }
  }

  /** A rule must point at something that exists (an active ledger account, a customer or a supplier). */
  private async assertRuleTarget(targetType: 'customer' | 'supplier' | 'account', targetId: string): Promise<void> {
    const sql = {
      account: `SELECT 1 FROM billing_accounting_accounts WHERE number = $1 AND is_active LIMIT 1`,
      customer: `SELECT 1 FROM users WHERE id::text = $1 LIMIT 1`,
      supplier: `SELECT 1 FROM billing_supplier_profiles WHERE id::text = $1 LIMIT 1`,
    }[targetType];
    const rows: unknown[] = await this.dataSource.query(sql, [targetId]);

    if (rows.length === 0) {
      throw new BadRequestException(`Unknown ${targetType} ${targetId} for the rule`);
    }
  }

  async listRules(): Promise<AccountingMatchRuleEntity[]> {
    return await this.dataSource.getRepository(AccountingMatchRuleEntity).find({ order: { createdAt: 'DESC' } });
  }

  async deleteRule(id: string): Promise<void> {
    await this.dataSource.getRepository(AccountingMatchRuleEntity).delete(id);
  }

  async createRule(
    input: {
      kind: 'iban' | 'text';
      pattern: string;
      targetType: 'customer' | 'supplier' | 'account';
      targetId: string;
      taxCode?: string | null;
    },
    userId: string | null,
  ): Promise<AccountingMatchRuleEntity> {
    const pattern =
      input.kind === 'iban' ? input.pattern.replace(/\s/g, '').toUpperCase() : input.pattern.trim().toUpperCase();

    if (pattern.length < 3 || pattern.length > 128) {
      throw new BadRequestException('Rule pattern must be 3–128 characters');
    }

    await this.assertRuleTarget(input.targetType, input.targetId);

    const repo = this.dataSource.getRepository(AccountingMatchRuleEntity);
    const existing = await repo.findOne({ where: { kind: input.kind, pattern } });

    if (existing) {
      await repo.update(existing.id, {
        targetType: input.targetType,
        targetId: input.targetId,
        taxCode: input.taxCode ?? null,
      });

      return (await repo.findOne({ where: { id: existing.id } }))!;
    }

    return await repo.save(
      repo.create({
        kind: input.kind,
        pattern,
        targetType: input.targetType,
        targetId: input.targetId,
        taxCode: input.taxCode ?? null,
        createdByUserId: userId,
      }),
    );
  }

  /** A tenant-owned bank account may only settle documents of the same tenant. Returns the document's tenant. */
  private async assertDocumentTenant(
    manager: EntityManager,
    type: 'invoice' | 'supplier_invoice',
    id: string,
    tenantId: string | null,
  ): Promise<string | null> {
    const rows: Array<{ tenant_id: string }> =
      type === 'invoice'
        ? await manager.query(
            `SELECT u.tenant_id FROM billing_invoices i JOIN users u ON u.id = i.user_id WHERE i.id = $1`,
            [id],
          )
        : await manager.query(
            `SELECT p.tenant_id FROM billing_supplier_invoices s JOIN billing_supplier_profiles p ON p.id = s.supplier_id WHERE s.id = $1`,
            [id],
          );

    if (!rows[0]) {
      throw new NotFoundException('Document not found');
    }

    if (tenantId !== null && rows[0].tenant_id !== tenantId) {
      throw new BadRequestException('The document belongs to another tenant than the bank account');
    }

    return rows[0].tenant_id ?? null;
  }

  /** Tenant of a settled document (webhook scope); `null` when it cannot be resolved. */
  private async documentTenantOf(
    manager: EntityManager,
    type: SettlementDocumentType,
    id: string,
  ): Promise<string | null> {
    const rows: Array<{ tenant_id: string | null }> =
      type === SettlementDocumentType.INVOICE
        ? await manager.query(
            `SELECT u.tenant_id FROM billing_invoices i JOIN users u ON u.id = i.user_id WHERE i.id = $1`,
            [id],
          )
        : await manager.query(
            `SELECT p.tenant_id FROM billing_supplier_invoices s JOIN billing_supplier_profiles p ON p.id = s.supplier_id WHERE s.id = $1`,
            [id],
          );

    return rows?.[0]?.tenant_id ?? null;
  }

  private settlementTypeFor(type: 'invoice' | 'supplier_invoice', amount: number): SettlementType {
    // Incoming money: customer pays (invoice) / supplier refunds (supplier invoice); outgoing the opposite.
    if (type === 'invoice') {
      return amount > 0 ? SettlementType.PAYMENT : SettlementType.REFUND;
    }

    return amount < 0 ? SettlementType.PAYMENT : SettlementType.REFUND;
  }

  private async learnRule(
    manager: EntityManager,
    tx: AccountingBankTransactionEntity,
    targets: MatchTarget[],
    userId: string | null,
  ) {
    const first = targets[0];
    let targetType: 'customer' | 'supplier' | 'account';
    let targetId: string;

    if (first.type === 'account') {
      targetType = 'account';
      targetId = first.accountNumber;
    } else if (first.type === 'invoice') {
      const rows: Array<{ user_id: string }> = await manager.query(
        `SELECT user_id FROM billing_invoices WHERE id = $1`,
        [first.id],
      );

      targetType = 'customer';
      targetId = rows[0]?.user_id;
    } else {
      const rows: Array<{ supplier_id: string }> = await manager.query(
        `SELECT supplier_id FROM billing_supplier_invoices WHERE id = $1`,
        [first.id],
      );

      targetType = 'supplier';
      targetId = rows[0]?.supplier_id;
    }

    if (!targetId || !tx.counterpartyIban) {
      return;
    }

    await manager.query(
      `INSERT INTO billing_accounting_match_rules (kind, pattern, target_type, target_id, created_by_user_id, hits)
       VALUES ('iban', $1, $2, $3, $4, 1)
       ON CONFLICT (kind, pattern) DO UPDATE SET target_type = EXCLUDED.target_type, target_id = EXCLUDED.target_id,
         hits = billing_accounting_match_rules.hits + 1`,
      [tx.counterpartyIban, targetType, targetId, userId],
    );
  }

  private async matchingRules(tx: AccountingBankTransactionEntity): Promise<AccountingMatchRuleEntity[]> {
    const rules = await this.dataSource.getRepository(AccountingMatchRuleEntity).find();
    const text = `${tx.remittance ?? ''} ${tx.counterpartyName ?? ''} ${tx.bookingText ?? ''}`.toUpperCase();

    return rules.filter((r) =>
      r.kind === 'iban' ? Boolean(tx.counterpartyIban) && r.pattern === tx.counterpartyIban : text.includes(r.pattern),
    );
  }

  /** Open customer invoices; restricted to the bank account's tenant unless the account is shared (null). */
  private async openCustomerDocs(currency: string, tenantId: string | null): Promise<OpenDoc[]> {
    const rows: Array<Record<string, string | null>> = await this.dataSource.query(
      `SELECT i.id, i.invoice_number AS number, i.balance_due AS balance, i.user_id AS party, i.payment_reference AS reference,
              i.customer_order_reference AS order_reference, i.currency, COALESCE(NULLIF(cp.company, ''), TRIM(CONCAT(cp.first_name, ' ', cp.last_name))) AS name,
              CASE WHEN dc.id IS NULL OR dc.charges_waived_at IS NOT NULL THEN 0
                   ELSE GREATEST(0, dc.interest_accrued + dc.fees_total - dc.charges_collected - dc.charges_waived) END AS charges,
              (SELECT n.total_due FROM billing_dunning_notices n WHERE n.case_id = dc.id ORDER BY n.level DESC LIMIT 1) AS notice_due
       FROM billing_invoices i
       JOIN users u ON u.id = i.user_id
       LEFT JOIN billing_customer_profiles cp ON cp.user_id = i.user_id
       LEFT JOIN billing_dunning_cases dc ON dc.invoice_id = i.id AND dc.status <> 'closed'
       WHERE i.status IN ('issued', 'overdue', 'partially_paid') AND i.balance_due > 0 AND i.currency = $1
         AND ($2::varchar IS NULL OR u.tenant_id = $2)
       ORDER BY i.issued_at DESC LIMIT 5000`,
      [currency, tenantId],
    );

    return rows.map((r) => {
      const balance = Number(r['balance']);
      const charges = Number(r['charges'] ?? 0);
      const noticeDue = r['notice_due'] !== null && r['notice_due'] !== undefined ? Number(r['notice_due']) : null;

      return {
        id: r['id']!,
        number: r['number'],
        balance,
        dueAmounts: [
          ...(charges > 0.005 ? [Math.round((balance + charges) * 100) / 100] : []),
          ...(noticeDue !== null && noticeDue > balance ? [noticeDue] : []),
        ],
        party: r['party']!,
        reference: r['reference'],
        orderReference: r['order_reference'] ?? null,
        currency: r['currency']!,
        name: r['name'],
      };
    });
  }

  private async openSupplierDocs(currency: string, tenantId: string | null): Promise<OpenDoc[]> {
    const rows: Array<Record<string, string | null>> = await this.dataSource.query(
      `SELECT s.id, s.invoice_number AS number, s.balance_due AS balance, s.supplier_id AS party, NULL AS reference,
              s.our_order_reference AS order_reference, s.currency, COALESCE(NULLIF(p.company, ''), TRIM(CONCAT(p.first_name, ' ', p.last_name))) AS name
       FROM billing_supplier_invoices s
       LEFT JOIN billing_supplier_profiles p ON p.id = s.supplier_id
       WHERE s.status IN ('issued', 'overdue', 'partially_paid') AND s.balance_due > 0 AND s.currency = $1
         AND ($2::varchar IS NULL OR p.tenant_id = $2)
       ORDER BY s.due_date ASC LIMIT 5000`,
      [currency, tenantId],
    );

    return rows.map((r) => ({
      id: r['id']!,
      number: r['number'],
      balance: Number(r['balance']),
      party: r['party']!,
      reference: null,
      orderReference: r['order_reference'] ?? null,
      currency: r['currency']!,
      name: r['name'],
    }));
  }

  /**
   * The payout line (processor account) `id` when it is in another currency than the bank line: booked to cash in
   * transit, same tenant, not yet cleared by another bank line. `null` for a payout in the bank line's currency (booked
   * as before); 400 for anything that is not an open payout.
   */
  private async loadForeignPayout(
    manager: EntityManager,
    id: string,
    bankCurrency: string,
    tenantId: string | null,
  ): Promise<ForeignPayout | null> {
    const [row]: Array<{ id: string; amount: string; currency: string; cleared: boolean }> = await manager.query(
      `SELECT bt.id, bt.amount::text AS amount, UPPER(bt.currency) AS currency,
              EXISTS (SELECT 1 FROM billing_accounting_entry_links k
                        JOIN billing_accounting_journal_entries e ON e.id = k.entry_id
                       WHERE k.link_type = 'bank_transaction' AND k.target_id = bt.id::text AND k.role = 'settles'
                         AND e.reversed_by_entry_id IS NULL AND e.reversal_of_entry_id IS NULL) AS cleared
         FROM billing_accounting_bank_transactions bt
         JOIN billing_accounting_financial_accounts fa ON fa.id = bt.financial_account_id AND fa.kind = 'processor'
        WHERE bt.id = $1 AND bt.booking_text = 'payout' AND bt.amount < 0 AND bt.journal_entry_id IS NOT NULL
          AND bt.tenant_id IS NOT DISTINCT FROM $2`,
      [id, tenantId],
    );

    if (!row || row.cleared) {
      throw new BadRequestException('The payout is not an open processor payout of this tenant');
    }

    return row.currency === (bankCurrency || 'EUR').trim().toUpperCase()
      ? null
      : { id: row.id, amount: Number(row.amount), currency: row.currency };
  }

  /**
   * Open processor payout in another currency than `tx` that this incoming line most likely is: its payout id in the
   * remittance, else the only one (30 days before the line) whose amount converted at the line's date is within 3 %.
   */
  private async foreignPayoutFor(
    tx: AccountingBankTransactionEntity,
    text: string,
  ): Promise<{
    id: string;
    amount: number;
    currency: string;
    transitNumber: string;
    payoutRef: string | null;
    byReference: boolean;
  } | null> {
    const date = tx.valueDate ?? tx.bookingDate;
    const rows: Array<{
      id: string;
      amount: string;
      currency: string;
      payout_ref: string | null;
      converted: string | null;
      transit_number: string | null;
    }> = await this.dataSource.query(
      `SELECT bt.id, bt.amount::text AS amount, UPPER(bt.currency) AS currency,
              bt.details -> 0 -> 'processor' ->> 'payoutId' AS payout_ref,
              billing_fx_convert(-bt.amount, bt.currency, $3, $2::date)::text AS converted,
              (SELECT a.number FROM billing_accounting_journal_lines l
                 JOIN billing_accounting_accounts a ON a.id = l.account_id
                WHERE l.entry_id = bt.journal_entry_id AND l.debit > 0
                ORDER BY l.line_no LIMIT 1) AS transit_number
         FROM billing_accounting_bank_transactions bt
         JOIN billing_accounting_financial_accounts fa ON fa.id = bt.financial_account_id AND fa.kind = 'processor'
        WHERE bt.booking_text = 'payout' AND bt.amount < 0 AND bt.journal_entry_id IS NOT NULL
          AND UPPER(bt.currency) <> $3 AND bt.tenant_id IS NOT DISTINCT FROM $1
          AND bt.booking_date <= $2::date AND bt.booking_date >= $2::date - 30
          AND NOT EXISTS (SELECT 1 FROM billing_accounting_entry_links k
                            JOIN billing_accounting_journal_entries e ON e.id = k.entry_id
                           WHERE k.link_type = 'bank_transaction' AND k.target_id = bt.id::text AND k.role = 'settles'
                             AND e.reversed_by_entry_id IS NULL AND e.reversal_of_entry_id IS NULL)
        ORDER BY bt.booking_date DESC
        LIMIT 50`,
      [tx.tenantId ?? null, date, (tx.currency || 'EUR').trim().toUpperCase()],
    );
    const open = rows.filter((r) => r.transit_number);
    const byReference = open.filter((r) => r.payout_ref && text.includes(r.payout_ref.toUpperCase()));
    const received = Math.abs(Number(tx.amount));
    const byAmount = open.filter(
      (r) => r.converted !== null && Math.abs(Number(r.converted) - received) <= received * 0.03,
    );
    const pick = byReference.length === 1 ? byReference[0] : byAmount.length === 1 ? byAmount[0] : null;

    return pick
      ? {
          id: pick.id,
          amount: Number(pick.amount),
          currency: pick.currency,
          transitNumber: pick.transit_number as string,
          payoutRef: pick.payout_ref,
          byReference: byReference.length === 1,
        }
      : null;
  }

  private async processorLedgerNumber(text: string): Promise<string | null> {
    const processor = ['STRIPE', 'PAYPAL', 'MOLLIE', 'ADYEN'].find((p) => text.includes(p))?.toLowerCase();
    const account = processor
      ? await this.dataSource
          .getRepository(AccountingFinancialAccountEntity)
          .findOne({ where: { processor, kind: 'processor' } })
      : null;

    return account?.ledgerAccountNumber ?? null;
  }

  /** Smallest combination (≤ 8 documents) whose balances sum exactly to `amount`. */
  private subsetSum(docs: OpenDoc[], amount: number): OpenDoc[] | null {
    const target = toCents(amount);
    const items = docs.slice(0, 8);

    for (let mask = 1; mask < 1 << items.length; mask += 1) {
      let sum = 0;
      const picked: OpenDoc[] = [];

      for (let i = 0; i < items.length; i += 1) {
        if (mask & (1 << i)) {
          sum += toCents(items[i].balance);
          picked.push(items[i]);
        }
      }

      if (sum === target && picked.length > 1) {
        return picked;
      }
    }

    return null;
  }

  private normalizeName(name: string): string {
    return name
      .toUpperCase()
      .replace(/\b(GMBH|AG|UG|KG|OHG|SARL|SAS|SA|BV|NV|LTD|LLC|INC|SRL|SPA|SL)\b/g, '')
      .replace(/[^A-Z0-9]/g, '');
  }

  /** Dice coefficient over character bigrams (0–1). */
  private nameSimilarity(a: string, b: string): number {
    if (!a || !b) {
      return 0;
    }

    if (a === b) {
      return 1;
    }

    const grams = (s: string) => {
      const m = new Map<string, number>();

      for (let i = 0; i < s.length - 1; i += 1) {
        const g = s.slice(i, i + 2);

        m.set(g, (m.get(g) ?? 0) + 1);
      }

      return m;
    };
    const ga = grams(a);
    const gb = grams(b);
    let overlap = 0;

    for (const [g, n] of ga) {
      overlap += Math.min(n, gb.get(g) ?? 0);
    }

    return (2 * overlap) / (Math.max(1, a.length - 1) + Math.max(1, b.length - 1));
  }

  /** Transactions per status for statistics. */
  async statusCounts(financialAccountIds: string[]) {
    if (financialAccountIds.length === 0) {
      return [];
    }

    return (
      (await this.dataSource
        .getRepository(AccountingBankTransactionEntity)
        .createQueryBuilder('t')
        .select('t.match_status', 'status')
        .addSelect('COUNT(*)::int', 'count')
        // In the functional currency at the booking date (accounts can hold other currencies); without a rate the
        // transaction is left out of the amount (the count still includes it).
        .addSelect(
          'COALESCE(SUM(billing_fx_convert(t.amount, t.currency, :fxTarget, t.booking_date)), 0)::float',
          'amount',
        )
        .where({ financialAccountId: In(financialAccountIds) })
        .setParameter('fxTarget', (this.config.getConfig().functionalCurrency || 'EUR').toUpperCase())
        .groupBy('t.match_status')
        .getRawMany()) as Array<{ status: string; count: number; amount: number }>
    );
  }

  /** Re-exported for the controller. */
  counterpartyTypes = CounterpartyType;
}

/** Exact amount match against the open balance or another amount that settles the document (dunning). */
function matchesDue(doc: OpenDoc, amount: number): boolean {
  return [doc.balance, ...(doc.dueAmounts ?? [])].some((due) => toCents(due) === toCents(amount));
}
