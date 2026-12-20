import { DatevExportScope, DATEV_BOOKING_ROW_FIELD_COUNT } from '../constants/datev-export.constants';
import { TaxCategory } from '../constants/tax-category.constants';
import { TaxMode } from '../constants/tax-mode.constants';
import type { InvoiceLineItemEntity } from '../entities/invoice-line-item.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';

import { DatevBookingMapperService } from './datev-booking-mapper.service';
import type { DatevTenantExportConfig } from './datev-export-config.service';

describe('DatevBookingMapperService', () => {
  const outputLanguage = { defaultLanguage: jest.fn(() => 'en') };
  const service = new DatevBookingMapperService(outputLanguage as never);
  const config: DatevTenantExportConfig = {
    consultantNumber: '1234567',
    clientNumber: '56789',
    chartOfAccounts: 'SKR03',
    accountLength: 4,
    revenueAccountStandard: '8400',
    revenueAccountReduced: '8300',
    revenueAccountReverseCharge: '8336',
    revenueAccountOss: '8400',
    revenueAccountThirdCountry: '8338',
    expenseAccountStandard: '4900',
    expenseAccountReduced: '4800',
    expenseAccountReverseCharge: '4836',
    expenseAccountOss: '4900',
    expenseAccountThirdCountry: '4838',
    debtorAccountStart: 10_000,
    debtorAccountEnd: 69_999,
    creditorAccountStart: 70_000,
    creditorAccountEnd: 99_999,
    buKeyStandard: '',
    buKeyReduced: '',
    buKeyReverseCharge: '',
    buKeyOss: '',
    buKeyThirdCountry: '',
    expenseBuKeyStandard: '',
    expenseBuKeyReduced: '',
    includeDocuments: true,
    includeBankPostings: true,
    dictationAbbr: 'DEC',
    fiscalYearStartMonth: 1,
  };
  const line = (overrides: Partial<InvoiceLineItemEntity> = {}): InvoiceLineItemEntity =>
    ({
      description: 'Hosting subscription',
      lineGross: 119,
      taxCategory: TaxCategory.STANDARD,
      ...overrides,
    }) as InvoiceLineItemEntity;
  const invoice = (overrides: Partial<InvoiceEntity> = {}): InvoiceEntity =>
    ({
      id: 'inv-1',
      invoiceNumber: 'INV-2026-00001',
      issuedAt: new Date('2026-01-15T12:00:00Z'),
      createdAt: new Date('2026-01-15T12:00:00Z'),
      ...overrides,
    }) as InvoiceEntity;

  it('maps issued line item with S and standard revenue account', () => {
    const row = service.mapIssuedLineItem({
      line: line(),
      invoice: invoice(),
      debtorAccount: 10_001,
      config,
      scope: DatevExportScope.TENANT,
    });

    expect(row).toHaveLength(DATEV_BOOKING_ROW_FIELD_COUNT);
    expect(row[0]).toBe('119,00');
    expect(row[1]).toBe('S');
    expect(row[6]).toBe('10001');
    expect(row[7]).toBe('8400');
    expect(row[10]).toBe('INV-2026-00001');
  });

  it('maps reduced tax to 8300 revenue account', () => {
    const row = service.mapIssuedLineItem({
      line: line({ taxCategory: TaxCategory.REDUCED }),
      invoice: invoice(),
      debtorAccount: 10_001,
      config,
      scope: DatevExportScope.TENANT,
    });

    expect(row[7]).toBe('8300');
  });

  it('maps shipping lines with domestic VAT to the shipping revenue account when one is set', () => {
    const shipping = {
      line: line({ lineKind: 'shipping' }),
      invoice: invoice(),
      debtorAccount: 10_001,
      scope: DatevExportScope.TENANT,
    };

    expect(service.mapIssuedLineItem({ ...shipping, config })[7]).toBe('8400');
    expect(service.mapIssuedLineItem({ ...shipping, config: { ...config, revenueAccountShipping: '8750' } })[7]).toBe(
      '8750',
    );
    // Regular lines keep their account; reverse charge keeps its special account.
    expect(
      service.mapIssuedLineItem({
        ...shipping,
        line: line(),
        config: { ...config, revenueAccountShipping: '8750' },
      })[7],
    ).toBe('8400');
    expect(
      service.mapIssuedLineItem({
        ...shipping,
        invoice: invoice({ taxMode: TaxMode.EU_REVERSE_CHARGE }),
        config: { ...config, revenueAccountShipping: '8750' },
      })[7],
    ).toBe(config.revenueAccountReverseCharge);
  });

  it('maps voided line item with H and credit note number', () => {
    const row = service.mapVoidedLineItem({
      line: line(),
      invoice: invoice(),
      debtorAccount: 10_001,
      config,
      scope: DatevExportScope.TENANT,
      voidedAt: new Date('2026-02-01T12:00:00Z'),
    });

    expect(row[1]).toBe('H');
    expect(row[10]).toBe('INV-2026-00001-CN');
  });

  it('maps voided reduced line item to 8300 revenue account', () => {
    const row = service.mapVoidedLineItem({
      line: line({ taxCategory: TaxCategory.REDUCED }),
      invoice: invoice(),
      debtorAccount: 10_001,
      config,
      scope: DatevExportScope.TENANT,
      voidedAt: new Date('2026-02-01T12:00:00Z'),
    });

    expect(row[1]).toBe('H');
    expect(row[7]).toBe('8300');
  });

  it('maps partial credit document with H and reduced revenue account', () => {
    const row = service.mapPartialCreditDocument({
      credit: {
        documentNumber: 'PCN-2026-00001',
        creditGross: 50,
        taxCategory: TaxCategory.REDUCED,
        description: 'Unused subscription period (SUB-1)',
        withdrawnAt: new Date('2026-02-01T12:00:00Z'),
      } as never,
      invoice: invoice(),
      debtorAccount: 10_001,
      config,
      scope: DatevExportScope.TENANT,
    });

    expect(row[0]).toBe('50,00');
    expect(row[1]).toBe('H');
    expect(row[7]).toBe('8300');
    expect(row[10]).toBe('PCN-2026-00001');
    expect(row[13]).toContain('Unused subscription period');
  });

  it('generates booking texts in the tenant default language and keeps document numbers', () => {
    const params = {
      credit: {
        documentNumber: 'PCN-2026-00002',
        creditGross: 50,
        taxCategory: TaxCategory.STANDARD,
        description: null,
        withdrawnAt: new Date('2026-02-01T12:00:00Z'),
      } as never,
      invoice: invoice({ buyerVatId: 'DE123456789' }),
      debtorAccount: 10_001,
      config,
      scope: DatevExportScope.TENANT,
    };

    expect(service.mapPartialCreditDocument(params)[13]).toBe('Withdrawal credit PCN-2026-00002 VAT DE123456789');

    outputLanguage.defaultLanguage.mockReturnValue('de');

    expect(service.mapPartialCreditDocument(params)[13]).toBe(
      'Widerrufsgutschrift PCN-2026-00002 USt-IdNr. DE123456789',
    );
    outputLanguage.defaultLanguage.mockReturnValue('en');
  });

  it('neutralizes a spreadsheet formula in the booking text', () => {
    const row = service.mapIssuedLineItem({
      line: line({ description: '=HYPERLINK("http://evil.example")' }),
      invoice: invoice(),
      debtorAccount: 10_001,
      config,
      scope: DatevExportScope.TENANT,
    });

    expect(row[13]?.startsWith(`'=HYPERLINK`)).toBe(true);
  });

  it('prefixes booking text with tenant slug for unified exports', () => {
    const row = service.mapIssuedLineItem({
      line: line(),
      invoice: invoice(),
      debtorAccount: 10_001,
      config,
      scope: DatevExportScope.UNIFIED,
      tenantSlug: 'acme',
    });

    expect(row[13]).toContain('[acme]');
  });

  it('sets Beleglink when document link provided', () => {
    const row = service.mapIssuedLineItem({
      line: line(),
      invoice: invoice(),
      debtorAccount: 10_001,
      config,
      scope: DatevExportScope.TENANT,
      documentLink: 'BEDI "belege/INV-2026-00001.pdf"',
    });

    expect(row[19]).toBe('BEDI "belege/INV-2026-00001.pdf"');
  });

  it("fills Beleginfo 1 with the customer's purchase order (formula-safe) and leaves it empty without one", () => {
    const withReference = service.mapIssuedLineItem({
      line: line(),
      invoice: invoice({ customerOrderReference: '=HYPERLINK("x")' }),
      debtorAccount: 10_001,
      config,
      scope: DatevExportScope.TENANT,
    });
    const without = service.mapIssuedLineItem({
      line: line(),
      invoice: invoice(),
      debtorAccount: 10_001,
      config,
      scope: DatevExportScope.TENANT,
    });

    expect(withReference[20]).toBe('Kundenreferenz');
    expect(withReference[21]).not.toMatch(/^=/);
    expect(withReference[21]).toContain('HYPERLINK');
    expect(without[20]).toBe('');
    expect(without[21]).toBe('');
  });

  it('fills Beleginfo 1 with our purchase order on supplier rows', () => {
    const row = service.mapIssuedSupplierLineItem({
      line: line() as never,
      invoice: {
        id: 'sinv-1',
        invoiceNumber: 'SINV-2026-00001',
        issueDate: '2026-01-15',
        createdAt: new Date('2026-01-15T12:00:00Z'),
        ourOrderReference: 'BEST-2026-17',
      } as never,
      creditorAccount: 70_001,
      config,
      scope: DatevExportScope.TENANT,
    });

    expect(row[20]).toBe('Bestellnummer');
    expect(row[21]).toBe('BEST-2026-17');
  });

  it('maps issued supplier line item with AP polarity (H on creditor)', () => {
    const supplierLine = line();
    const supplierInvoice = {
      id: 'sinv-1',
      invoiceNumber: 'SINV-2026-00001',
      issueDate: '2026-01-15',
      issuedAt: new Date('2026-01-15T12:00:00Z'),
      createdAt: new Date('2026-01-15T12:00:00Z'),
      taxMode: undefined,
    } as never;
    const row = service.mapIssuedSupplierLineItem({
      line: supplierLine as never,
      invoice: supplierInvoice,
      creditorAccount: 70_001,
      config,
      scope: DatevExportScope.TENANT,
    });

    expect(row[1]).toBe('H');
    expect(row[6]).toBe('70001');
    expect(row[7]).toBe('4900');
    expect(row[10]).toBe('SINV-2026-00001');
  });

  describe('currency columns', () => {
    it('labels rows in the batch currency without foreign-currency fields', () => {
      const row = service.mapIssuedLineItem({
        line: line(),
        invoice: invoice(),
        debtorAccount: 10_001,
        config,
        scope: DatevExportScope.TENANT,
      });

      expect(row[2]).toBe('EUR');
      expect(row.slice(3, 6)).toEqual(['', '', '']);
    });

    it('fills WKZ Umsatz, Kurs, Basis-Umsatz and WKZ Basis-Umsatz for foreign-currency documents', () => {
      const row = service.mapIssuedLineItem({
        line: line({ lineGross: 108.5 }),
        invoice: invoice(),
        debtorAccount: 10_001,
        config,
        scope: DatevExportScope.TENANT,
        baseCurrency: 'EUR',
        fx: { currency: 'usd', rate: 1.085 },
      });

      expect(row[0]).toBe('108,50');
      expect(row[2]).toBe('USD');
      expect(row[3]).toBe('1,085');
      expect(row[4]).toBe('100,00');
      expect(row[5]).toBe('EUR');
    });

    it('converts voids and partial credits the same way', () => {
      const voided = service.mapVoidedLineItem({
        line: line({ lineGross: 21.7 }),
        invoice: invoice(),
        debtorAccount: 10_001,
        config,
        scope: DatevExportScope.TENANT,
        voidedAt: new Date('2026-02-01T00:00:00Z'),
        fx: { currency: 'USD', rate: 1.085 },
      });

      expect(voided[1]).toBe('H');
      expect(voided[2]).toBe('USD');
      expect(voided[4]).toBe('20,00');
      expect(voided[5]).toBe('EUR');
    });
  });
});
