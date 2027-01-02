// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { runWithTenantId } from '@forepath/shared/backend';

import { createTestOutput, toDownloadJob } from '../../testing/output.testing';
import { createTestTenants } from '../../testing/tenants.testing';

import { CostCenterPrintsService } from './cost-center-prints.service';

describe('CostCenterPrintsService', () => {
  it('keeps the filter of the journal without its page', async () => {
    const tenants = createTestTenants({ isGlobalViewsAllowed: () => false });
    const prints = new CostCenterPrintsService(createTestOutput() as never, tenants as never);
    const query = { from: '2026-01-01', limit: 25, offset: 50 };

    await expect(runWithTenantId('acme', () => prints.printJournal(query as never, 'admin-1'))).resolves.toEqual(
      toDownloadJob('export.cost_center_journal', 'Cost center journal 2026-01-01 to all (acme)', {
        query: { from: '2026-01-01' },
      }),
    );
  });
});
