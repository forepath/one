import { DeliveryTermsCode } from '@decabill/documents-api';
import { BadRequestException } from '@nestjs/common';

import { DocumentTermsService } from './document-terms.service';

describe('DocumentTermsService', () => {
  const envKeys = [
    'BILLING_DEFAULT_PAYMENT_DUE_DAYS',
    'BILLING_DEFAULT_DELIVERY_TERMS_CODE',
    'BILLING_DEFAULT_DELIVERY_TERMS_PLACE',
    'BILLING_DEFAULT_DELIVERY_TERMS_TEXT',
    'BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE',
  ] as const;
  const createService = (): DocumentTermsService => {
    const service = new DocumentTermsService();

    service.onModuleInit();

    return service;
  };

  afterEach(() => {
    for (const key of envKeys) {
      delete process.env[key];
    }
  });

  it('defaults to 14 days and no delivery terms', () => {
    expect(createService().getDefaults()).toEqual({ paymentDueDays: 14, deliveryTerms: null });
  });

  it('reads payment days and an Incoterms rule (case-insensitive) with place', () => {
    process.env.BILLING_DEFAULT_PAYMENT_DUE_DAYS = '30';
    process.env.BILLING_DEFAULT_DELIVERY_TERMS_CODE = ' fca ';
    process.env.BILLING_DEFAULT_DELIVERY_TERMS_PLACE = 'Hamburg';

    expect(createService().getDefaults()).toEqual({
      paymentDueDays: 30,
      deliveryTerms: { code: DeliveryTermsCode.FCA, place: 'Hamburg', text: null },
    });
  });

  it('reads custom delivery terms text', () => {
    process.env.BILLING_DEFAULT_DELIVERY_TERMS_CODE = 'CUSTOM';
    process.env.BILLING_DEFAULT_DELIVERY_TERMS_TEXT = 'Online access within 24 hours';

    expect(createService().getDefaults().deliveryTerms).toEqual({
      code: DeliveryTermsCode.CUSTOM,
      place: null,
      text: 'Online access within 24 hours',
    });
  });

  it.each(['-1', '366', '1.5', 'abc'])('ignores invalid payment days %p', (value) => {
    process.env.BILLING_DEFAULT_PAYMENT_DUE_DAYS = value;

    expect(createService().getDefaults().paymentDueDays).toBe(14);
  });

  it('ignores an unknown code or CUSTOM without text', () => {
    process.env.BILLING_DEFAULT_DELIVERY_TERMS_CODE = 'DAT';
    expect(createService().getDefaults().deliveryTerms).toBeNull();

    process.env.BILLING_DEFAULT_DELIVERY_TERMS_CODE = 'CUSTOM';
    expect(createService().getDefaults().deliveryTerms).toBeNull();
  });

  it('resolves layers before the defaults', () => {
    process.env.BILLING_DEFAULT_PAYMENT_DUE_DAYS = '30';
    const service = createService();

    expect(service.resolve({ paymentDueDays: 7 }, { paymentDueDays: 10 }).paymentDueDays).toBe(7);
    expect(service.resolve(undefined, { paymentDueDays: null }).paymentDueDays).toBe(30);
  });

  it('uses the per-language default delivery terms text for documents in that language', () => {
    process.env.BILLING_DEFAULT_DELIVERY_TERMS_CODE = 'CUSTOM';
    process.env.BILLING_DEFAULT_DELIVERY_TERMS_TEXT = 'Online access';
    process.env.BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE = 'Online-Zugang';

    const service = createService();

    expect(service.resolveFor('de').deliveryTerms).toEqual({
      code: DeliveryTermsCode.CUSTOM,
      place: null,
      text: 'Online-Zugang',
    });
    expect(service.resolveFor('en').deliveryTerms?.text).toBe('Online access');
    expect(service.resolve().deliveryTerms?.text).toBe('Online access');
    expect(
      service.resolveFor('de', {
        paymentDueDays: null,
        deliveryTerms: { code: DeliveryTermsCode.EXW, place: null, text: null },
      }).deliveryTerms?.code,
    ).toBe(DeliveryTermsCode.EXW);
  });

  it('accepts a German-only default text', () => {
    process.env.BILLING_DEFAULT_DELIVERY_TERMS_CODE = 'CUSTOM';
    process.env.BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE = 'Online-Zugang';

    expect(createService().resolveFor('de').deliveryTerms?.text).toBe('Online-Zugang');
  });
});

describe('DocumentTermsService with terms', () => {
  const terms = new DocumentTermsService();

  describe('normalizeDeliveryTerms', () => {
    it('returns null (inherit) for an empty code', () => {
      expect(terms.normalizeDeliveryTerms({})).toBeNull();
      expect(terms.normalizeDeliveryTerms({ deliveryTermsCode: null, deliveryTermsText: 'ignored' })).toBeNull();
      expect(terms.normalizeDeliveryTerms({ deliveryTermsCode: '' })).toBeNull();
    });

    it('keeps the named place for Incoterms rules and drops text', () => {
      expect(
        terms.normalizeDeliveryTerms({
          deliveryTermsCode: DeliveryTermsCode.FCA,
          deliveryTermsPlace: '  Hamburg \t Port ',
          deliveryTermsText: 'ignored',
        }),
      ).toEqual({ code: DeliveryTermsCode.FCA, place: 'Hamburg Port', text: null });
    });

    it('requires text for CUSTOM and drops the place', () => {
      expect(
        terms.normalizeDeliveryTerms({
          deliveryTermsCode: DeliveryTermsCode.CUSTOM,
          deliveryTermsPlace: 'ignored',
          deliveryTermsText: ' Online access\r\nwithin 24h ',
        }),
      ).toEqual({ code: DeliveryTermsCode.CUSTOM, place: null, text: 'Online access\nwithin 24h' });
      expect(() =>
        terms.normalizeDeliveryTerms({ deliveryTermsCode: DeliveryTermsCode.CUSTOM, deliveryTermsText: '  \n ' }),
      ).toThrow(BadRequestException);
    });

    it('rejects unknown codes', () => {
      expect(() => terms.normalizeDeliveryTerms({ deliveryTermsCode: 'DAT' })).toThrow(BadRequestException);
      expect(() => terms.normalizeDeliveryTerms({ deliveryTermsCode: 'dap' })).toThrow(BadRequestException);
    });
  });

  describe('delivery terms with XML-invalid code units', () => {
    it('normalizes custom text and named place on input and when read back', () => {
      expect(
        terms.normalizeDeliveryTerms({
          deliveryTermsCode: DeliveryTermsCode.CUSTOM,
          deliveryTermsText: 'Online\uD800 access',
        }),
      ).toEqual({ code: DeliveryTermsCode.CUSTOM, place: null, text: 'Online access' });
      expect(
        terms.normalizeDeliveryTerms({ deliveryTermsCode: DeliveryTermsCode.DAP, deliveryTermsPlace: 'Berlin\uFFFE' }),
      ).toEqual({ code: DeliveryTermsCode.DAP, place: 'Berlin', text: null });
    });

    it('rejects custom terms whose text is only invalid code units', () => {
      expect(() =>
        terms.normalizeDeliveryTerms({ deliveryTermsCode: DeliveryTermsCode.CUSTOM, deliveryTermsText: '\uD800' }),
      ).toThrow(BadRequestException);
    });
  });

  describe('normalizePaymentDueDays', () => {
    it('accepts 0..365 and null', () => {
      expect(terms.normalizePaymentDueDays(undefined)).toBeNull();
      expect(terms.normalizePaymentDueDays(null)).toBeNull();
      expect(terms.normalizePaymentDueDays(0)).toBe(0);
      expect(terms.normalizePaymentDueDays(365)).toBe(365);
    });

    it.each([-1, 366, 1.5, Number.NaN])('rejects %p', (value) => {
      expect(() => terms.normalizePaymentDueDays(value)).toThrow(BadRequestException);
    });
  });

  describe('formatting', () => {
    it('formats Incoterms with and without a named place', () => {
      expect(terms.formatDeliveryTerms({ code: DeliveryTermsCode.DDP, place: 'Vienna, Austria', text: null })).toBe(
        'DDP – Delivered Duty Paid, Vienna, Austria (Incoterms® 2020)',
      );
      expect(terms.formatDeliveryTerms({ code: DeliveryTermsCode.EXW, place: null, text: null })).toBe(
        'EXW – Ex Works (Incoterms® 2020)',
      );
      expect(terms.formatDeliveryTerms({ code: DeliveryTermsCode.CUSTOM, place: null, text: 'Online access' })).toBe(
        'Online access',
      );
      expect(terms.formatDeliveryTerms(null)).toBeUndefined();
    });

    it('formats payment terms', () => {
      expect(terms.formatPaymentTerms(null)).toBeUndefined();
      expect(terms.formatPaymentTerms(0)).toBe('Payable immediately without deduction.');
      expect(terms.formatPaymentTerms(1)).toBe('Payable within 1 day of the invoice date without deduction.');
      expect(terms.formatPaymentTerms(30)).toBe('Payable within 30 days of the invoice date without deduction.');
    });

    it('formats payment and delivery terms in German', () => {
      expect(terms.formatPaymentTerms(0, 'de')).toBe('Zahlbar sofort ohne Abzug.');
      expect(terms.formatPaymentTerms(1, 'de')).toBe('Zahlbar innerhalb von 1 Tag ab Rechnungsdatum ohne Abzug.');
      expect(terms.formatPaymentTerms(14, 'de')).toBe('Zahlbar innerhalb von 14 Tagen ab Rechnungsdatum ohne Abzug.');
      expect(terms.formatDeliveryTerms({ code: DeliveryTermsCode.DDP, place: 'Wien', text: null }, 'de')).toBe(
        'DDP – Geliefert verzollt, Wien (Incoterms® 2020)',
      );
      expect(
        terms.formatDeliveryTerms({ code: DeliveryTermsCode.CUSTOM, place: null, text: 'Online access' }, 'de'),
      ).toBe('Online access');
    });
  });
});
