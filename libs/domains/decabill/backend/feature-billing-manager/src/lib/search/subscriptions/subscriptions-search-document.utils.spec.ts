import { everyField } from '../testing/every-field.testing';

import { mapBackorderToSearchDocument, mapSubscriptionToSearchDocument } from './subscriptions-search-document.utils';

describe('search documents of subscriptions', () => {
  it('take these fields of a subscription', () => {
    expect(mapSubscriptionToSearchDocument(everyField(), 'tenant-a', everyField())).toMatchInlineSnapshot(`
      {
        "customerOrderReference": "<customerOrderReference>",
        "entityType": "subscriptions",
        "id": "<id>",
        "number": "<number>",
        "planId": "<planId>",
        "planName": "<planName>",
        "serviceNames": "<serviceNames>",
        "status": "<status>",
        "tenantId": "tenant-a",
        "userEmail": "<userEmail>",
        "userId": "<userId>",
      }
    `);
  });

  it('take these fields of a backorder', () => {
    expect(mapBackorderToSearchDocument(everyField(), 'tenant-a')).toMatchInlineSnapshot(`
      {
        "entityType": "backorders",
        "failureReason": "<failureReason>",
        "id": "<id>",
        "planId": "<planId>",
        "serviceTypeId": "<serviceTypeId>",
        "status": "<status>",
        "tenantId": "tenant-a",
        "userId": "<userId>",
      }
    `);
  });
});
