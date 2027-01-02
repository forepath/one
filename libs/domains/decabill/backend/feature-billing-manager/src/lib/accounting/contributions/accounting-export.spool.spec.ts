// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { isPermanentSpoolError } from '@decabill/output-api';
import { runWithTenantId } from '@forepath/shared/backend';

import { ARCHIVED_PAYLOAD, createSpooledJob, createTestOutput } from '../../testing/output.testing';
import { createTestTenants } from '../../testing/tenants.testing';

import { AccountingExportSpool } from './accounting-export.spool';

describe('AccountingExportSpool', () => {
  const file = { content: Buffer.from('x'), fileName: 'gdpdu 1.zip', contentType: 'application/zip' };
  const setup = (isEnabled = true) => {
    const exports = { export: jest.fn(async () => file) };
    const output = createTestOutput();
    const tenants = createTestTenants({ isGlobalViewsAllowed: (tenantId: string) => tenantId === 'hq' });
    const spool = new AccountingExportSpool(
      { isEnabled: () => isEnabled } as never,
      tenants as never,
      exports as never,
      output as never,
    );

    return { exports, output, spool };
  };
  const year = { from: '2026-01-01', to: '2026-12-31' };

  it('exports the books and keeps a signed copy with the tenant', async () => {
    const { spool, exports, output } = setup();
    const job = createSpooledJob({ exportKind: 'journal_csv', ...year });

    await expect(runWithTenantId('acme', () => spool.run(job))).resolves.toEqual({
      output: { ...file, fileName: 'gdpdu_1.zip' },
      payload: ARCHIVED_PAYLOAD,
    });
    expect(exports.export).toHaveBeenCalledWith('journal_csv', '2026-01-01', '2026-12-31', 'acme');
    expect(output.archiveExport).toHaveBeenCalledWith('accountingExports', 'acme', expect.anything());
  });

  it('exports for an audit only for all tenants', async () => {
    const { spool, output } = setup();
    const run = (viewTenantId?: string) =>
      runWithTenantId('hq', () => spool.run(createSpooledJob({ exportKind: 'gdpdu', ...year, viewTenantId })));

    await expect(run()).rejects.toThrow('Statutory exports cover all tenants');
    await run('all');
    expect(output.archiveExport).toHaveBeenCalledWith('accountingExports', 'hq', expect.anything());
  });

  it('refuses a tenant that may no longer see all others', async () => {
    const job = createSpooledJob({ exportKind: 'journal_csv', ...year, viewTenantId: 'all' });

    await expect(runWithTenantId('acme', () => setup().spool.run(job))).rejects.toThrow('not allowed');
  });

  it('ends the job without a period or without accounting', async () => {
    await expect(setup(false).spool.run(createSpooledJob({}))).rejects.toThrow('Accounting is not enabled');

    const error = await setup()
      .spool.run(createSpooledJob({ exportKind: 'journal_csv' }))
      .catch((reason: unknown) => reason);

    expect(isPermanentSpoolError(error)).toBe(true);
  });
});
