// archiver ships EcmaScript modules only. No export runs here.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { createSpooledJob, SPOOL_ID } from '../../testing/output.testing';

import { ProjectEffortReportSpool } from './project-effort-report.spool';

describe('ProjectEffortReportSpool', () => {
  const projects = { generateEffortReport: jest.fn(async () => new Uint8Array([37])) };
  const spool = new ProjectEffortReportSpool(projects as never);
  const request = { from: '2026-11-01T00:00:00Z', to: '2026-11-30T23:59:59Z' };

  it('prints the effort of the period', async () => {
    await expect(spool.run(createSpooledJob({ projectId: SPOOL_ID, request }))).resolves.toEqual({
      output: {
        content: Buffer.from('%'),
        fileName: `effort-report-${SPOOL_ID}.pdf`,
        contentType: 'application/pdf',
      },
    });
    expect(projects.generateEffortReport).toHaveBeenCalledWith(SPOOL_ID, expect.objectContaining(request));
  });

  it('checks the stored period again', async () => {
    await expect(spool.run(createSpooledJob({ projectId: SPOOL_ID, request: { from: 'x' } }))).rejects.toThrow(
      'Invalid printout job input',
    );
  });
});
