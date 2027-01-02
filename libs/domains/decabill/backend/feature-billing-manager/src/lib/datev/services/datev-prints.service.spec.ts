// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { createTestOutput, toDownloadJob } from '../../testing/output.testing';

import { DatevPrintsService } from './datev-prints.service';

describe('DatevPrintsService', () => {
  it('hands out an export that the request may see', async () => {
    const datev = { getExport: jest.fn(async () => ({ fileName: 'datev.zip' })) };
    const prints = new DatevPrintsService(createTestOutput() as never, datev as never);

    await expect(prints.print('e1', undefined, 'admin-1')).resolves.toEqual(
      toDownloadJob('export.datev_download', 'DATEV export datev.zip', { exportId: 'e1', viewTenantId: null }),
    );
    await prints.print('e1', 'acme');
    expect(datev.getExport).toHaveBeenLastCalledWith('e1', 'acme');
  });
});
