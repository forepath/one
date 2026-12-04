import type { SpoolJobEntity } from './entities/spool-job.entity';
import { SpoolJobKind } from './spooler.constants';

/**
 * Domain scopes a token needs (besides `spooler:admin`) to act on a job: the same scopes the route that created the
 * job requires, so the spooler never lets a token re-send a document, post a letter or read a printout it could not
 * have produced itself.
 */
export function requiredScopesForSpoolJob(job: Pick<SpoolJobEntity, 'kind' | 'documentType' | 'payload'>): string[] {
  switch (job.kind) {
    case SpoolJobKind.DOCUMENT_SEND: {
      const domain =
        job.documentType === 'offer'
          ? 'offers:admin'
          : job.documentType === 'dunning_notice'
            ? 'dunning:admin'
            : 'invoices:admin';

      return job.payload?.['channel'] === 'letter' ? [domain, 'letters:admin'] : [domain];
    }

    case SpoolJobKind.INVENTORY_LABELS:
    case SpoolJobKind.INVENTORY_MOVEMENT:
      return ['inventory:admin'];
    case SpoolJobKind.PROJECT_EFFORT_REPORT:
      return ['projects:admin'];
    case SpoolJobKind.INVOICE_DOCUMENT:
      return ['invoices:admin'];
    case SpoolJobKind.DUNNING_NOTICE:
      return ['dunning:admin'];
    case SpoolJobKind.COLLECTION_CASE_FILE:
      return ['collection:admin'];
    case SpoolJobKind.OFFER_DOCUMENT:
      return ['offers:admin'];
    case SpoolJobKind.SUPPLIER_INVOICE_DOCUMENT:
      return ['supplier_invoices:admin'];
    case SpoolJobKind.DATEV_EXPORT_DOWNLOAD:
      return ['datev:admin'];
    case SpoolJobKind.ACCOUNTING_EXPORT:
    case SpoolJobKind.ACCOUNTING_VAT_RETURN:
    case SpoolJobKind.ACCOUNTING_RECEIPT:
    case SpoolJobKind.ACCOUNTING_IMPORT_FILE:
      return ['accounting_audit:admin'];
    case SpoolJobKind.COST_CENTER_JOURNAL:
      return ['cost_centers:admin'];
    case SpoolJobKind.VEHICLE_LOGBOOK:
      return ['vehicle_trips:admin'];
    case SpoolJobKind.VEHICLE_ACCIDENT_REPORT:
    case SpoolJobKind.VEHICLE_ATTACHMENT:
      return ['vehicles:admin'];
    default:
      // Unknown kinds are never actionable by tokens (fail closed).
      return ['billing:admin', 'spooler:admin', '__unknown_spool_kind__:admin'];
  }
}
