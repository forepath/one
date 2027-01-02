import { everyField } from '../testing/every-field.testing';

import { mapOfferToSearchDocument } from './offers-search-document.utils';

describe('search documents of offers', () => {
  it('take these fields of an offer', () => {
    expect(mapOfferToSearchDocument(everyField(), 'tenant-a', everyField())).toMatchInlineSnapshot(`
      {
        "customerOrderReference": "<customerOrderReference>",
        "entityType": "offers",
        "id": "<id>",
        "offerNumber": "<offerNumber>",
        "status": "<status>",
        "tenantId": "tenant-a",
        "userEmail": "<userEmail>",
        "userId": "<userId>",
      }
    `);
  });
});
