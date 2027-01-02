// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { runWithTenantId } from '@forepath/shared/backend';

import { createSpooledJob, SPOOL_ID } from '../../testing/output.testing';
import { createTestTenants } from '../../testing/tenants.testing';

import { AccountingReceiptSpool } from './accounting-receipt.spool';

describe('AccountingReceiptSpool', () => {
  it('hands out a receipt of the tenant', async () => {
    const accounting = {
      downloadReceipt: jest.fn(async () => ({ buffer: Buffer.from('file'), fileName: 'receipt 1.pdf' })),
    };
    const spool = new AccountingReceiptSpool(
      { isEnabled: () => true } as never,
      createTestTenants({ isGlobalViewsAllowed: () => false }) as never,
      accounting as never,
    );

    await expect(
      runWithTenantId('acme', () => spool.run(createSpooledJob({ storedFileId: SPOOL_ID }))),
    ).resolves.toEqual({
      output: { content: Buffer.from('file'), fileName: 'receipt_1.pdf', contentType: 'application/octet-stream' },
    });
    expect(accounting.downloadReceipt).toHaveBeenCalledWith(SPOOL_ID, {
      tenantFilter: 'acme',
      requestTenantId: 'acme',
      global: false,
    });
  });
});
