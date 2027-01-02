import { everyField } from '../testing/every-field.testing';

import { mapMeterToSearchDocument } from './metering-search-document.utils';

describe('search documents of metering', () => {
  it('take these fields of a meter', () => {
    expect(mapMeterToSearchDocument(everyField())).toMatchInlineSnapshot(`
      {
        "description": "<description>",
        "entityType": "meters",
        "id": "<id>",
        "key": "<key>",
        "name": "<name>",
        "tenantId": "<tenantId>",
        "unitLabel": "<unitLabel>",
      }
    `);
  });
});
