import { getMissingPatScopes } from '@forepath/identity/backend';

import type { SpoolJobEntity } from './entities/spool-job.entity';
import { SPOOL_JOB_KINDS, SpoolJobKind } from './spooler.constants';

/** Document types of sends with their own domain scope; every other document type is an invoice document. */
export const SPOOL_SEND_NON_INVOICE_DOCUMENT_TYPES = ['offer', 'dunning_notice', 'signed_document'] as const;

/**
 * Jobs a token may see on the Spooler page: the kinds it holds the domain scopes for, and the document sends of the
 * document types it may send (letters only with `letters:admin`). Interactive sessions get no visibility filter.
 */
export interface SpoolJobVisibility {
  /** Kinds other than `document.send` that are fully visible. */
  kinds: SpoolJobKind[];
  /** Visible `document.send` jobs by document type (`invoice` = every type but offers and dunning notices). */
  sendDocumentTypes: Array<'invoice' | (typeof SPOOL_SEND_NON_INVOICE_DOCUMENT_TYPES)[number]>;
  /** Whether letter sends are visible (`letters:admin`). */
  letters: boolean;
}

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
            : job.documentType === 'signed_document'
              ? 'documents:admin'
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
    case SpoolJobKind.SIGNED_DOCUMENT:
      return ['documents:admin'];
    default:
      // Unknown kinds are never actionable by tokens (fail closed).
      return ['billing:admin', 'spooler:admin', '__unknown_spool_kind__:admin'];
  }
}

/** Visibility of spool jobs for a token with the granted scopes (see `SpoolJobVisibility`). */
export function spoolJobVisibilityForScopes(granted: readonly string[]): SpoolJobVisibility {
  const allowed = (job: Pick<SpoolJobEntity, 'kind' | 'documentType' | 'payload'>) =>
    getMissingPatScopes(granted, requiredScopesForSpoolJob(job)).length === 0;

  return {
    kinds: SPOOL_JOB_KINDS.filter(
      (kind) => kind !== SpoolJobKind.DOCUMENT_SEND && allowed({ kind, documentType: null, payload: {} }),
    ),
    sendDocumentTypes: (['invoice', ...SPOOL_SEND_NON_INVOICE_DOCUMENT_TYPES] as const).filter((documentType) =>
      allowed({ kind: SpoolJobKind.DOCUMENT_SEND, documentType, payload: {} }),
    ),
    letters: getMissingPatScopes(granted, ['letters:admin']).length === 0,
  };
}
