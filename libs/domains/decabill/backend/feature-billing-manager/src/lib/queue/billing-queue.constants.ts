export const BILLING_QUEUE_NAME = 'billing';

export const AdminBillNowJobName = {
  COORDINATOR: 'admin-bill-now.coordinator',
  UNIT: 'admin-bill-now.unit',
} as const;

export const DatevExportJobName = {
  COORDINATOR: 'datev-export.coordinator',
  UNIT: 'datev-export.unit',
} as const;

/** Same job name as `BillingJobName.BACKORDER_RETRY_UNIT` of the billing manager app (handled by its processor). */
export const BackorderRetryJobName = {
  UNIT: 'backorder-retry.unit',
} as const;

export const VatIdValidationJobName = {
  UNIT: 'vat-id-validation.unit',
} as const;

export { PlanPriceMigrateJobName } from './plan-price-migrate.payload';

export const DunningJobName = {
  COORDINATOR: 'dunning.coordinator',
  UNIT: 'dunning.unit',
} as const;

export const SpoolerJobName = {
  COORDINATOR: 'spooler.coordinator',
  UNIT: 'spooler.unit',
} as const;

/** Signing reminders and expiry of documents (handled by the billing manager processor). */
export const DocumentSigningJobName = {
  REMINDERS_COORDINATOR: 'document-reminders.coordinator',
  REMINDERS_UNIT: 'document-reminders.unit',
  EXPIRATION_COORDINATOR: 'document-expiration.coordinator',
  EXPIRATION_UNIT: 'document-expiration.unit',
} as const;
