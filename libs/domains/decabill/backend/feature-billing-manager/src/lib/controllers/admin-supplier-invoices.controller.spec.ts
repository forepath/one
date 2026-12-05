import { SUPPLIER_DOCUMENT_UPLOAD } from './admin-supplier-invoices.controller';

describe('AdminSupplierInvoicesController upload limits', () => {
  it('caps supplier documents at 15 MiB and allows one file per request', () => {
    expect(SUPPLIER_DOCUMENT_UPLOAD.limits.fileSize).toBe(15 * 1024 * 1024);
    expect(SUPPLIER_DOCUMENT_UPLOAD.limits.files).toBe(1);
    // Line items arrive as one JSON field.
    expect(SUPPLIER_DOCUMENT_UPLOAD.limits.fieldSize).toBe(2 * 1024 * 1024);
  });
});
