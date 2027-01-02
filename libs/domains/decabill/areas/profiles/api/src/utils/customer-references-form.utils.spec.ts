import {
  customerReferencesFormToInput,
  customerReferencesToForm,
  emptyCustomerReferencesForm,
  hasReferencesInput,
  isCustomerReferencesFormValid,
} from './customer-references-form.utils';

describe('customer references form', () => {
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

  it('detects references', () => {
    expect(hasReferencesInput({ orderReference: ' ' })).toBe(false);
    expect(hasReferencesInput({ buyerReference: 'L-1' })).toBe(true);
  });
});
