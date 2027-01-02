import { openInArea, page } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const projectsQuickSearch: QuickSearchPart = {
  kinds: () => ({
    projects: {
      label: $localize`:@@featureContainer-projects:Projects`,
      icon: 'kanban',
      link: openInArea({
        customer: ({ id }) => page('/projects', id),
        admin: ({ id }) => page('/administration/projects', id),
      }),
    },
    tickets: {
      label: $localize`:@@featureQuickSearch-tickets:Tickets`,
      icon: 'card-checklist',
      link: openInArea({
        customer: ({ parentId }) => page('/projects', ...(parentId ? [parentId, 'board'] : [])),
        admin: ({ parentId }) => page('/administration/projects', ...(parentId ? [parentId, 'board'] : [])),
      }),
    },
    milestones: {
      label: $localize`:@@featureProjectDetail-tabMilestones:Milestones`,
      icon: 'flag',
      link: openInArea({
        customer: ({ parentId }) => page('/projects', ...(parentId ? [parentId, 'milestones'] : [])),
        admin: ({ parentId }) => page('/administration/projects', ...(parentId ? [parentId, 'milestones'] : [])),
      }),
    },
  }),
  pageTexts: () => ({
    '/projects': { keywords: $localize`:@@featureQuickSearch-kwProjects:ticket, board, milestone, time` },
    '/administration/projects': {
      keywords: $localize`:@@featureQuickSearch-kwProjects:ticket, board, milestone, time`,
    },
  }),
};
