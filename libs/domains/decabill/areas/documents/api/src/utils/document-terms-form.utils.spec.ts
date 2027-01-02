import {
  documentTermsFormFromTerms,
  documentTermsFormToInput,
  emptyDocumentTermsForm,
  isDocumentTermsFormValid,
  parsePaymentDueDays,
} from './document-terms-form.utils';

describe('document terms form', () => {
  it('parses payment days (empty = inherit, invalid = NaN)', () => {
    expect(parsePaymentDueDays('')).toBeNull();
    expect(parsePaymentDueDays(null)).toBeNull();
    expect(parsePaymentDueDays('0')).toBe(0);
    expect(parsePaymentDueDays(30)).toBe(30);
    expect(parsePaymentDueDays('1.5')).toBeNaN();
    expect(parsePaymentDueDays('-1')).toBeNaN();
    expect(parsePaymentDueDays('366')).toBeNaN();
  });
  it('maps the form to an API payload that clears inherited fields with null', () => {
    expect(documentTermsFormToInput(emptyDocumentTermsForm())).toEqual({
      paymentDueDays: null,
      deliveryTermsCode: null,
      deliveryTermsPlace: null,
      deliveryTermsText: null,
    });
    expect(
      documentTermsFormToInput({
        paymentDueDays: '21',
        deliveryTermsCode: 'FCA',
        deliveryTermsPlace: ' Hamburg ',
        deliveryTermsText: 'stale custom text',
      }),
    ).toEqual({ paymentDueDays: 21, deliveryTermsCode: 'FCA', deliveryTermsPlace: 'Hamburg', deliveryTermsText: null });
    expect(
      documentTermsFormToInput({
        paymentDueDays: '',
        deliveryTermsCode: 'CUSTOM',
        deliveryTermsPlace: 'stale place',
        deliveryTermsText: ' Online access ',
      }),
    ).toEqual({
      paymentDueDays: null,
      deliveryTermsCode: 'CUSTOM',
      deliveryTermsPlace: null,
      deliveryTermsText: 'Online access',
    });
  });
  it('round-trips stored terms into the form', () => {
    expect(
      documentTermsFormFromTerms({
        paymentDueDays: 0,
        deliveryTermsCode: 'DAP',
        deliveryTermsPlace: 'Berlin',
        deliveryTermsText: null,
      }),
    ).toEqual({ paymentDueDays: 0, deliveryTermsCode: 'DAP', deliveryTermsPlace: 'Berlin', deliveryTermsText: '' });
    expect(documentTermsFormFromTerms(null)).toEqual(emptyDocumentTermsForm());
  });
  it('validates the form', () => {
    const form = emptyDocumentTermsForm();

    expect(isDocumentTermsFormValid(form)).toBe(true);

    form.deliveryTermsCode = 'CUSTOM';
    expect(isDocumentTermsFormValid(form)).toBe(false);

    form.deliveryTermsText = 'Online access';
    form.paymentDueDays = '400';
    expect(isDocumentTermsFormValid(form)).toBe(false);
    expect(isDocumentTermsFormValid(form, false)).toBe(true);
  });
  it('limits the place of a rule', () => {
    const form = {
      ...emptyDocumentTermsForm(),
      deliveryTermsCode: 'DAP' as const,
      deliveryTermsPlace: 'x'.repeat(256),
    };

    expect(isDocumentTermsFormValid(form)).toBe(false);
  });
});
