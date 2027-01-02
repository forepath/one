export const ACCOUNTING_SCOPES = [
  // Accounting is admin-only (role-gated). Two resources keep a read-only token possible:
  // accounting_audit = read journal, ledgers, reports, statements, VAT returns, exports (auditors / tax advisors);
  // accounting = write: postings, imports, reconciliation, closing, charts and settings.
  'accounting_audit:admin',
  'accounting:admin',
] as const;
