export const ACCOUNTING_EXPORT_KINDS = ['journal_csv', 'trial_balance_csv', 'gdpdu', 'fec', 'saft', 'xaf'] as const;

/** These always cover all tenants. */
export const STATUTORY_ACCOUNTING_EXPORTS: readonly string[] = ['gdpdu', 'fec', 'saft', 'xaf'];
