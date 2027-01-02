/** What is switched on for the current tenant. The console shows its pages and fields accordingly. */
export interface BillingCapabilities {
  datevExportEnabled: boolean;
  unifiedExportAllowed: boolean;
  globalViewsAllowed: boolean;
  viewableTenants: string[];
  fileSigningEnabled: boolean;
  /** Accounting is switched on and everything it needs is set. */
  accountingEnabled: boolean;
  /** Functions of accounting for all tenants together. */
  accountingGlobalAccess: boolean;
  accountingCountry: string | null;
  /** Settings that are missing for accounting. Empty when it is on or not wanted. */
  accountingMissingPrerequisites: string[];
  /** Formats for e-invoices, and the default of the issuer. */
  einvoiceFormats: { format: string; label: string }[];
  einvoiceDefaultFormat: string;
  /** Documents can be sent as letters. */
  postalDelivery: { available: boolean; provider: string | null; providerName: string | null };
}

/** The part of one business area: `contributes: [CAPABILITIES(DatevCapabilities)]`. */
export interface CapabilitiesSource {
  listCapabilities(tenantId: string): Partial<BillingCapabilities>;
}
