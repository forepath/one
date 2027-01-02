import { everyField } from '../testing/every-field.testing';

import { mapPromotionToSearchDocument } from './promotions-search-document.utils';

describe('search documents of promotions', () => {
  it('take these fields of a promotion', () => {
    expect(mapPromotionToSearchDocument(everyField())).toMatchInlineSnapshot(`
      {
        "code": "<code>",
        "description": "<description>",
        "entityType": "promotions",
        "id": "<id>",
        "name": "<name>",
        "tenantId": "<tenantId>",
      }
    `);
  });
});
