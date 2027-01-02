// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { isPermanentSpoolError } from '@decabill/output-api';
import { runWithTenantId } from '@forepath/shared/backend';

import { ARCHIVED_PAYLOAD, createSpooledJob, createTestOutput } from '../../testing/output.testing';
import { createTestTenants } from '../../testing/tenants.testing';

import { CostCenterJournalSpool } from './cost-center-journal.spool';

describe('CostCenterJournalSpool', () => {
  const costCenters = { exportBookingsCsv: jest.fn(async () => 'date;tenant') };
  const output = createTestOutput();
  const spool = new CostCenterJournalSpool(
    createTestTenants({ isGlobalViewsAllowed: (tenantId: string) => tenantId === 'hq' }) as never,
    costCenters as never,
    output as never,
  );
  const run = (query: object) => runWithTenantId('hq', () => spool.run(createSpooledJob({ query })));

  it('keeps a signed copy with the tenant whose bookings they are', async () => {
    await expect(run({ from: '2026-01-01', viewTenantId: 'acme' })).resolves.toEqual({
      output: {
        content: Buffer.from('date;tenant'),
        fileName: 'cost-center-journal-2026-01-01-all.csv',
        contentType: 'text/csv; charset=utf-8',
      },
      payload: ARCHIVED_PAYLOAD,
    });
    expect(output.archiveExport).toHaveBeenCalledWith('costCenterExports', 'acme', expect.anything());
    expect(costCenters.exportBookingsCsv).toHaveBeenCalledWith(
      expect.objectContaining({ tenantFilter: 'acme' }),
      expect.objectContaining({ from: '2026-01-01' }),
    );
  });

  it('checks the stored filter again', async () => {
    const error = await run({ costCenterId: "x' OR 1=1" }).catch((reason: unknown) => reason);

    expect(isPermanentSpoolError(error)).toBe(true);
  });
});
