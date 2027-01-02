import { Injectable } from '@nestjs/common';

import { ProjectStatus, ProjectTicketStatus } from '../../projects/entities/project.enums';
import { ProjectTicketsRepository } from '../../projects/repositories/project-tickets.repository';
import { ProjectTimeEntriesRepository } from '../../projects/repositories/project-time-entries.repository';
import { ProjectsRepository } from '../../projects/repositories/projects.repository';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class ProjectsMetrics implements MetricsCollector {
  readonly area = 'projects';

  constructor(
    private readonly gauges: TenantGaugesService,
    private readonly projectsRepository: ProjectsRepository,
    private readonly projectTicketsRepository: ProjectTicketsRepository,
    private readonly projectTimeEntriesRepository: ProjectTimeEntriesRepository,
  ) {}

  async collect(tenantId: string): Promise<void> {
    for (const status of Object.values(ProjectStatus)) {
      const count = await this.projectsRepository.countByStatus(status);

      this.gauges.set('decabill.projects', count, { tenant_id: tenantId, status });
    }

    for (const status of Object.values(ProjectTicketStatus)) {
      const count = await this.projectTicketsRepository.countByStatus(status);

      this.gauges.set('decabill.project_tickets', count, { tenant_id: tenantId, status });
    }

    this.gauges.set(
      'decabill.project_time.unbilled_minutes',
      await this.projectTimeEntriesRepository.sumUnbilledDurationMinutes(),
      { tenant_id: tenantId },
    );
    this.gauges.set(
      'decabill.project_time.billed_minutes',
      await this.projectTimeEntriesRepository.sumBilledDurationMinutes(),
      { tenant_id: tenantId },
    );
  }
}
