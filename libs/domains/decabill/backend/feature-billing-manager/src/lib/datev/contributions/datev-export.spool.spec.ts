// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { createSpooledJob, SPOOL_ID } from '../../testing/output.testing';

import { DatevExportSpool } from './datev-export.spool';

describe('DatevExportSpool', () => {
  it('hands out the export of the tenant that was asked for', async () => {
    const datev = { downloadExport: jest.fn(async () => ({ buffer: Buffer.from('file'), fileName: 'datev.zip' })) };
    const spool = new DatevExportSpool(datev as never);

    await expect(spool.run(createSpooledJob({ exportId: SPOOL_ID, viewTenantId: 'acme' }))).resolves.toEqual({
      output: { content: Buffer.from('file'), fileName: 'datev.zip', contentType: 'application/zip' },
    });
    expect(datev.downloadExport).toHaveBeenCalledWith(SPOOL_ID, 'acme');
  });
});
