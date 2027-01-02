import { everyField } from '../testing/every-field.testing';

import { mapEmployeeProfileToSearchDocument } from './employees-search-document.utils';

describe('search documents of employees', () => {
  it('take these fields of an employee profile', () => {
    expect(mapEmployeeProfileToSearchDocument(everyField())).toMatchInlineSnapshot(`
      {
        "city": "<city>",
        "country": "<country>",
        "email": "<email>",
        "employeeNumber": "<employeeNumber>",
        "entityType": "employee-profiles",
        "firstName": "<firstName>",
        "id": "<id>",
        "lastName": "<lastName>",
        "phone": "<phone>",
        "tenantId": "<tenantId>",
        "userId": "<userId>",
      }
    `);
  });
});
