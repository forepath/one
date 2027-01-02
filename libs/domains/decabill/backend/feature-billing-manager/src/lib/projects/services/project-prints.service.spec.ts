import { createTestOutput, toDownloadJob } from '../../testing/output.testing';

import { ProjectPrintsService } from './project-prints.service';

describe('ProjectPrintsService', () => {
  it('prints the effort of a project for a period', async () => {
    const projects = { findByIdOrThrow: jest.fn(async () => ({ name: 'Website' })) };
    const prints = new ProjectPrintsService(createTestOutput() as never, projects as never);
    const request = { from: '2026-11-01T00:00:00Z', to: '2026-11-30T23:59:59Z', unbilledOnly: true };

    await expect(prints.printEffortReport('p1', request as never, 'admin-1')).resolves.toEqual(
      toDownloadJob('print.project_effort_report', 'Effort report Website (2026-11-01 to 2026-11-30)', {
        projectId: 'p1',
        request,
      }),
    );
  });
});
