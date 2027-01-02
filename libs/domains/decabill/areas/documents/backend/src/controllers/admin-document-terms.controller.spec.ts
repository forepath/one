import { DocumentTermsService } from '../services/document-terms.service';

import { AdminDocumentTermsController } from './admin-document-terms.controller';

describe('AdminDocumentTermsController', () => {
  it('answers with the default terms', () => {
    expect(new AdminDocumentTermsController(new DocumentTermsService()).getDefaults()).toEqual({
      paymentDueDays: 14,
      deliveryTermsCode: null,
      deliveryTermsPlace: null,
      deliveryTermsText: null,
    });
  });
});
