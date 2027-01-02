import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import type { AccountingAccountEntity } from '../../accounting/entities/accounting-account.entity';
import type { AccountingBankImportEntity } from '../../accounting/entities/accounting-bank-import.entity';
import type { AccountingBankTransactionEntity } from '../../accounting/entities/accounting-bank-transaction.entity';
import type { AccountingChartEntity } from '../../accounting/entities/accounting-chart.entity';
import type { AccountingFinancialAccountEntity } from '../../accounting/entities/accounting-financial-account.entity';
import type { AccountingFiscalYearEntity } from '../../accounting/entities/accounting-fiscal-year.entity';
import type { AccountingFixedAssetEntity } from '../../accounting/entities/accounting-fixed-asset.entity';
import type { AccountingJournalEntryEntity } from '../../accounting/entities/accounting-journal-entry.entity';
import type { AccountingPeriodEntity } from '../../accounting/entities/accounting-period.entity';
import type { AccountingPostingIssueEntity } from '../../accounting/entities/accounting-posting-issue.entity';
import type { AccountingVatReturnEntity } from '../../accounting/entities/accounting-vat-return.entity';
import type { DatevExportEntity } from '../../entities/datev-export.entity';
import type { BankMatchMode } from '../types/event-context.types';
import { toIsoString } from '../utils/event-values.utils';

import { toDatevExportPayload } from './accounting-event-payloads';

@Injectable()
export class AccountingEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publishDatevExport(
    type: 'datev_export.started' | 'datev_export.completed' | 'datev_export.failed',
    exportRecord: DatevExportEntity,
  ): void {
    this.events.publish(type, toDatevExportPayload(exportRecord));
  }

  publishDebtorRangeExhausted(payload: {
    tenantId: string;
    nextCandidate: number;
    rangeStart: number;
    rangeEnd: number;
    allocationScope: string;
  }): void {
    this.events.publish('datev.debtor_range_exhausted', {
      tenantId: payload.tenantId,
      nextCandidate: payload.nextCandidate,
      rangeStart: payload.rangeStart,
      rangeEnd: payload.rangeEnd,
      allocationScope: payload.allocationScope,
    });
  }

  publishCreditorRangeExhausted(payload: {
    tenantId: string;
    nextCandidate: number;
    rangeStart: number;
    rangeEnd: number;
    allocationScope: string;
  }): void {
    this.events.publish('datev.creditor_range_exhausted', {
      tenantId: payload.tenantId,
      nextCandidate: payload.nextCandidate,
      rangeStart: payload.rangeStart,
      rangeEnd: payload.rangeEnd,
      allocationScope: payload.allocationScope,
    });
  }

  publishSupplierCreditorAllocated(payload: { tenantId: string; supplierId: string; creditorNumber: number }): void {
    this.events.publish('supplier_creditor.allocated', payload);
  }

  /** Manual journal entry posted or reversed. Description and line texts are never included. */
  publishAccountingJournalEntry(
    type: 'accounting.journal_entry.posted' | 'accounting.journal_entry.reversed',
    entry: Pick<
      AccountingJournalEntryEntity,
      | 'id'
      | 'entryNumber'
      | 'fiscalYearId'
      | 'periodId'
      | 'postingDate'
      | 'documentDate'
      | 'documentNumber'
      | 'kind'
      | 'sourceType'
      | 'currency'
      | 'total'
      | 'tenantId'
      | 'reversalOfEntryId'
      | 'createdByUserId'
    >,
  ): void {
    this.events.publishInTenant(entry.tenantId ?? null, type, {
      entryId: entry.id,
      entryNumber: entry.entryNumber,
      fiscalYearId: entry.fiscalYearId,
      periodId: entry.periodId,
      postingDate: entry.postingDate,
      documentDate: entry.documentDate,
      documentNumber: entry.documentNumber ?? null,
      kind: entry.kind,
      sourceType: entry.sourceType,
      currency: entry.currency,
      total: Number(entry.total),
      reversalOfEntryId: entry.reversalOfEntryId ?? null,
      createdByUserId: entry.createdByUserId ?? null,
    });
  }

  /** Posting issue recorded (first failed attempt) or resolved. The error text is never included. */
  publishAccountingPostingIssue(
    type: 'accounting.posting_issue.created' | 'accounting.posting_issue.resolved',
    issue: Pick<
      AccountingPostingIssueEntity,
      'id' | 'sourceType' | 'sourceId' | 'sourceEvent' | 'tenantId' | 'attempts' | 'resolvedAt'
    >,
  ): void {
    this.events.publishInTenant(issue.tenantId ?? null, type, {
      issueId: issue.id,
      sourceType: issue.sourceType,
      sourceId: issue.sourceId,
      sourceEvent: issue.sourceEvent,
      attempts: issue.attempts,
      resolvedAt: toIsoString(issue.resolvedAt ?? null),
    });
  }

  /** Bank statement import finished, failed or was rolled back. No file name, contents or parser messages. */
  publishAccountingBankImport(
    type: 'accounting.bank_import.completed' | 'accounting.bank_import.failed' | 'accounting.bank_import.rolled_back',
    record: Pick<
      AccountingBankImportEntity,
      | 'id'
      | 'tenantId'
      | 'financialAccountId'
      | 'format'
      | 'status'
      | 'statementCount'
      | 'transactionCount'
      | 'duplicateCount'
      | 'matchedCount'
      | 'uploadedByUserId'
      | 'completedAt'
    >,
  ): void {
    this.events.publishInTenant(record.tenantId ?? null, type, {
      importId: record.id,
      financialAccountId: record.financialAccountId ?? null,
      format: record.format ?? null,
      status: record.status,
      statementCount: record.statementCount,
      transactionCount: record.transactionCount,
      duplicateCount: record.duplicateCount,
      matchedCount: record.matchedCount,
      uploadedByUserId: record.uploadedByUserId ?? null,
      completedAt: toIsoString(record.completedAt ?? null),
    });
  }

  /**
   * Bank line matched, unmatched or ignored. Counterparty name, IBAN and purpose texts are never included; `targets`
   * list the matched documents / ledger accounts (`{ type, id }`).
   */
  publishAccountingBankTransaction(
    type:
      | 'accounting.bank_transaction.matched'
      | 'accounting.bank_transaction.unmatched'
      | 'accounting.bank_transaction.ignored',
    tx: Pick<
      AccountingBankTransactionEntity,
      | 'id'
      | 'tenantId'
      | 'financialAccountId'
      | 'importId'
      | 'bookingDate'
      | 'valueDate'
      | 'amount'
      | 'currency'
      | 'matchStatus'
      | 'journalEntryId'
    >,
    context: {
      matchMode?: BankMatchMode | null;
      targets?: Array<{ type: string; id: string }>;
      userId?: string | null;
    } = {},
  ): void {
    this.events.publishInTenant(tx.tenantId ?? null, type, {
      transactionId: tx.id,
      financialAccountId: tx.financialAccountId,
      importId: tx.importId,
      bookingDate: tx.bookingDate,
      valueDate: tx.valueDate ?? null,
      amount: Number(tx.amount),
      currency: tx.currency,
      matchStatus: tx.matchStatus,
      matchMode: context.matchMode ?? null,
      targets: (context.targets ?? []).map((target) => ({ type: target.type, id: target.id })),
      journalEntryId: tx.journalEntryId ?? null,
      userId: context.userId ?? null,
    });
  }

  /** Processor balance sync failed for a financial account (generic code only, no provider message). */
  publishAccountingFinancialAccountSyncFailed(
    account: Pick<
      AccountingFinancialAccountEntity,
      'id' | 'tenantId' | 'kind' | 'processor' | 'currency' | 'lastSyncedAt'
    >,
    errorCode: string,
  ): void {
    this.events.publishInTenant(account.tenantId ?? null, 'accounting.financial_account.sync_failed', {
      financialAccountId: account.id,
      kind: account.kind,
      processor: account.processor ?? null,
      currency: account.currency,
      lastSyncedAt: toIsoString(account.lastSyncedAt ?? null),
      errorCode,
    });
  }

  publishAccountingPeriodLocked(
    period: Pick<
      AccountingPeriodEntity,
      'id' | 'fiscalYearId' | 'periodIndex' | 'startDate' | 'endDate' | 'status' | 'lockedAt' | 'lockedByUserId'
    >,
  ): void {
    this.events.publish('accounting.period.locked', {
      periodId: period.id,
      fiscalYearId: period.fiscalYearId,
      periodIndex: period.periodIndex,
      startDate: period.startDate,
      endDate: period.endDate,
      status: period.status,
      lockedAt: toIsoString(period.lockedAt ?? null),
      lockedByUserId: period.lockedByUserId ?? null,
    });
  }

  publishAccountingFiscalYear(
    type: 'accounting.fiscal_year.opened' | 'accounting.fiscal_year.closed',
    year: Pick<
      AccountingFiscalYearEntity,
      'id' | 'name' | 'startDate' | 'endDate' | 'chartId' | 'status' | 'closedAt' | 'closedByUserId'
    >,
  ): void {
    this.events.publish(type, {
      fiscalYearId: year.id,
      name: year.name,
      startDate: year.startDate,
      endDate: year.endDate,
      chartId: year.chartId,
      status: year.status,
      closedAt: toIsoString(year.closedAt ?? null),
      closedByUserId: year.closedByUserId ?? null,
    });
  }

  /** VAT return computed, submitted or paid. Figures, filing reference and notes are never included. */
  publishAccountingVatReturn(
    type: 'accounting.vat_return.computed' | 'accounting.vat_return.submitted' | 'accounting.vat_return.paid',
    vatReturn: Pick<
      AccountingVatReturnEntity,
      | 'id'
      | 'definitionKey'
      | 'periodStart'
      | 'periodEnd'
      | 'status'
      | 'vatBasis'
      | 'currency'
      | 'resultAmount'
      | 'functionalResultAmount'
      | 'computedAt'
      | 'submittedAt'
      | 'paymentEntryId'
    >,
  ): void {
    this.events.publish(type, {
      vatReturnId: vatReturn.id,
      definitionKey: vatReturn.definitionKey,
      periodStart: vatReturn.periodStart,
      periodEnd: vatReturn.periodEnd,
      status: vatReturn.status,
      vatBasis: vatReturn.vatBasis,
      currency: vatReturn.currency ?? null,
      resultAmount: vatReturn.resultAmount != null ? Number(vatReturn.resultAmount) : null,
      functionalResultAmount:
        vatReturn.functionalResultAmount != null ? Number(vatReturn.functionalResultAmount) : null,
      computedAt: toIsoString(vatReturn.computedAt ?? null),
      submittedAt: toIsoString(vatReturn.submittedAt ?? null),
      paymentEntryId: vatReturn.paymentEntryId ?? null,
    });
  }

  /** Ledger account lifecycle. Names and descriptions (admin-entered text) are never included. */
  publishAccountingAccount(
    type: 'accounting.account.created' | 'accounting.account.updated' | 'accounting.account.deleted',
    account: Pick<AccountingAccountEntity, 'id' | 'chartId' | 'number' | 'type' | 'role' | 'isActive' | 'isAutomatic'>,
  ): void {
    this.events.publish(type, {
      accountId: account.id,
      chartId: account.chartId,
      number: account.number,
      type: account.type,
      role: account.role ?? null,
      isActive: account.isActive,
      isAutomatic: account.isAutomatic,
    });
  }

  publishAccountingChart(
    type: 'accounting.chart.created' | 'accounting.chart.accounts_imported',
    chart: Pick<AccountingChartEntity, 'id' | 'code' | 'country' | 'templateKey' | 'accountLength'>,
    context: { count?: number } = {},
  ): void {
    this.events.publish(type, {
      chartId: chart.id,
      code: chart.code,
      country: chart.country ?? null,
      templateKey: chart.templateKey ?? null,
      accountLength: chart.accountLength,
      ...(type === 'accounting.chart.accounts_imported' ? { count: context.count ?? 0 } : {}),
    });
  }

  /** Fixed asset created or disposed. Name and note are never included. */
  publishAccountingFixedAsset(
    type: 'accounting.fixed_asset.created' | 'accounting.fixed_asset.disposed',
    asset: Pick<
      AccountingFixedAssetEntity,
      | 'id'
      | 'tenantId'
      | 'assetNumber'
      | 'acquisitionDate'
      | 'acquisitionCost'
      | 'method'
      | 'usefulLifeMonths'
      | 'assetAccountNumber'
      | 'residualValue'
      | 'accumulatedDepreciation'
      | 'depreciatedThrough'
      | 'status'
      | 'supplierInvoiceId'
      | 'disposalDate'
      | 'disposalProceeds'
    >,
  ): void {
    this.events.publishInTenant(asset.tenantId ?? null, type, {
      assetId: asset.id,
      assetNumber: asset.assetNumber,
      acquisitionDate: asset.acquisitionDate,
      acquisitionCost: Number(asset.acquisitionCost),
      method: asset.method,
      usefulLifeMonths: asset.usefulLifeMonths,
      assetAccountNumber: asset.assetAccountNumber,
      residualValue: Number(asset.residualValue),
      accumulatedDepreciation: Number(asset.accumulatedDepreciation),
      depreciatedThrough: asset.depreciatedThrough ?? null,
      status: asset.status,
      supplierInvoiceId: asset.supplierInvoiceId ?? null,
      disposalDate: asset.disposalDate ?? null,
      disposalProceeds: asset.disposalProceeds != null ? Number(asset.disposalProceeds) : null,
    });
  }

  /** Depreciation run booked (only when it booked anything). Amount in the functional currency. */
  publishAccountingDepreciationBooked(run: {
    through: string;
    assetCount: number;
    amount: number;
    currency: string;
    userId?: string | null;
  }): void {
    this.events.publish('accounting.depreciation.booked', {
      through: run.through,
      assetCount: run.assetCount,
      amount: run.amount,
      currency: run.currency,
      userId: run.userId ?? null,
    });
  }
}
