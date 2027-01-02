// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { createTestOutput, toDownloadJob } from '../../testing/output.testing';

import { VehiclePrintsService } from './vehicle-prints.service';

describe('VehiclePrintsService', () => {
  const vehicles = { findInScope: jest.fn(async () => ({ id: 'v1', licensePlate: 'B-AB 1' })) };
  const accidents = {
    findInScope: jest.fn(async () => ({ id: 'a1', accidentNumber: 'ACC-1' })),
    attachmentMeta: jest.fn(async () => ({ meta: { fileName: 'photo.jpg' } })),
  };
  const prints = new VehiclePrintsService(createTestOutput() as never, vehicles as never, accidents as never);
  const scope = { tenantFilter: 'acme' } as never;

  it('keeps which tenants the request may see', async () => {
    await expect(prints.printLogbook(scope, 'v1', 2026, 'admin-1')).resolves.toEqual(
      toDownloadJob('print.vehicle_logbook', 'Logbook B-AB 1 2026', {
        vehicleId: 'v1',
        year: 2026,
        tenantFilter: 'acme',
      }),
    );
    await expect(prints.printAccidentReport(scope, 'a1', 'admin-1')).resolves.toEqual(
      toDownloadJob('print.vehicle_accident_report', 'Accident report ACC-1', {
        accidentId: 'a1',
        tenantFilter: 'acme',
      }),
    );
    await expect(prints.printAttachment(scope, 'f1', 'admin-1')).resolves.toEqual(
      toDownloadJob('print.vehicle_attachment', 'Fleet file photo.jpg', { attachmentId: 'f1', tenantFilter: 'acme' }),
    );
  });
});
