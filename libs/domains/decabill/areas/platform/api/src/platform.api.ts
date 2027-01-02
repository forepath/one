import type { AuditLogEntry, AuditLogPage } from './types/audit-logs.types';
import type { DocumentBranding } from './types/document-branding.types';
import type { IssuerProfile } from './types/issuer.types';
import type { DocumentLanguage, LanguageCarrier } from './types/output-language.types';
import type { ProviderSettingsSource } from './types/provider-settings.types';

/** Log of what administrators and jobs did. */
export interface AuditLogsApi {
  log(entry: AuditLogEntry): Promise<void>;
  /** The newest entries first. */
  listForInvoice(invoiceId: string, limit: number, offset: number): Promise<AuditLogPage>;
  listForOffer(offerId: string, limit: number, offset: number): Promise<AuditLogPage>;
  listForSupplierInvoice(supplierInvoiceId: string, limit: number, offset: number): Promise<AuditLogPage>;
}

export interface TenantsApi {
  getConfiguredTenants(): readonly string[];
  isValidTenant(tenantId: string): boolean;
  /** Address of the console that the customers of a tenant use, without a slash at the end. */
  getFrontendUrlForTenant(tenantId: string): string;
  /** The tenants whose administrators may see all tenants. */
  listGlobalViewTenants(): readonly string[];
  isGlobalViewsAllowed(tenantId: string): boolean;
  /** The tenant to show: the wished one if that is allowed, and without a wish the tenant of the request. */
  resolveViewTenant(viewTenantId?: string | null): string;
}

/** All answers are for the current tenant. */
export interface IssuerProfilesApi {
  getConfig(): IssuerProfile;
  /** Throws when name, VAT id or address are missing. */
  assertConfigured(): void;
  /** `null` while no name is set. */
  findIssuerName(): string | null;
  /** Two-letter code in upper case, `DE` while none is set. */
  getCountry(): string;
}

/** In which language documents and emails are written. All answers are for the current tenant. */
export interface OutputLanguageApi {
  defaultLanguage(): DocumentLanguage;
  /** The language of a customer or employee profile, or the default. */
  forProfile(profile: LanguageCarrier | null | undefined): DocumentLanguage;
  forCustomer(userId: string | null | undefined): Promise<DocumentLanguage>;
  forEmployee(userId: string | null | undefined): Promise<DocumentLanguage>;
  /** The language that something was written in. Without one it is from before there were several: English. */
  ofRecord(record: LanguageCarrier | null | undefined): DocumentLanguage;
  /** A text of the settings in a language, otherwise the one for all languages. Empty when there is none. */
  localizedSetting(key: string, language: DocumentLanguage): string;
}

export interface DocumentBrandingApi {
  getBranding(): DocumentBranding;
}

/** Settings that are only known when the providers and add-ons are loaded. */
export interface ProviderSettingsApi {
  /**
   * Adds the settings to the settings page. Keys that concern the installation itself are refused, `knownKeys` are
   * left as they are.
   */
  register(sources: readonly ProviderSettingsSource[], knownKeys: readonly string[]): Promise<void>;
}
