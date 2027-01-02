import { OUTPUT_API, type OutputApi, type SpoolJob, SpoolJobKind, SpoolOutputTarget } from '@decabill/output-api';
import { Inject, Injectable } from '@nestjs/common';
import { instanceToPlain } from 'class-transformer';

import type { ProjectEffortReportRequestDto } from '../dto/project.dto';
import { ProjectsRepository } from '../repositories/projects.repository';

/** Creates jobs that print the effort of projects. */
@Injectable()
export class ProjectPrintsService {
  constructor(
    @Inject(OUTPUT_API) private readonly output: OutputApi<Buffer>,
    private readonly projects: ProjectsRepository,
  ) {}

  async printEffortReport(
    projectId: string,
    request: ProjectEffortReportRequestDto,
    adminUserId?: string,
  ): Promise<SpoolJob> {
    const project = await this.projects.findByIdOrThrow(projectId);

    return await this.output.createJob({
      kind: SpoolJobKind.PROJECT_EFFORT_REPORT,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `Effort report ${project.name} (${request.from.slice(0, 10)} to ${request.to.slice(0, 10)})`,
      payload: { projectId, request: instanceToPlain(request) },
      createdByUserId: adminUserId ?? null,
    });
  }
}
