import type { SearchDocument, SearchIndexSource, SearchKind } from '@forepath/search-index-api';
import type { DataSource, ObjectLiteral } from 'typeorm';

import { ProjectMilestoneEntity } from '../../projects/entities/project-milestone.entity';
import { ProjectTicketEntity } from '../../projects/entities/project-ticket.entity';
import { ProjectTimeEntryEntity } from '../../projects/entities/project-time-entry.entity';
import { ProjectEntity } from '../../projects/entities/project.entity';
import { ofCustomersInTenant } from '../utils/search-rows.utils';

import {
  mapMilestoneToSearchDocument,
  mapProjectToSearchDocument,
  mapTicketToSearchDocument,
  mapTimeEntryToSearchDocument,
} from './projects-search-document.utils';
import { MILESTONES_SEARCH, PROJECTS_SEARCH, TICKETS_SEARCH, TIME_ENTRIES_SEARCH } from './projects-search.constants';

/** What is inside a project belongs to the customer of the project. */
const partOfProject = <T extends ObjectLiteral>(
  dataSource: DataSource,
  kind: SearchKind,
  entity: new () => T,
  alias: string,
  toDocument: (row: T, tenantId: string) => SearchDocument,
): SearchIndexSource => ({
  kind,
  listDocuments: async (page) => {
    const qb = dataSource
      .getRepository(entity)
      .createQueryBuilder(alias)
      .innerJoin(ProjectEntity, 'project', `project.id = ${alias}.project_id`);
    const rows = await ofCustomersInTenant(qb, 'project.user_id', page).getMany();

    return rows.map((row) => toDocument(row, page.tenantId));
  },
});

export const projectIndexSources = (dataSource: DataSource): SearchIndexSource[] => [
  {
    kind: PROJECTS_SEARCH,
    listDocuments: async (page) => {
      const qb = dataSource.getRepository(ProjectEntity).createQueryBuilder('project');
      const rows = await ofCustomersInTenant(qb, 'project.user_id', page).getMany();

      return rows.map((row) => mapProjectToSearchDocument(row, page.tenantId));
    },
  },
  partOfProject(dataSource, TICKETS_SEARCH, ProjectTicketEntity, 'ticket', mapTicketToSearchDocument),
  partOfProject(dataSource, TIME_ENTRIES_SEARCH, ProjectTimeEntryEntity, 'entry', mapTimeEntryToSearchDocument),
  partOfProject(dataSource, MILESTONES_SEARCH, ProjectMilestoneEntity, 'milestone', mapMilestoneToSearchDocument),
];
