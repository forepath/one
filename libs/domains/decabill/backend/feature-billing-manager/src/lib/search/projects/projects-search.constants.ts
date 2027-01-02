import type { SearchKind } from '@forepath/search-index-api';

export const PROJECTS_SEARCH: SearchKind = {
  entityType: 'projects',
  fields: ['name', 'description', 'customerOrderReference', 'status', 'userId', 'id'],
  columns: {
    name: (a) => `${a}.name`,
    description: (a) => `${a}.description`,
    customerOrderReference: (a) => `${a}.customer_order_reference`,
    status: (a) => `${a}.status::text`,
    userId: (a) => `CAST(${a}.user_id AS text)`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};

export const TICKETS_SEARCH: SearchKind = {
  entityType: 'tickets',
  fields: ['title', 'content', 'status', 'priority', 'projectId', 'id'],
  columns: {
    title: (a) => `${a}.title`,
    content: (a) => `${a}.content`,
    status: (a) => `${a}.status::text`,
    priority: (a) => `${a}.priority::text`,
    projectId: (a) => `CAST(${a}.project_id AS text)`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};

export const MILESTONES_SEARCH: SearchKind = {
  entityType: 'milestones',
  fields: ['name', 'description', 'projectId', 'id'],
  columns: {
    name: (a) => `${a}.name`,
    description: (a) => `${a}.description`,
    projectId: (a) => `CAST(${a}.project_id AS text)`,
    id: (a) => `CAST(${a}.id AS text)`,
  },
};

export const TIME_ENTRIES_SEARCH: SearchKind = {
  entityType: 'time-entries',
  fields: ['description', 'projectId', 'ticketId', 'recordedByUserId', 'id'],
};
