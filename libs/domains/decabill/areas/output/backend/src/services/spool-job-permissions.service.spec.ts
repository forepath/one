import { SpoolJobPermissionsService } from './spool-job-permissions.service';

describe('SpoolJobPermissionsService', () => {
  const kinds: Record<string, string[]> = {
    'document.send': ['invoices:admin'],
    'print.offer_document': ['offers:admin'],
    'print.inventory_labels': ['inventory:admin'],
  };
  const documents: Record<string, string> = {
    invoice: 'invoices:admin',
    credit_note: 'invoices:admin',
    offer: 'offers:admin',
    order_confirmation: 'invoices:admin',
    signed_document: 'documents:admin',
  };
  const permissions = new SpoolJobPermissionsService(
    { find: (kind: string) => (kinds[kind] ? { scopes: kinds[kind] } : null) } as never,
    { find: (type: string) => (documents[type] ? { scope: documents[type] } : null) } as never,
  );
  const scopesOf = (kind: string, documentType?: string, channel?: string) =>
    permissions.listScopes({ kind, documentType, payload: { channel } } as never);
  const nobody = ['billing:admin', 'spooler:admin', '__unknown_spool_kind__:admin'];

  it('are the ones of the route that creates the job', () => {
    expect(scopesOf('print.offer_document')).toEqual(['offers:admin']);
    expect(scopesOf('document.send', 'offer', 'email')).toEqual(['offers:admin']);
    expect(scopesOf('document.send', 'offer', 'letter')).toEqual(['offers:admin', 'letters:admin']);
  });

  it('count documents that nobody has ever known as invoices', () => {
    expect(scopesOf('document.send')).toEqual(['invoices:admin']);
    expect(scopesOf('document.send', 'something_else')).toEqual(['invoices:admin']);
  });

  it('leave out kinds and documents whose area is missing', () => {
    expect(scopesOf('print.vehicle_logbook')).toEqual(nobody);
    expect(scopesOf('document.send', 'dunning_notice')).toEqual(nobody);
  });

  it('limit what a token sees', () => {
    const ownScopeDocumentTypes = ['offer', 'dunning_notice', 'signed_document'];

    expect(permissions.getVisibility(['spooler:admin', 'offers:admin'])).toEqual({
      kinds: ['print.offer_document'],
      sendDocumentTypes: ['offer'],
      ownScopeDocumentTypes,
      letters: false,
    });
    expect(permissions.getVisibility(['invoices:admin', 'letters:admin'])).toEqual({
      kinds: [],
      sendDocumentTypes: ['invoice'],
      ownScopeDocumentTypes,
      letters: true,
    });
  });
});
