import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';

import { FileLocationsService } from './file-locations.service';

describe('FileLocationsService', () => {
  const updatedAt = new Date('2026-01-01T00:00:00Z');
  const file = (storage_key: string) => ({ storage_key, updated_at: updatedAt });
  /** Rows by the table a statement reads from. */
  const tables: Record<string, unknown[]> = {
    'billing_invoices i\n      INNER JOIN users': [
      { pdf_storage_key: 'inv-1.pdf', effort_report_storage_key: 'inv-1-report.pdf', created_at: updatedAt },
      { pdf_storage_key: null, effort_report_storage_key: 'inv-2-report.pdf', created_at: updatedAt },
    ],
    billing_invoice_void_documents: [file('void.pdf')],
    billing_invoice_credit_documents: [file('credit.pdf')],
    billing_offers: [
      { pdf_storage_key: 'off.pdf', confirmation_pdf_storage_key: 'off-OC.pdf', updated_at: updatedAt },
      { pdf_storage_key: 'off-2.pdf', confirmation_pdf_storage_key: null, updated_at: updatedAt },
    ],
    billing_supplier_invoices: [file('sup.pdf')],
    billing_datev_exports: [{ ...file('export.zip'), tenant_id: 'acme' }],
    billing_project_ticket_attachments: [file('ticket.png')],
    billing_inventory_movements: [file('put.pdf')],
    billing_accounting_bank_imports: [file('bank.csv')],
  };
  const query = jest.fn(async (sql: string, _params?: unknown[]) => {
    const table = Object.keys(tables).find((name) => sql.includes(`FROM ${name}`));

    return table ? tables[table] : [];
  });
  const service = new FileLocationsService({ query } as never);

  beforeEach(() => query.mockClear());

  it('lists the files of all topics of a tenant in a fixed order', async () => {
    const files = await service.listFiles('t1');

    expect(files.map(({ scope, storageKey }) => [scope, storageKey])).toEqual([
      [FileStorageScope.customerInvoices, 'inv-1.pdf'],
      [FileStorageScope.customerEffortReports, 'inv-1-report.pdf'],
      [FileStorageScope.customerEffortReports, 'inv-2-report.pdf'],
      [FileStorageScope.customerInvoices, 'void.pdf'],
      [FileStorageScope.customerInvoices, 'credit.pdf'],
      [FileStorageScope.customerOffers, 'off.pdf'],
      [FileStorageScope.customerOffers, 'off-OC.pdf'],
      [FileStorageScope.customerOffers, 'off-2.pdf'],
      [FileStorageScope.supplierInvoices, 'sup.pdf'],
      [FileStorageScope.datevExports, 'export.zip'],
      [FileStorageScope.projectTicketAttachments, 'ticket.png'],
      [FileStorageScope.inventoryDocuments, 'put.pdf'],
      [FileStorageScope.accountingImports, 'bank.csv'],
    ]);
    expect(files.every((entry) => entry.tenantId === 't1' && entry.updatedAt === updatedAt)).toBe(true);
  });

  it('asks every table only for the tenant', async () => {
    await service.listFiles('t1');

    expect(query.mock.calls.map(([, params]) => params)).toEqual([
      ['t1'],
      ['t1'],
      ['t1'],
      ['t1'],
      ['t1'],
      ['tenant', 't1', 'completed'],
      ['t1'],
      ['t1'],
      ['t1'],
    ]);
  });

  it('lists finished exports of all tenants with the tenant that created them', async () => {
    await expect(service.listUnifiedFiles()).resolves.toEqual([
      { tenantId: 'acme', scope: FileStorageScope.datevExports, storageKey: 'export.zip', updatedAt },
    ]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('billing_datev_exports'), ['unified', 'completed']);
  });
});
