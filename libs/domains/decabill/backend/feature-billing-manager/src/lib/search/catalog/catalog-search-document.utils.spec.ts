import { everyField } from '../testing/every-field.testing';

import {
  mapAddonToSearchDocument,
  mapScriptToSearchDocument,
  mapServicePlanToSearchDocument,
  mapServiceTypeToSearchDocument,
} from './catalog-search-document.utils';

describe('search documents of catalog', () => {
  it('take these fields of a service plan', () => {
    expect(mapServicePlanToSearchDocument(everyField())).toMatchInlineSnapshot(`
      {
        "description": "<description>",
        "entityType": "service-plans",
        "id": "<id>",
        "name": "<name>",
        "serviceTypeId": "<serviceTypeId>",
        "tenantId": "<tenantId>",
      }
    `);
  });

  it('take these fields of a service type', () => {
    expect(mapServiceTypeToSearchDocument(everyField())).toMatchInlineSnapshot(`
      {
        "description": "<description>",
        "entityType": "service-types",
        "id": "<id>",
        "key": "<key>",
        "name": "<name>",
        "provider": "<provider>",
        "tenantId": "<tenantId>",
      }
    `);
  });

  it('take these fields of an add-on', () => {
    expect(mapAddonToSearchDocument(everyField())).toMatchInlineSnapshot(`
      {
        "description": "<description>",
        "entityType": "addons",
        "id": "<id>",
        "key": "<key>",
        "name": "<name>",
        "tenantId": "<tenantId>",
      }
    `);
  });

  it('take these fields of a script', () => {
    expect(mapScriptToSearchDocument(everyField())).toMatchInlineSnapshot(`
      {
        "description": "<description>",
        "entityType": "scripts",
        "id": "<id>",
        "key": "<key>",
        "name": "<name>",
        "provisioningMode": "<provisioningMode>",
        "tenantId": "<tenantId>",
      }
    `);
  });
});
