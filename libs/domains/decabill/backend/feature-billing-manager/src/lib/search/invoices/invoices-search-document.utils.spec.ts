import { everyField } from '../testing/every-field.testing';

import { mapInvoiceToSearchDocument } from './invoices-search-document.utils';

describe('search documents of invoices', () => {
  it('take these fields of an invoice', () => {
    expect(mapInvoiceToSearchDocument(everyField(), 'tenant-a', everyField())).toMatchInlineSnapshot(`
      {
        "customerOrderReference": "<customerOrderReference>",
        "entityType": "invoices",
        "id": "<id>",
        "invoiceNumber": "<invoiceNumber>",
        "offerId": "<offerId>",
        "projectId": "<projectId>",
        "status": "<status>",
        "subscriptionId": "<subscriptionId>",
        "subscriptionNumber": "<subscriptionNumber>",
        "tenantId": "tenant-a",
        "userEmail": "<userEmail>",
        "userId": "<userId>",
      }
    `);
  });
});
