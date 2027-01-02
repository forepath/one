import { emptyDocumentTermsForm } from '@decabill/documents-api';

import {
  formatDeliveryTermsLabel,
  formatPaymentTermsLabel,
  getDeliveryTermsOptions,
  getDeliveryTermsPlaceError,
  getDeliveryTermsTextError,
  getPaymentDueDaysError,
} from './document-terms.labels';

describe('document terms labels', () => {
  it('lists the eleven Incoterms® 2020 rules followed by the manual option', () => {
    const options = getDeliveryTermsOptions();

    expect(options.map((option) => option.value)).toEqual([
      'EXW',
      'FCA',
      'CPT',
      'CIP',
      'DAP',
      'DPU',
      'DDP',
      'FAS',
      'FOB',
      'CFR',
      'CIF',
      'CUSTOM',
    ]);
    expect(options[4].label).toBe('DAP – Delivered at Place');
  });
  it('formats payment terms', () => {
    expect(formatPaymentTermsLabel(null)).toBeUndefined();
    expect(formatPaymentTermsLabel(0)).toBe('Payable immediately');
    expect(formatPaymentTermsLabel(1)).toBe('Payable within 1 day of the invoice date');
    expect(formatPaymentTermsLabel(30)).toBe('Payable within 30 days of the invoice date');
  });
  it('formats delivery terms', () => {
    expect(
      formatDeliveryTermsLabel({ deliveryTermsCode: 'DAP', deliveryTermsPlace: 'Berlin', deliveryTermsText: null }),
    ).toBe('DAP – Delivered at Place, Berlin (Incoterms® 2020)');
    expect(
      formatDeliveryTermsLabel({
        deliveryTermsCode: 'CUSTOM',
        deliveryTermsPlace: null,
        deliveryTermsText: ' Online ',
      }),
    ).toBe('Online');
    expect(
      formatDeliveryTermsLabel({ deliveryTermsCode: null, deliveryTermsPlace: null, deliveryTermsText: null }),
    ).toBeUndefined();
  });
  it('explains what is wrong in the form', () => {
    const form = emptyDocumentTermsForm();

    expect([getDeliveryTermsTextError(form), getDeliveryTermsPlaceError(form), getPaymentDueDaysError(form)]).toEqual([
      null,
      null,
      null,
    ]);

    form.deliveryTermsCode = 'CUSTOM';
    expect(getDeliveryTermsTextError(form)).toBe('Enter the delivery terms.');

    form.deliveryTermsText = 'x'.repeat(1001);
    expect(getDeliveryTermsTextError(form)).toContain('1000');

    form.deliveryTermsCode = 'DAP';
    form.deliveryTermsPlace = 'x'.repeat(256);
    expect(getDeliveryTermsPlaceError(form)).toContain('255');

    form.paymentDueDays = '400';
    expect(getPaymentDueDaysError(form)).toContain('365');
  });
});
