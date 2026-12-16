import { OfferInvoicingConfigService } from './offer-invoicing-config.service';

describe('OfferInvoicingConfigService', () => {
  const service = new OfferInvoicingConfigService();

  afterEach(() => {
    delete process.env.BILLING_OFFER_INVOICING_MODE;
    delete process.env.BILLING_OFFER_INVOICE_DELAY_DAYS;
    service.onModuleInit();
  });

  it('invoices on acceptance by default (unchanged behaviour)', () => {
    service.onModuleInit();

    expect(service.getDefaults()).toEqual({ mode: 'immediate', delayDays: 14 });
  });

  it('reads the global default and falls back on invalid values', () => {
    process.env.BILLING_OFFER_INVOICING_MODE = 'Delayed';
    process.env.BILLING_OFFER_INVOICE_DELAY_DAYS = '30';
    service.onModuleInit();
    expect(service.getDefaults()).toEqual({ mode: 'delayed', delayDays: 30 });

    process.env.BILLING_OFFER_INVOICING_MODE = 'later';
    process.env.BILLING_OFFER_INVOICE_DELAY_DAYS = '0';
    service.onModuleInit();
    expect(service.getDefaults()).toEqual({ mode: 'immediate', delayDays: 14 });

    process.env.BILLING_OFFER_INVOICE_DELAY_DAYS = '400';
    service.onModuleInit();
    expect(service.getDefaults().delayDays).toBe(14);
  });

  it('prefers the stored offer values per facet', () => {
    process.env.BILLING_OFFER_INVOICING_MODE = 'manual';
    process.env.BILLING_OFFER_INVOICE_DELAY_DAYS = '7';
    service.onModuleInit();

    expect(service.resolve({ invoicingMode: 'delayed', invoiceDelayDays: 21 })).toEqual({
      mode: 'delayed',
      delayDays: 21,
    });
    expect(service.resolve({ invoicingMode: null, invoiceDelayDays: null })).toEqual({ mode: 'manual', delayDays: 7 });
    expect(service.resolve({ invoicingMode: 'bogus', invoiceDelayDays: 0 })).toEqual({ mode: 'manual', delayDays: 7 });
  });
});
