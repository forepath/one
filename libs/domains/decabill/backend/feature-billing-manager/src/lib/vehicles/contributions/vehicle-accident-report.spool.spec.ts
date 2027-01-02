// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { ARCHIVED_PAYLOAD, createSpooledJob, createTestOutput, SPOOL_ID } from '../../testing/output.testing';

import { VehicleAccidentReportSpool } from './vehicle-accident-report.spool';

describe('VehicleAccidentReportSpool', () => {
  it('prints the report and keeps a signed copy with the tenant of the vehicle', async () => {
    const file = { content: Buffer.from('file'), fileName: 'accident.pdf' };
    const output = createTestOutput();
    const spool = new VehicleAccidentReportSpool(
      { accidentReportPdf: async () => ({ ...file, tenantId: 'acme' }) } as never,
      output as never,
    );
    const printed = { ...file, contentType: 'application/pdf' };

    await expect(spool.run(createSpooledJob({ accidentId: SPOOL_ID, tenantFilter: null }))).resolves.toEqual({
      output: printed,
      payload: ARCHIVED_PAYLOAD,
    });
    expect(output.archiveExport).toHaveBeenCalledWith('vehicleReports', 'acme', printed);
  });
});
