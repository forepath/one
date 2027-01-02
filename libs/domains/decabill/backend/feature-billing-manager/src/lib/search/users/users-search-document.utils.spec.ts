import { everyField } from '../testing/every-field.testing';

import { mapUserToSearchDocument } from './users-search-document.utils';

describe('search documents of users', () => {
  it('take these fields of a user', () => {
    expect(mapUserToSearchDocument(everyField())).toMatchInlineSnapshot(`
      {
        "email": "<email>",
        "entityType": "users",
        "id": "<id>",
        "role": "<role>",
        "tenantId": "<tenantId>",
      }
    `);
  });
});
