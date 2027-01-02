export interface DocumentCurrencyCount {
  readonly currency: string;
  readonly count: number;
}

/** Where the installation uses which currencies. */
export interface CurrencyUsageApi {
  /** Invoices, supplier invoices, offers and projects of a tenant, counted by currency. */
  listTenantDocumentCurrencies(tenantId: string): Promise<DocumentCurrencyCount[]>;
  /** Whether a document, price, customer or active provider of any tenant uses another currency than EUR. */
  needsForeignRates(): Promise<boolean>;
}

/** Answered by whoever owns the customers. */
export interface CustomerCurrenciesInUseApi {
  /** Currencies other than EUR of the customers of the current tenant, with its default currency. Sorted. */
  listInUse(): Promise<string[]>;
}
