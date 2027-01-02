import { readSpoolId, type SpooledJob, type SpoolKindHandler, type SpoolRunResult } from '@decabill/output-api';
import { Injectable } from '@nestjs/common';

import { readSpoolInput } from '../../utils/spool-input.utils';
import { ProjectEffortReportRequestDto } from '../dto/project.dto';
import { ProjectsAdminService } from '../services/projects-admin.service';

/** Prints the work and travel of a project for a period. */
@Injectable()
export class ProjectEffortReportSpool implements SpoolKindHandler<Buffer> {
  constructor(private readonly projects: ProjectsAdminService) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const projectId = readSpoolId(job, 'projectId', 'Invalid printout job input');
    const request = await readSpoolInput(ProjectEffortReportRequestDto, job.payload['request']);
    const content = Buffer.from(await this.projects.generateEffortReport(projectId, request));

    return { output: { content, fileName: `effort-report-${projectId}.pdf`, contentType: 'application/pdf' } };
  }
}
