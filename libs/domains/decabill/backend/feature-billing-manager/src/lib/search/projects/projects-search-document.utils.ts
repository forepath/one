import { type TenantSearchDocument, toSearchDocument } from '@decabill/search-api';

import type { ProjectMilestoneEntity } from '../../projects/entities/project-milestone.entity';
import type { ProjectTicketEntity } from '../../projects/entities/project-ticket.entity';
import type { ProjectTimeEntryEntity } from '../../projects/entities/project-time-entry.entity';
import type { ProjectEntity } from '../../projects/entities/project.entity';

export function mapProjectToSearchDocument(project: ProjectEntity, tenantId: string): TenantSearchDocument {
  return toSearchDocument(
    'projects',
    { id: project.id, tenantId },
    {
      name: project.name,
      description: project.description,
      customerOrderReference: project.customerOrderReference,
      status: project.status,
      userId: project.userId,
    },
  );
}

export function mapTicketToSearchDocument(ticket: ProjectTicketEntity, tenantId: string): TenantSearchDocument {
  return toSearchDocument(
    'tickets',
    { id: ticket.id, tenantId },
    {
      title: ticket.title,
      content: ticket.content,
      status: ticket.status,
      priority: ticket.priority,
      projectId: ticket.projectId,
      parentId: ticket.parentId,
      milestoneId: ticket.milestoneId,
    },
  );
}

export function mapMilestoneToSearchDocument(
  milestone: ProjectMilestoneEntity,
  tenantId: string,
): TenantSearchDocument {
  return toSearchDocument(
    'milestones',
    { id: milestone.id, tenantId },
    {
      name: milestone.name,
      description: milestone.description,
      projectId: milestone.projectId,
    },
  );
}

export function mapTimeEntryToSearchDocument(entry: ProjectTimeEntryEntity, tenantId: string): TenantSearchDocument {
  return toSearchDocument(
    'time-entries',
    { id: entry.id, tenantId },
    {
      description: entry.description,
      projectId: entry.projectId,
      ticketId: entry.ticketId,
      recordedByUserId: entry.recordedByUserId,
    },
  );
}
