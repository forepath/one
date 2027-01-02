import { AccountingAccountRole as R } from '@forepath/decabill/backend/util-contributor-host';
import { fromCents, toCents } from '@forepath/shared/shared/util-currency';
import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import {
  JournalEntryKind,
  JournalLinkRole,
  JournalLinkType,
  JournalSourceType,
} from '../constants/accounting.constants';

import { AccountingChartService } from './accounting-chart.service';
import { AccountingJournalService } from './accounting-journal.service';

/** Roles of accounts that are cleared by a later movement (residues of foreign amounts are exchange differences). */
export const FX_CLEARING_ROLES: ReadonlySet<string> = new Set([R.CASH_IN_TRANSIT, R.PROCESSOR_CLEARING]);

export interface FxClearingInput {
  chartId: string;
  /** Ledger account numbers to check (clearing accounts touched by the triggering entry). */
  accountNumbers: string[];
  /** Original (foreign) currency of the movements. */
  currency: string;
  /** Booking date of the exchange difference (the date of the clearing movement). */
  date: string;
  tenantId: string | null;
  /** Entry that brought the balance to zero (idempotency and link). */
  triggerEntryId: string;
  sourceType: JournalSourceType;
  sourceId: string | null;
  documentNumber?: string | null;
}

/**
 * Clears exchange residues on clearing accounts (cash in transit, processor clearing): foreign movements are booked at
 * their own date's rate, so once the account's balance in the original currency (per tenant) is back to zero, the
 * remaining functional-currency balance is an exchange difference. It is booked to FX gain / loss (the roles the
 * settlement postings use) with a zero original amount, so the next check starts from a cleared account again.
 */
@Injectable()
export class AccountingFxClearingService {
  constructor(
    private readonly charts: AccountingChartService,
    private readonly journal: AccountingJournalService,
  ) {}

  async clearResidues(manager: EntityManager, input: FxClearingInput): Promise<string[]> {
    const currency = input.currency.trim().toUpperCase();
    const booked: string[] = [];

    for (const number of [...new Set(input.accountNumbers)].sort()) {
      const [row]: Array<{ original: string | null; functional: string | null }> = await manager.query(
        `SELECT COALESCE(SUM(l.original_amount), 0)::text AS original, COALESCE(SUM(l.debit - l.credit), 0)::text AS functional
           FROM billing_accounting_journal_lines l
           JOIN billing_accounting_accounts a ON a.id = l.account_id
          WHERE a.number = $1 AND UPPER(l.original_currency) = $2 AND l.tenant_id IS NOT DISTINCT FROM $3`,
        [number, currency, input.tenantId],
      );
      const residue = toCents(Number(row?.functional ?? 0));

      if (toCents(Number(row?.original ?? 0)) !== 0 || residue === 0) {
        continue;
      }

      const account = await this.charts.findAccountByNumber(input.chartId, number, manager);

      if (!account) {
        continue;
      }

      // A debit residue (asset worth less in the functional currency than booked) is a loss, a credit residue a gain.
      const counter = await this.charts.requireAccountByRole(
        input.chartId,
        residue > 0 ? R.FX_LOSS : R.FX_GAIN,
        manager,
      );
      const amount = fromCents(Math.abs(residue));
      const result = await this.journal.post(
        {
          documentDate: input.date,
          documentNumber: input.documentNumber ?? null,
          description: `Exchange difference ${currency} on ${number}`,
          kind: JournalEntryKind.AUTOMATIC,
          sourceType: input.sourceType,
          sourceId: input.sourceId,
          sourceEvent: 'fx_difference',
          idempotencyKey: `fx_residue:${input.triggerEntryId}:${number}`,
          tenantId: input.tenantId,
          currency,
          lines: [
            {
              accountId: account.id,
              ...(residue > 0 ? { credit: amount } : { debit: amount }),
              originalAmount: 0,
              originalCurrency: currency,
              tenantId: input.tenantId,
              description: 'Exchange difference',
            },
            {
              accountId: counter.id,
              ...(residue > 0 ? { debit: amount } : { credit: amount }),
              tenantId: input.tenantId,
            },
          ],
          links: [
            { linkType: JournalLinkType.JOURNAL_ENTRY, targetId: input.triggerEntryId, role: JournalLinkRole.RELATED },
          ],
        },
        manager,
      );

      booked.push(result.entry.id);
    }

    return booked;
  }
}
