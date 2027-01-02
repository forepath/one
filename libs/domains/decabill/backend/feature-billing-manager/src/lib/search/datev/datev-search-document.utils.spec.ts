import { everyField } from '../testing/every-field.testing';

import { mapDatevExportToSearchDocument } from './datev-search-document.utils';

describe('search documents of datev', () => {
  it('take these fields of a datev export', () => {
    expect(mapDatevExportToSearchDocument(everyField())).toMatchInlineSnapshot(`
      {
        "entityType": "datev-exports",
        "fileName": "<fileName>",
        "id": "<id>",
        "periodMonth": "<periodMonth>",
        "periodYear": "<periodYear>",
        "scope": "<scope>",
        "status": "<status>",
        "tenantId": "<tenantId>",
      }
    `);
  });
});
