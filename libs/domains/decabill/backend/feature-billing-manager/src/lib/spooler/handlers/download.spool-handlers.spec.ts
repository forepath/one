// archiver ships ESM only; the export services are never executed here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { runWithTenantId } from '@forepath/shared/backend';
import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { NotFoundException } from '@nestjs/common';

import { createTestTenants } from '../../testing/tenants.testing';
import type { SpoolJobEntity } from '../entities/spool-job.entity';
import { SpoolPermanentError } from '../spool-kind-handler.interface';

import {
  AccountingExportSpoolHandler,
  CostCenterJournalSpoolHandler,
  InvoiceDocumentSpoolHandler,
  SpoolExportArchiveService,
} from './download.spool-handlers';

const job = (payload: Record<string, unknown>) => ({ payload }) as unknown as SpoolJobEntity;
const views = (allowed: string[]) =>
  createTestTenants({ isGlobalViewsAllowed: (t: string) => allowed.includes(t) }) as never;
const INVOICE = '11111111-1111-4111-8111-111111111111';

describe('download spool handlers', () => {
  it('invoice documents: validates input, maps a missing invoice to a permanent failure', async () => {
    const invoices = { findById: jest.fn(async () => null) };
    const handler = new InvoiceDocumentSpoolHandler(invoices as never, {} as never);

    await expect(handler.run(job({ invoiceId: 'nope' }))).rejects.toBeInstanceOf(SpoolPermanentError);
    await expect(handler.run(job({ invoiceId: INVOICE, variant: 'other' }))).rejects.toBeInstanceOf(
      SpoolPermanentError,
    );
    await expect(handler.run(job({ invoiceId: INVOICE, variant: 'void' }))).rejects.toBeInstanceOf(SpoolPermanentError);
  });

  it('invoice documents: renders the requested variant', async () => {
    const invoices = { findById: jest.fn(async () => ({ id: INVOICE, invoiceNumber: 'INV-1', subscriptionId: null })) };
    const service = {
      getVoidPdfBuffer: jest.fn(async () => Buffer.from('%PDF')),
      getStructuredEinvoice: jest.fn(async () => ({ xml: '<x/>', fileName: 'INV-1.xml' })),
    };
    const handler = new InvoiceDocumentSpoolHandler(invoices as never, service as never);

    expect((await handler.run(job({ invoiceId: INVOICE, variant: 'void' }))).output?.fileName).toBe('INV-1-void.pdf');
    expect((await handler.run(job({ invoiceId: INVOICE, variant: 'einvoice' }))).output?.contentType).toContain('xml');
    service.getVoidPdfBuffer.mockRejectedValueOnce(new NotFoundException('gone'));
    await expect(handler.run(job({ invoiceId: INVOICE, variant: 'void' }))).rejects.toBeInstanceOf(SpoolPermanentError);
  });

  it('accounting exports: statutory kinds need the all-tenants scope; files are archived', async () => {
    const config = { isEnabled: () => true };
    const exports = {
      export: jest.fn(async () => ({
        content: Buffer.from('x'),
        fileName: 'gdpdu.zip',
        contentType: 'application/zip',
      })),
    };
    const archive = { archive: jest.fn(async () => ({ storedFileId: 's', storageKey: 'k' })) };
    const handler = new AccountingExportSpoolHandler(
      config as never,
      views(['hq']),
      exports as never,
      archive as never,
    );

    await runWithTenantId('hq', async () => {
      await expect(
        handler.run(job({ exportKind: 'gdpdu', from: '2026-01-01', to: '2026-12-31' })),
      ).rejects.toBeInstanceOf(SpoolPermanentError);

      const result = await handler.run(
        job({ exportKind: 'gdpdu', from: '2026-01-01', to: '2026-12-31', viewTenantId: 'all' }),
      );

      expect(result.payload).toEqual({ archivedStoredFileId: 's', archivedStorageKey: 'k' });
      expect(archive.archive).toHaveBeenCalledWith(FileStorageScope.accountingExports, 'hq', expect.anything());
    });

    // Global views revoked since the job was created: the aggregate is refused when the job runs.
    await runWithTenantId('acme', async () => {
      await expect(
        handler.run(job({ exportKind: 'journal_csv', from: '2026-01-01', to: '2026-12-31', viewTenantId: 'all' })),
      ).rejects.toThrow('not allowed');
    });
  });

  it('accounting exports are refused when accounting was disabled meanwhile', async () => {
    const handler = new AccountingExportSpoolHandler(
      { isEnabled: () => false } as never,
      views([]),
      {} as never,
      {} as never,
    );

    await expect(handler.run(job({}))).rejects.toThrow('Accounting is not enabled');
  });

  it('cost center journal: re-validates the stored filter and archives under the exported tenant', async () => {
    const costCenters = { exportBookingsCsv: jest.fn(async (_scope: unknown, _q: unknown) => 'date;tenant') };
    const archive = { archive: jest.fn(async () => ({ storedFileId: 's', storageKey: 'k' })) };
    const handler = new CostCenterJournalSpoolHandler(views(['hq']), costCenters as never, archive as never);

    await runWithTenantId('hq', async () => {
      await expect(handler.run(job({ query: { costCenterId: "x' OR 1=1" } }))).rejects.toBeInstanceOf(
        SpoolPermanentError,
      );
      await handler.run(job({ query: { from: '2026-01-01', viewTenantId: 'acme' } }));
    });

    expect(archive.archive).toHaveBeenCalledWith(FileStorageScope.costCenterExports, 'acme', expect.anything());
    expect(costCenters.exportBookingsCsv.mock.calls[0][0]).toEqual(expect.objectContaining({ tenantFilter: 'acme' }));
  });

  it('archive: tenant-prefixed storage key, registered for the owner tenant', async () => {
    const fileStorage = { writeFile: jest.fn() };
    const registry = { registerFromBuffer: jest.fn(async () => ({ id: 'f1' })) };
    const service = new SpoolExportArchiveService(fileStorage as never, registry as never);
    const result = await service.archive(
      FileStorageScope.accountingExports,
      'acme',
      { content: Buffer.from('a'), fileName: '../../evil name.csv', contentType: 'text/csv' },
      new Date('2026-03-05T10:20:30Z'),
    );

    expect(result.storageKey).toMatch(/^acme\/2026\/20260305-102030-[0-9a-f]{8}-\.\._\.\._evil_name\.csv$/);
    expect(result.storageKey).not.toContain('/../');
    expect(registry.registerFromBuffer).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'acme' }));
  });
});
