import { everyField } from '../testing/every-field.testing';

import { mapCustomerProfileToSearchDocument } from './customers-search-document.utils';

describe('search documents of customers', () => {
  it('take these fields of a customer profile', () => {
    expect(mapCustomerProfileToSearchDocument(everyField(), 'tenant-a')).toMatchInlineSnapshot(`
      {
        "city": "<city>",
        "company": "<company>",
        "country": "<country>",
        "customerNumber": "<customerNumber>",
        "email": "<email>",
        "entityType": "customer-profiles",
        "firstName": "<firstName>",
        "id": "<id>",
        "lastName": "<lastName>",
        "phone": "<phone>",
        "tenantId": "tenant-a",
        "userId": "<userId>",
        "vatId": "<vatId>",
      }
    `);
  });
});
