// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { ARCHIVED_PAYLOAD, createSpooledJob, createTestOutput, SPOOL_ID } from '../../testing/output.testing';

import { VehicleLogbookSpool } from './vehicle-logbook.spool';

describe('VehicleLogbookSpool', () => {
  const file = { content: Buffer.from('file'), fileName: 'logbook.pdf' };
  const documents = { logbookPdf: jest.fn(async () => ({ ...file, tenantId: 'acme' })) };
  const output = createTestOutput();
  const spool = new VehicleLogbookSpool(documents as never, output as never);
  const run = (year: unknown) => spool.run(createSpooledJob({ vehicleId: SPOOL_ID, year, tenantFilter: 'acme' }));

  it('prints the year and keeps a signed copy with the tenant of the vehicle', async () => {
    const printed = { ...file, contentType: 'application/pdf' };

    await expect(run(2026)).resolves.toEqual({ output: printed, payload: ARCHIVED_PAYLOAD });
    expect(documents.logbookPdf).toHaveBeenCalledWith(
      expect.objectContaining({ tenantFilter: 'acme' }),
      SPOOL_ID,
      2026,
    );
    expect(output.archiveExport).toHaveBeenCalledWith('vehicleReports', 'acme', printed);
  });

  it.each([1999, 2101, 'x', 2026.5])('refuses the year %s', async (year) => {
    await expect(run(year)).rejects.toThrow('Invalid');
  });
});
