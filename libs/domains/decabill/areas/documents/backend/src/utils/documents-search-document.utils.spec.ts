import { everyField } from '../testing/every-field.testing';

import {
  mapDocumentBuildingBlockToSearchDocument,
  mapDocumentTemplateToSearchDocument,
  mapDocumentToSearchDocument,
} from './documents-search-document.utils';

describe('search documents of documents', () => {
  it('take these fields of a document', () => {
    expect(mapDocumentToSearchDocument(everyField())).toMatchInlineSnapshot(`
      {
        "customerUserId": "<customerUserId>",
        "entityType": "documents",
        "id": "<id>",
        "language": "<language>",
        "number": "<number>",
        "status": "<status>",
        "tenantId": "<tenantId>",
        "title": "<title>",
      }
    `);
  });

  it('take these fields of a document template', () => {
    expect(mapDocumentTemplateToSearchDocument(everyField())).toMatchInlineSnapshot(`
      {
        "entityType": "document-templates",
        "id": "<id>",
        "name": "<name>",
        "number": "<number>",
        "tenantId": "<tenantId>",
      }
    `);
  });

  it('take these fields of a document building block', () => {
    expect(mapDocumentBuildingBlockToSearchDocument(everyField())).toMatchInlineSnapshot(`
      {
        "category": "<category>",
        "entityType": "document-building-blocks",
        "id": "<id>",
        "name": "<name>",
        "number": "<number>",
        "tenantId": "<tenantId>",
      }
    `);
  });
});
