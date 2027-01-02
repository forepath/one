import { everyField } from '../testing/every-field.testing';

import {
  mapMilestoneToSearchDocument,
  mapProjectToSearchDocument,
  mapTicketToSearchDocument,
  mapTimeEntryToSearchDocument,
} from './projects-search-document.utils';

describe('search documents of projects', () => {
  it('take these fields of a project', () => {
    expect(mapProjectToSearchDocument(everyField(), 'tenant-a')).toMatchInlineSnapshot(`
      {
        "customerOrderReference": "<customerOrderReference>",
        "description": "<description>",
        "entityType": "projects",
        "id": "<id>",
        "name": "<name>",
        "status": "<status>",
        "tenantId": "tenant-a",
        "userId": "<userId>",
      }
    `);
  });

  it('take these fields of a ticket', () => {
    expect(mapTicketToSearchDocument(everyField(), 'tenant-a')).toMatchInlineSnapshot(`
      {
        "content": "<content>",
        "entityType": "tickets",
        "id": "<id>",
        "milestoneId": "<milestoneId>",
        "parentId": "<parentId>",
        "priority": "<priority>",
        "projectId": "<projectId>",
        "status": "<status>",
        "tenantId": "tenant-a",
        "title": "<title>",
      }
    `);
  });

  it('take these fields of a milestone', () => {
    expect(mapMilestoneToSearchDocument(everyField(), 'tenant-a')).toMatchInlineSnapshot(`
      {
        "description": "<description>",
        "entityType": "milestones",
        "id": "<id>",
        "name": "<name>",
        "projectId": "<projectId>",
        "tenantId": "tenant-a",
      }
    `);
  });

  it('take these fields of a time entry', () => {
    expect(mapTimeEntryToSearchDocument(everyField(), 'tenant-a')).toMatchInlineSnapshot(`
      {
        "description": "<description>",
        "entityType": "time-entries",
        "id": "<id>",
        "projectId": "<projectId>",
        "recordedByUserId": "<recordedByUserId>",
        "tenantId": "tenant-a",
        "ticketId": "<ticketId>",
      }
    `);
  });
});
