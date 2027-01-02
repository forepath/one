// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { runWithTenantId } from '@forepath/shared/backend';

import { createSpooledJob, SPOOL_ID } from '../../testing/output.testing';
import { createTestTenants } from '../../testing/tenants.testing';

import { AccountingImportFileSpool } from './accounting-import-file.spool';

describe('AccountingImportFileSpool', () => {
  it('hands out a statement file, also without a name', async () => {
    const imports = { downloadImportFile: jest.fn(async () => ({ buffer: Buffer.from('file'), fileName: '' })) };
    const spool = new AccountingImportFileSpool(
      { isEnabled: () => true } as never,
      createTestTenants({ isGlobalViewsAllowed: () => false }) as never,
      imports as never,
    );

    await expect(runWithTenantId('acme', () => spool.run(createSpooledJob({ importId: SPOOL_ID })))).resolves.toEqual({
      output: { content: Buffer.from('file'), fileName: 'statement', contentType: 'application/octet-stream' },
    });
    expect(imports.downloadImportFile).toHaveBeenCalledWith(SPOOL_ID, { tenantId: 'acme', global: false });
  });
});
