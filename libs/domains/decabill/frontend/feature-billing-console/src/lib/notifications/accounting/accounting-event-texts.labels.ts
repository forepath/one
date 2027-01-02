import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

/** A function, so that the translations are loaded before `$localize` runs. */
export function accountingEventTexts(): WebhookEventTexts {
  return {
    'accounting.account.created': {
      label: $localize`:@@webhookEvent-accounting-account-created-label:Ledger account created`,
      description: $localize`:@@webhookEvent-accounting-account-created-description:A ledger account was added to a chart of accounts.`,
    },
    'accounting.account.deleted': {
      label: $localize`:@@webhookEvent-accounting-account-deleted-label:Ledger account deleted`,
      description: $localize`:@@webhookEvent-accounting-account-deleted-description:A ledger account was removed from a chart of accounts.`,
    },
    'accounting.account.updated': {
      label: $localize`:@@webhookEvent-accounting-account-updated-label:Ledger account updated`,
      description: $localize`:@@webhookEvent-accounting-account-updated-description:A ledger account of a chart of accounts was changed.`,
    },
    'accounting.bank_import.completed': {
      label: $localize`:@@webhookEvent-accounting-bank_import-completed-label:Bank statement import completed`,
      description: $localize`:@@webhookEvent-accounting-bank_import-completed-description:A bank statement file was imported and its transactions are ready for matching.`,
    },
    'accounting.bank_import.failed': {
      label: $localize`:@@webhookEvent-accounting-bank_import-failed-label:Bank statement import failed`,
      description: $localize`:@@webhookEvent-accounting-bank_import-failed-description:A bank statement file could not be imported.`,
    },
    'accounting.bank_import.rolled_back': {
      label: $localize`:@@webhookEvent-accounting-bank_import-rolled_back-label:Bank statement import rolled back`,
      description: $localize`:@@webhookEvent-accounting-bank_import-rolled_back-description:A bank statement import was rolled back and its transactions were removed.`,
    },
    'accounting.bank_transaction.ignored': {
      label: $localize`:@@webhookEvent-accounting-bank_transaction-ignored-label:Bank transaction ignored`,
      description: $localize`:@@webhookEvent-accounting-bank_transaction-ignored-description:A bank transaction was marked as ignored and will not be matched or posted.`,
    },
    'accounting.bank_transaction.matched': {
      label: $localize`:@@webhookEvent-accounting-bank_transaction-matched-label:Bank transaction matched`,
      description: $localize`:@@webhookEvent-accounting-bank_transaction-matched-description:A bank transaction was matched to an invoice, supplier invoice or ledger account.`,
    },
    'accounting.bank_transaction.unmatched': {
      label: $localize`:@@webhookEvent-accounting-bank_transaction-unmatched-label:Bank transaction unmatched`,
      description: $localize`:@@webhookEvent-accounting-bank_transaction-unmatched-description:The match of a bank transaction was removed, so it is open again.`,
    },
    'accounting.chart.accounts_imported': {
      label: $localize`:@@webhookEvent-accounting-chart-accounts_imported-label:Accounts imported into chart`,
      description: $localize`:@@webhookEvent-accounting-chart-accounts_imported-description:Ledger accounts were imported into a chart of accounts.`,
    },
    'accounting.chart.created': {
      label: $localize`:@@webhookEvent-accounting-chart-created-label:Chart of accounts created`,
      description: $localize`:@@webhookEvent-accounting-chart-created-description:A chart of accounts was created.`,
    },
    'accounting.depreciation.booked': {
      label: $localize`:@@webhookEvent-accounting-depreciation-booked-label:Depreciation booked`,
      description: $localize`:@@webhookEvent-accounting-depreciation-booked-description:Scheduled depreciation of fixed assets was posted to the journal.`,
    },
    'accounting.financial_account.sync_failed': {
      label: $localize`:@@webhookEvent-accounting-financial_account-sync_failed-label:Financial account sync failed`,
      description: $localize`:@@webhookEvent-accounting-financial_account-sync_failed-description:The balance of a bank or payment provider account could not be synchronized.`,
    },
    'accounting.fiscal_year.closed': {
      label: $localize`:@@webhookEvent-accounting-fiscal_year-closed-label:Fiscal year closed`,
      description: $localize`:@@webhookEvent-accounting-fiscal_year-closed-description:A fiscal year was closed and its balances were carried forward.`,
    },
    'accounting.fiscal_year.opened': {
      label: $localize`:@@webhookEvent-accounting-fiscal_year-opened-label:Fiscal year opened`,
      description: $localize`:@@webhookEvent-accounting-fiscal_year-opened-description:A new fiscal year was opened for bookkeeping.`,
    },
    'accounting.fixed_asset.created': {
      label: $localize`:@@webhookEvent-accounting-fixed_asset-created-label:Fixed asset created`,
      description: $localize`:@@webhookEvent-accounting-fixed_asset-created-description:A fixed asset was added to the asset register.`,
    },
    'accounting.fixed_asset.disposed': {
      label: $localize`:@@webhookEvent-accounting-fixed_asset-disposed-label:Fixed asset disposed`,
      description: $localize`:@@webhookEvent-accounting-fixed_asset-disposed-description:The disposal of a fixed asset was posted and it left the asset register.`,
    },
    'accounting.journal_entry.posted': {
      label: $localize`:@@webhookEvent-accounting-journal_entry-posted-label:Journal entry posted`,
      description: $localize`:@@webhookEvent-accounting-journal_entry-posted-description:A journal entry was posted to the ledger.`,
    },
    'accounting.journal_entry.reversed': {
      label: $localize`:@@webhookEvent-accounting-journal_entry-reversed-label:Journal entry reversed`,
      description: $localize`:@@webhookEvent-accounting-journal_entry-reversed-description:A posted journal entry was reversed by a counter entry.`,
    },
    'accounting.period.locked': {
      label: $localize`:@@webhookEvent-accounting-period-locked-label:Accounting period locked`,
      description: $localize`:@@webhookEvent-accounting-period-locked-description:An accounting period was locked, so no further entries can be posted into it.`,
    },
    'accounting.posting_issue.created': {
      label: $localize`:@@webhookEvent-accounting-posting_issue-created-label:Posting issue created`,
      description: $localize`:@@webhookEvent-accounting-posting_issue-created-description:A document could not be posted automatically and needs attention.`,
    },
    'accounting.posting_issue.resolved': {
      label: $localize`:@@webhookEvent-accounting-posting_issue-resolved-label:Posting issue resolved`,
      description: $localize`:@@webhookEvent-accounting-posting_issue-resolved-description:A posting issue was resolved and the document is now posted or dismissed.`,
    },
    'accounting.vat_return.computed': {
      label: $localize`:@@webhookEvent-accounting-vat_return-computed-label:VAT return computed`,
      description: $localize`:@@webhookEvent-accounting-vat_return-computed-description:A VAT return was computed for a reporting period.`,
    },
    'accounting.vat_return.paid': {
      label: $localize`:@@webhookEvent-accounting-vat_return-paid-label:VAT return paid`,
      description: $localize`:@@webhookEvent-accounting-vat_return-paid-description:A VAT return was marked as paid.`,
    },
    'accounting.vat_return.submitted': {
      label: $localize`:@@webhookEvent-accounting-vat_return-submitted-label:VAT return submitted`,
      description: $localize`:@@webhookEvent-accounting-vat_return-submitted-description:A VAT return was marked as submitted to the tax office.`,
    },
    'datev.creditor_range_exhausted': {
      label: $localize`:@@webhookEvent-datev-creditor_range_exhausted-label:DATEV creditor range exhausted`,
      description: $localize`:@@webhookEvent-datev-creditor_range_exhausted-description:No free creditor number is left in the configured DATEV creditor number range.`,
    },
    'datev.debtor_range_exhausted': {
      label: $localize`:@@webhookEvent-datev-debtor_range_exhausted-label:DATEV debtor range exhausted`,
      description: $localize`:@@webhookEvent-datev-debtor_range_exhausted-description:No free debtor number is left in the configured DATEV debtor number range.`,
    },
    'datev_export.completed': {
      label: $localize`:@@webhookEvent-datev_export-completed-label:DATEV export completed`,
      description: $localize`:@@webhookEvent-datev_export-completed-description:A DATEV export finished and is ready for download.`,
    },
    'datev_export.failed': {
      label: $localize`:@@webhookEvent-datev_export-failed-label:DATEV export failed`,
      description: $localize`:@@webhookEvent-datev_export-failed-description:A DATEV export could not be created.`,
    },
    'datev_export.started': {
      label: $localize`:@@webhookEvent-datev_export-started-label:DATEV export started`,
      description: $localize`:@@webhookEvent-datev_export-started-description:A DATEV export was started.`,
    },
    'supplier_creditor.allocated': {
      label: $localize`:@@webhookEvent-supplier_creditor-allocated-label:Supplier creditor account assigned`,
      description: $localize`:@@webhookEvent-supplier_creditor-allocated-description:Sent when a DATEV creditor account number is assigned to a supplier.`,
    },
  };
}
