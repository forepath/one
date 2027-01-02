// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { runWithTenantId } from '@forepath/shared/backend';

import { ARCHIVED_PAYLOAD, createSpooledJob, createTestOutput, SPOOL_ID } from '../../testing/output.testing';
import { createTestTenants } from '../../testing/tenants.testing';

import { AccountingVatReturnSpool } from './accounting-vat-return.spool';

describe('AccountingVatReturnSpool', () => {
  it('exports the return for those who see all tenants and keeps a signed copy', async () => {
    const file = { content: Buffer.from('file'), fileName: 'vat.csv', contentType: 'text/csv' };
    const vatReturns = { csvFile: jest.fn(async () => file) };
    const output = createTestOutput();
    const spool = new AccountingVatReturnSpool(
      { isEnabled: () => true } as never,
      createTestTenants({ isGlobalViewsAllowed: (tenantId: string) => tenantId === 'hq' }) as never,
      vatReturns as never,
      output as never,
    );
    const job = createSpooledJob({ vatReturnId: SPOOL_ID });

    await expect(runWithTenantId('hq', () => spool.run(job))).resolves.toEqual({
      output: file,
      payload: ARCHIVED_PAYLOAD,
    });
    expect(output.archiveExport).toHaveBeenCalledWith('accountingExports', 'hq', file);
    await expect(runWithTenantId('acme', () => spool.run(job))).rejects.toThrow('not allowed');
  });
});
