import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';

import {
  confirmDocumentSigning,
  declineDocument,
  openDocumentSigning,
  requestDocumentSigningCode,
  signDocument,
  uploadPaperSignature,
} from './document-signing.actions';
import { DocumentSigningFacade } from './document-signing.facade';

describe('DocumentSigningFacade', () => {
  it('dispatches the signing actions', () => {
    const store = { dispatch: jest.fn(), select: jest.fn().mockReturnValue({}) };

    TestBed.configureTestingModule({ providers: [DocumentSigningFacade, { provide: Store, useValue: store }] });

    const facade = TestBed.inject(DocumentSigningFacade);
    const target = { kind: 'public', token: 't' } as const;
    const scan = new File([], 's.png', { type: 'image/png' });
    const payload = { scan, signatureImage: 'x', timeZone: 'UTC' };

    facade.open(target);
    facade.requestCode(target);
    facade.confirm(target, { code: 'ABC123' });
    facade.sign(target, { confirmationToken: 'tok', timeZone: 'UTC', consent: true });
    facade.decline(target, { reason: 'no', confirmationToken: 'tok' });
    facade.uploadPaper(target, payload);

    expect(store.dispatch.mock.calls.map(([action]) => action)).toEqual([
      openDocumentSigning({ target }),
      requestDocumentSigningCode({ target }),
      confirmDocumentSigning({ target, dto: { code: 'ABC123' } }),
      signDocument({ target, dto: { confirmationToken: 'tok', timeZone: 'UTC', consent: true } }),
      declineDocument({ target, dto: { reason: 'no', confirmationToken: 'tok' } }),
      uploadPaperSignature({ target, payload }),
    ]);
  });
});
