import type { BillingCapabilities } from '../types/capabilities.types';

/** The fields of the answer, in this order. */
export const CAPABILITY_KEYS = [
  'datevExportEnabled',
  'unifiedExportAllowed',
  'globalViewsAllowed',
  'viewableTenants',
  'fileSigningEnabled',
  'accountingEnabled',
  'accountingGlobalAccess',
  'accountingCountry',
  'accountingMissingPrerequisites',
  'einvoiceFormats',
  'einvoiceDefaultFormat',
  'postalDelivery',
] as const satisfies readonly (keyof BillingCapabilities)[];
