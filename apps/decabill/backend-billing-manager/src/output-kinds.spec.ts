import {
  DELIVERABLE_DOCUMENTS,
  type DeliverableDocumentKind,
  LETTERS_ADMIN_SCOPE,
  SPOOL_KINDS,
  type SpoolKind,
  SPOOLER_ADMIN_SCOPE,
} from '@decabill/output-api';

import { createRegistrations } from './registrations';

/** Jobs of older versions are still in the database and in the queue, so none of this may ever change. */
const SCOPES_BY_KIND: Record<string, string[]> = {
  'document.send': ['invoices:admin'],
  'print.inventory_labels': ['inventory:admin'],
  'print.inventory_movement': ['inventory:admin'],
  'print.project_effort_report': ['projects:admin'],
  'print.invoice_document': ['invoices:admin'],
  'print.dunning_notice': ['dunning:admin'],
  'print.collection_case_file': ['collection:admin'],
  'print.offer_document': ['offers:admin'],
  'print.supplier_invoice_document': ['supplier_invoices:admin'],
  'export.datev_download': ['datev:admin'],
  'export.accounting': ['accounting_audit:admin'],
  'export.accounting_vat_return': ['accounting_audit:admin'],
  'print.accounting_receipt': ['accounting_audit:admin'],
  'print.accounting_import_file': ['accounting_audit:admin'],
  'export.cost_center_journal': ['cost_centers:admin'],
  'print.vehicle_logbook': ['vehicle_trips:admin'],
  'print.vehicle_accident_report': ['vehicles:admin'],
  'print.vehicle_attachment': ['vehicles:admin'],
  'print.signed_document': ['documents:admin'],
};
/** An order confirmation is an offer, but it has always asked for the permission of invoices. */
const SCOPE_BY_DOCUMENT: Record<string, string> = {
  invoice: 'invoices:admin',
  credit_note: 'invoices:admin',
  offer: 'offers:admin',
  dunning_notice: 'dunning:admin',
  order_confirmation: 'invoices:admin',
  signed_document: 'documents:admin',
};

describe('what the spooler keeps across versions', () => {
  const set = createRegistrations();
  const listValues = <T>(id: string): T[] =>
    set.registrations.flatMap(({ contributes = [] }) =>
      contributes.filter(({ type }) => type === id).map(({ value }) => value as T),
    );
  const kinds = listValues<SpoolKind>(SPOOL_KINDS.id);
  const documents = listValues<DeliverableDocumentKind>(DELIVERABLE_DOCUMENTS.id);

  it('has one area for each kind of job, with its permissions', () => {
    expect(kinds.map(({ kind, scopes }) => [kind, scopes]).sort()).toEqual(Object.entries(SCOPES_BY_KIND).sort());
  });

  it('has one area for each document that is sent, with its permission', () => {
    expect(documents.map(({ type, scope }) => [type, scope]).sort()).toEqual(Object.entries(SCOPE_BY_DOCUMENT).sort());
  });

  it('has the names of the documents in the titles of jobs', () => {
    expect(Object.fromEntries(documents.map(({ type, title }) => [type, title]))).toEqual({
      invoice: 'Invoice',
      credit_note: 'Credit note',
      offer: 'Offer',
      dunning_notice: 'Dunning notice',
      order_confirmation: 'Order confirmation',
      signed_document: 'Signed document',
    });
  });

  it('keeps the permissions for the spooler and for letters', () => {
    expect([SPOOLER_ADMIN_SCOPE, LETTERS_ADMIN_SCOPE]).toEqual(['spooler:admin', 'letters:admin']);
    expect(set.scopes).toEqual(expect.arrayContaining(['spooler:admin', 'letters:admin']));
  });
});
