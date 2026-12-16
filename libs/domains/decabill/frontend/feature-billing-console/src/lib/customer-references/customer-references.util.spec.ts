import '@angular/localize/init';

import { of } from 'rxjs';

import {
  customerReferencesFormToInput,
  customerReferencesToForm,
  emptyCustomerReferencesForm,
  hasCustomerReferences,
  isCustomerReferencesFormValid,
  referencesErrorMessage,
  uploadOrderReferenceDocument,
} from './customer-references.util';

describe('customer-references.util', () => {
  it('maps stored references to the form and back (trimmed, blank = null)', () => {
    const form = customerReferencesToForm({
      orderReference: 'PO-1',
      orderDate: '2026-12-01',
      contractReference: null,
      projectReference: null,
      buyerReference: null,
    });

    expect(form.orderReference).toBe('PO-1');
    expect(form.contractReference).toBe('');
    expect(customerReferencesFormToInput({ ...form, projectReference: '  P-7 ' })).toEqual({
      orderReference: 'PO-1',
      orderDate: '2026-12-01',
      contractReference: null,
      projectReference: 'P-7',
      buyerReference: null,
    });
  });

  it('drops the order date without an order reference', () => {
    expect(customerReferencesFormToInput({ ...emptyCustomerReferencesForm(), orderDate: '2026-12-01' }).orderDate).toBe(
      null,
    );
  });

  it('validates lengths, the date format and the required order reference', () => {
    const form = emptyCustomerReferencesForm();

    expect(isCustomerReferencesFormValid(form)).toBe(true);
    expect(isCustomerReferencesFormValid(form, true)).toBe(false);
    expect(isCustomerReferencesFormValid({ ...form, orderReference: 'x'.repeat(65) })).toBe(false);
    expect(isCustomerReferencesFormValid({ ...form, orderReference: 'PO', orderDate: '01.12.2026' })).toBe(false);
    expect(isCustomerReferencesFormValid({ ...form, orderReference: 'PO' }, true)).toBe(true);
  });

  it('detects references and reads server error messages', () => {
    expect(hasCustomerReferences({ orderReference: ' ' })).toBe(false);
    expect(hasCustomerReferences({ buyerReference: 'L-1' })).toBe(true);
    expect(referencesErrorMessage({ error: { message: ['a', 'b'] } })).toBe('a, b');
    expect(referencesErrorMessage({ message: 'boom' })).toBe('boom');
    expect(referencesErrorMessage(null)).toBeTruthy();
  });

  it('registers the order reference before uploading its document', (done) => {
    const service = {
      create: jest.fn().mockReturnValue(of({ id: 'r1' })),
      uploadDocument: jest.fn().mockReturnValue(of({ id: 'd1' })),
    };
    const file = new File(['x'], 'po.pdf');

    uploadOrderReferenceDocument(
      service as never,
      { kind: 'customer' },
      { orderReference: 'PO-1', orderDate: '2026-12-01' },
      file,
    ).subscribe((document) => {
      expect(service.create).toHaveBeenCalledWith(
        { kind: 'customer' },
        { kind: 'order', value: 'PO-1', issuedOn: '2026-12-01' },
      );
      expect(service.uploadDocument).toHaveBeenCalledWith({ kind: 'customer' }, 'r1', file);
      expect(document).toEqual({ id: 'd1' });
      done();
    });
  });
});
