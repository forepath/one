// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { runWithTenantId } from '@forepath/shared/backend';
import { ForbiddenException } from '@nestjs/common';

import { createTestOutput, toDownloadJob } from '../../testing/output.testing';
import { createTestTenants } from '../../testing/tenants.testing';

import { AccountingPrintsService } from './accounting-prints.service';

describe('AccountingPrintsService', () => {
  const vatReturns = { get: jest.fn() };
  const imports = { getImport: jest.fn() };
  const prints = new AccountingPrintsService(
    createTestOutput() as never,
    createTestTenants({ isGlobalViewsAllowed: (tenantId: string) => tenantId === 'hq' }) as never,
    vatReturns as never,
    imports as never,
  );

  it('exports the books of the tenant, and of all only where that is allowed', async () => {
    const query = { kind: 'journal_csv', from: '2026-01-01', to: '2026-12-31' };
    const print = (patch: object) => prints.printExport({ ...query, ...patch } as never, 'admin-1');

    await runWithTenantId('acme', async () => {
      await expect(print({})).resolves.toEqual(
        toDownloadJob('export.accounting', 'Accounting export journal_csv 2026-01-01 to 2026-12-31 (acme)', {
          exportKind: 'journal_csv',
          from: '2026-01-01',
          to: '2026-12-31',
          viewTenantId: null,
        }),
      );
      await expect(print({ viewTenantId: 'all' })).rejects.toBeInstanceOf(ForbiddenException);
      await expect(print({ kind: 'gdpdu' })).rejects.toThrow(
        'Statutory exports cover all tenants; use viewTenantId=all',
      );
      await expect(print({ to: '2025-12-31' })).rejects.toThrow('Invalid date range');
    });
    await expect(runWithTenantId('hq', () => print({ kind: 'gdpdu', viewTenantId: 'all' }))).resolves.toMatchObject({
      title: 'Accounting export gdpdu 2026-01-01 to 2026-12-31 (all tenants)',
      payload: { viewTenantId: 'all' },
    });
  });

  it('gives VAT returns only to those who see all tenants', async () => {
    vatReturns.get.mockResolvedValue({ definitionKey: 'de-ustva', periodStart: '2026-01-01', periodEnd: '2026-01-31' });

    await expect(runWithTenantId('acme', () => prints.printVatReturn('v1'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(runWithTenantId('hq', () => prints.printVatReturn('v1', 'admin-1'))).resolves.toEqual(
      toDownloadJob('export.accounting_vat_return', 'VAT return de-ustva 2026-01-01 to 2026-01-31', {
        vatReturnId: 'v1',
      }),
    );
  });

  it('hands out receipts and statement files', async () => {
    imports.getImport.mockResolvedValue({ fileName: 'bank.csv' });

    await runWithTenantId('acme', async () => {
      await expect(prints.printReceipt('f1', undefined, 'admin-1')).resolves.toEqual(
        toDownloadJob('print.accounting_receipt', 'Booking receipt', { storedFileId: 'f1', viewTenantId: null }),
      );
      await expect(prints.printReceipt('f1', 'hq')).rejects.toBeInstanceOf(ForbiddenException);
      await expect(prints.printImportFile('im1', 'admin-1')).resolves.toEqual(
        toDownloadJob('print.accounting_import_file', 'Statement file bank.csv', { importId: 'im1' }),
      );
    });
    expect(imports.getImport).toHaveBeenCalledWith('im1', { tenantId: 'acme', global: false });
  });
});
