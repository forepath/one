import {
  CUSTOMER_NAME,
  from,
  type HostQuickSearchSource,
  ownedBy,
  type QuickSearchArea,
  type QuickSearchEntity,
  SHOWS_CUSTOMER,
} from '@forepath/decabill/backend/util-contributor-host';

import { ProjectMilestoneEntity } from '../../projects/entities/project-milestone.entity';
import { ProjectTicketEntity } from '../../projects/entities/project-ticket.entity';
import { ProjectEntity } from '../../projects/entities/project.entity';

function projects(area: QuickSearchArea): HostQuickSearchSource {
  return {
    type: 'projects',
    area,
    scopes: [area === 'admin' ? 'projects:admin' : 'projects:read'],
    scoped: (context) => ownedBy(from(context, ProjectEntity, 'project'), 'project.user_id', context, area),
    select: {
      id: 'project.id',
      title: 'project.name',
      subtitle: area === 'admin' ? CUSTOMER_NAME : 'project.customer_order_reference',
    },
    columns: ['project.name', 'project.customer_order_reference'],
    ...(area === 'admin' ? SHOWS_CUSTOMER : {}),
    orderBy: 'project.updated_at',
    ...(area === 'admin'
      ? {
          index: {
            entityType: 'projects' as const,
            idColumn: 'project.id',
            fields: ['name', 'description', 'customerOrderReference'],
          },
        }
      : {}),
  };
}

function projectChildren(
  type: 'tickets' | 'milestones',
  area: QuickSearchArea,
  entity: QuickSearchEntity,
  titleColumn: string,
  indexFields: string[],
): HostQuickSearchSource {
  return {
    type,
    area,
    scopes: [`${type}:${area === 'admin' ? 'admin' : 'read'}`],
    scoped: (context) =>
      ownedBy(
        from(context, entity, 'child').innerJoin(ProjectEntity, 'project', 'project.id = child.project_id'),
        'project.user_id',
        context,
        area,
      ),
    select: { id: 'child.id', title: titleColumn, subtitle: 'project.name', parentId: 'project.id' },
    related: { scope: area === 'admin' ? 'projects:admin' : 'projects:read', fields: ['subtitle'] },
    columns: [titleColumn, ...(type === 'tickets' ? ['child.long_sha'] : [])],
    orderBy: 'child.updated_at',
    ...(area === 'admin' ? { index: { entityType: type, idColumn: 'child.id', fields: indexFields } } : {}),
  };
}

export const projectQuickSearchSources = (): HostQuickSearchSource[] => [
  projects('customer'),
  projects('admin'),
  projectChildren('tickets', 'customer', ProjectTicketEntity, 'child.title', []),
  projectChildren('tickets', 'admin', ProjectTicketEntity, 'child.title', ['title', 'content']),
  projectChildren('milestones', 'customer', ProjectMilestoneEntity, 'child.name', []),
  projectChildren('milestones', 'admin', ProjectMilestoneEntity, 'child.name', ['name', 'description']),
];
