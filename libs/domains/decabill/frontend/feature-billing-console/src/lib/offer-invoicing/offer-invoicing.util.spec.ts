import {
  emptyOfferInvoicingForm,
  formatOfferInvoicing,
  getOfferInvoiceDelayDaysError,
  offerInvoicingFormFromOffer,
  offerInvoicingFormToDto,
} from './offer-invoicing.util';

describe('offer-invoicing.util', () => {
  it('maps the stored values to the form and back (empty = global default)', () => {
    expect(offerInvoicingFormFromOffer({})).toEqual(emptyOfferInvoicingForm());
    expect(offerInvoicingFormFromOffer({ invoicingMode: 'delayed', invoiceDelayDays: 7 })).toEqual({
      invoicingMode: 'delayed',
      invoiceDelayDays: 7,
    });
    expect(offerInvoicingFormToDto(emptyOfferInvoicingForm())).toEqual({ invoicingMode: null, invoiceDelayDays: null });
    expect(offerInvoicingFormToDto({ invoicingMode: 'delayed', invoiceDelayDays: '21' as never })).toEqual({
      invoicingMode: 'delayed',
      invoiceDelayDays: 21,
    });
  });

  it('drops the days for modes that do not use them', () => {
    expect(offerInvoicingFormToDto({ invoicingMode: 'manual', invoiceDelayDays: 10 })).toEqual({
      invoicingMode: 'manual',
      invoiceDelayDays: null,
    });
    expect(offerInvoicingFormToDto({ invoicingMode: 'immediate', invoiceDelayDays: 10 }).invoiceDelayDays).toBeNull();
    // The default may be delayed: the days override it.
    expect(offerInvoicingFormToDto({ invoicingMode: '', invoiceDelayDays: 10 }).invoiceDelayDays).toBe(10);
  });

  it('validates the days (1 to 365, whole numbers)', () => {
    expect(getOfferInvoiceDelayDaysError({ invoicingMode: 'delayed', invoiceDelayDays: null })).toBeNull();
    expect(getOfferInvoiceDelayDaysError({ invoicingMode: 'delayed', invoiceDelayDays: 30 })).toBeNull();
    expect(getOfferInvoiceDelayDaysError({ invoicingMode: 'delayed', invoiceDelayDays: 0 })).toEqual(
      expect.any(String),
    );
    expect(getOfferInvoiceDelayDaysError({ invoicingMode: 'delayed', invoiceDelayDays: 366 })).toEqual(
      expect.any(String),
    );
    expect(getOfferInvoiceDelayDaysError({ invoicingMode: 'delayed', invoiceDelayDays: 2.5 })).toEqual(
      expect.any(String),
    );
  });

  it('describes the effective invoicing', () => {
    expect(formatOfferInvoicing(null)).toBe('');
    expect(formatOfferInvoicing({ mode: 'immediate', delayDays: 14 })).toBe('Invoiced on acceptance');
    expect(formatOfferInvoicing({ mode: 'delayed', delayDays: 14 })).toBe('Invoiced 14 days after fulfillment');
    expect(formatOfferInvoicing({ mode: 'manual', delayDays: 14 })).toBe('Invoiced separately once provided');
  });
});
