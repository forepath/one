jest.mock('archiver', () => ({
  ZipArchive: jest.fn().mockImplementation(() => {
    let destination: NodeJS.WritableStream | undefined;

    return {
      pipe: jest.fn((dest: NodeJS.WritableStream) => {
        destination = dest;

        return dest;
      }),
      append: jest.fn(),
      finalize: jest.fn(async () => {
        if (destination && typeof destination.write === 'function') {
          destination.write(Buffer.from('PK'));
          destination.end();
        }
      }),
      on: jest.fn(),
    };
  }),
}));

import { runWithTenantId } from '@forepath/shared/backend';

import { DatevExportScope, DatevExportStatus } from '../constants/datev-export.constants';

import { DatevExportService } from './datev-export.service';

describe('DatevExportService', () => {
  const configService = {
    isEnabled: jest.fn().mockReturnValue(true),
    resolveForTenant: jest.fn().mockReturnValue({
      consultantNumber: '1',
      clientNumber: '2',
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
      includeDocuments: false,
      includeBankPostings: true,
      dictationAbbr: 'DEC',
      fiscalYearStartMonth: 1,
    }),
    resolveUnified: jest.fn(),
  };
  const billingTenantService = {
    getConfiguredTenants: jest.fn().mockReturnValue(['default']),
  };
  const invoicesRepository = {
    findIssuedInPeriod: jest.fn().mockResolvedValue([]),
    findVoidedInPeriod: jest.fn().mockResolvedValue([]),
  };
  const supplierInvoicesRepository = {
    findIssuedInPeriod: jest.fn().mockResolvedValue([]),
    findVoidedInPeriod: jest.fn().mockResolvedValue([]),
  };
  const supplierProfilesRepository = { findById: jest.fn() };
  const exportRepository = {
    findByPeriod: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue({ id: 'exp-1', status: DatevExportStatus.PENDING }),
    update: jest.fn().mockImplementation((_id, data) =>
      Promise.resolve({
        id: 'exp-1',
        status: data.status ?? DatevExportStatus.COMPLETED,
        ...data,
      }),
    ),
  };
  const fileStorage = {
    writeDatevExportFile: jest.fn(),
  };
  const extfCsvService = {
    buildBookingBatchCsv: jest.fn().mockReturnValue(Buffer.from('csv')),
    buildDebtorBatchCsv: jest.fn().mockReturnValue(Buffer.from('debtors')),
  };
  const bookingMapper = {
    mapIssuedLineItem: jest.fn(),
    mapVoidedLineItem: jest.fn(),
    mapPartialCreditDocument: jest.fn(),
    mapIssuedSupplierLineItem: jest.fn(),
    mapVoidedSupplierLineItem: jest.fn(),
  };
  const debtorMapper = { mapDebtorRow: jest.fn() };
  const debtorAccountService = { resolveDebtorNumber: jest.fn() };
  const creditorAccountService = { resolveCreditorNumber: jest.fn() };
  const creditorMapper = { mapCreditorRow: jest.fn() };
  const documentArchiveService = {
    buildDocumentRelativePath: jest.fn(),
    buildBeleglink: jest.fn(),
    buildDocumentXml: jest.fn(),
    readInvoicePdf: jest.fn(),
  };
  const customerProfilesRepository = { findByUserId: jest.fn() };
  const voidDocumentsRepository = { findByInvoiceId: jest.fn() };
  const creditDocumentsRepository = { findWithdrawnInPeriod: jest.fn().mockResolvedValue([]) };
  const invoicePdfService = { readPdf: jest.fn() };
  const billingNotificationPublisher = {
    publishDatevExport: jest.fn(),
  };
  const service = new DatevExportService(
    configService as never,
    billingTenantService as never,
    invoicesRepository as never,
    customerProfilesRepository as never,
    supplierInvoicesRepository as never,
    supplierProfilesRepository as never,
    voidDocumentsRepository as never,
    creditDocumentsRepository as never,
    invoicePdfService as never,
    exportRepository as never,
    fileStorage as never,
    bookingMapper as never,
    debtorMapper as never,
    debtorAccountService as never,
    creditorAccountService as never,
    creditorMapper as never,
    extfCsvService as never,
    documentArchiveService as never,
    billingNotificationPublisher as never,
    { registerFromBuffer: jest.fn().mockResolvedValue({}) } as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    exportRepository.findByPeriod.mockResolvedValue(null);
    invoicesRepository.findIssuedInPeriod.mockResolvedValue([]);
    invoicesRepository.findVoidedInPeriod.mockResolvedValue([]);
    supplierInvoicesRepository.findIssuedInPeriod.mockResolvedValue([]);
    supplierInvoicesRepository.findVoidedInPeriod.mockResolvedValue([]);
    creditDocumentsRepository.findWithdrawnInPeriod.mockResolvedValue([]);
    billingTenantService.getConfiguredTenants.mockReturnValue(['default']);
    configService.isEnabled.mockReturnValue(true);
    configService.resolveForTenant.mockReturnValue({
      consultantNumber: '1',
      clientNumber: '2',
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
      includeDocuments: false,
      includeBankPostings: true,
      dictationAbbr: 'DEC',
      fiscalYearStartMonth: 1,
    });
  });

  it('returns existing completed export without force', async () => {
    exportRepository.findByPeriod.mockResolvedValue({
      id: 'existing',
      status: DatevExportStatus.COMPLETED,
    });

    const result = await runWithTenantId('default', () =>
      service.runExport({
        scope: DatevExportScope.TENANT,
        tenantId: 'default',
        year: 2026,
        month: 1,
        periodStart: new Date('2026-01-01'),
        periodEnd: new Date('2026-01-31'),
        triggeredBy: 'scheduler',
      }),
    );

    expect(result.id).toBe('existing');
    expect(fileStorage.writeDatevExportFile).not.toHaveBeenCalled();
    expect(billingNotificationPublisher.publishDatevExport).not.toHaveBeenCalled();
  });

  it('writes zip for empty month export', async () => {
    const result = await runWithTenantId('default', () =>
      service.runExport({
        scope: DatevExportScope.TENANT,
        tenantId: 'default',
        year: 2026,
        month: 1,
        periodStart: new Date('2026-01-01'),
        periodEnd: new Date('2026-01-31'),
        triggeredBy: 'scheduler',
      }),
    );

    expect(result.status).toBe(DatevExportStatus.COMPLETED);
    expect(fileStorage.writeDatevExportFile).toHaveBeenCalled();
    expect(extfCsvService.buildBookingBatchCsv).toHaveBeenCalled();
    expect(billingNotificationPublisher.publishDatevExport).toHaveBeenCalledWith(
      'datev_export.started',
      expect.objectContaining({ id: 'exp-1', status: DatevExportStatus.RUNNING }),
    );
    expect(billingNotificationPublisher.publishDatevExport).toHaveBeenCalledWith(
      'datev_export.completed',
      expect.objectContaining({ id: 'exp-1', status: DatevExportStatus.COMPLETED }),
    );
  });

  it('includes price_recalc partial credits from findWithdrawnInPeriod without reason filter', async () => {
    const invoice = {
      id: 'inv-credit',
      userId: 'user-1',
      invoiceNumber: 'INV-2026-00009',
      issuedAt: new Date('2026-01-05'),
      createdAt: new Date('2026-01-05'),
      lineItems: [{ description: 'Line', lineGross: 100, taxCategory: 'standard' }],
    };
    const credit = {
      id: 'credit-1',
      invoiceId: invoice.id,
      invoice,
      documentNumber: 'CN-2026-00001',
      creditNet: '10',
      creditGross: '11.9',
      reason: 'price_recalc',
      withdrawnAt: new Date('2026-01-15'),
      taxCategory: 'standard',
      description: 'Price recalc credit',
      sourceRef: 'price_recalc:2026-01-15:sub-1',
    };

    creditDocumentsRepository.findWithdrawnInPeriod.mockResolvedValue([credit]);
    customerProfilesRepository.findByUserId.mockResolvedValue({ userId: 'user-1', company: 'Co' });
    debtorAccountService.resolveDebtorNumber.mockResolvedValue(10_001);
    bookingMapper.mapPartialCreditDocument.mockReturnValue(['credit-row']);

    const result = await runWithTenantId('default', () =>
      service.runExport({
        scope: DatevExportScope.TENANT,
        tenantId: 'default',
        year: 2026,
        month: 1,
        periodStart: new Date('2026-01-01'),
        periodEnd: new Date('2026-01-31'),
        triggeredBy: 'scheduler',
      }),
    );

    expect(result.status).toBe(DatevExportStatus.COMPLETED);
    expect(creditDocumentsRepository.findWithdrawnInPeriod).toHaveBeenCalled();
    expect(bookingMapper.mapPartialCreditDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        credit: expect.objectContaining({ reason: 'price_recalc' }),
      }),
    );
  });

  it('uses distinct PDF paths for unified exports with same invoice numbers', async () => {
    const invoice = {
      id: 'inv-1',
      userId: 'user-1',
      invoiceNumber: 'INV-2026-00001',
      issuedAt: new Date('2026-01-10'),
      createdAt: new Date('2026-01-10'),
      lineItems: [{ description: 'Line', lineGross: 10, taxCategory: 'standard' }],
    };

    billingTenantService.getConfiguredTenants.mockReturnValue(['default', 'acme']);
    invoicesRepository.findIssuedInPeriod
      .mockResolvedValueOnce([invoice])
      .mockResolvedValueOnce([{ ...invoice, id: 'inv-2' }]);
    customerProfilesRepository.findByUserId.mockResolvedValue({ userId: 'user-1', company: 'Co' });
    debtorAccountService.resolveDebtorNumber.mockResolvedValue(10_001);
    bookingMapper.mapIssuedLineItem.mockReturnValue(['row']);
    documentArchiveService.buildDocumentRelativePath.mockImplementation(
      (_scope, tenantId, fileName) => `belege/${tenantId}/${fileName}`,
    );

    await service.runExport({
      scope: DatevExportScope.UNIFIED,
      tenantId: 'default',
      year: 2026,
      month: 1,
      periodStart: new Date('2026-01-01'),
      periodEnd: new Date('2026-01-31'),
      triggeredBy: 'scheduler',
    });

    const tenantIds = documentArchiveService.buildDocumentRelativePath.mock.calls.map((call) => call[1]);

    expect(tenantIds).toContain('default');
    expect(tenantIds).toContain('acme');
  });

  it('archives each PDF once and links only documents that have a stored PDF', async () => {
    const withPdf = {
      id: 'inv-a',
      userId: 'user-1',
      invoiceNumber: 'INV-A',
      pdfStorageKey: 'a.pdf',
      issuedAt: new Date('2026-01-10'),
      createdAt: new Date('2026-01-10'),
      lineItems: [
        { description: 'Line 1', lineGross: 10, taxCategory: 'standard' },
        { description: 'Line 2', lineGross: 20, taxCategory: 'standard' },
      ],
    };
    const withoutPdf = {
      ...withPdf,
      id: 'inv-b',
      invoiceNumber: 'INV-B',
      pdfStorageKey: null,
      lineItems: [withPdf.lineItems[0]],
    };

    configService.resolveForTenant.mockReturnValue({ ...configService.resolveForTenant(), includeDocuments: true });
    invoicesRepository.findIssuedInPeriod.mockResolvedValue([withPdf, withoutPdf]);
    customerProfilesRepository.findByUserId.mockResolvedValue({ userId: 'user-1', company: 'Acme' });
    debtorAccountService.resolveDebtorNumber.mockResolvedValue(10_001);
    bookingMapper.mapIssuedLineItem.mockReturnValue(['row']);
    documentArchiveService.buildDocumentRelativePath.mockImplementation(
      (_scope, _tenant, fileName) => `belege/${fileName}`,
    );
    documentArchiveService.buildBeleglink.mockImplementation((path) => `BEDI "${path}"`);
    documentArchiveService.readInvoicePdf.mockImplementation(async (invoice: { pdfStorageKey: string | null }) =>
      invoice.pdfStorageKey ? Buffer.from('%PDF') : null,
    );

    await service.runExport({
      scope: DatevExportScope.TENANT,
      tenantId: 'default',
      year: 2026,
      month: 1,
      periodStart: new Date('2026-01-01'),
      periodEnd: new Date('2026-01-31'),
      triggeredBy: 'scheduler',
    });

    expect(documentArchiveService.readInvoicePdf).toHaveBeenCalledTimes(2);

    const links = bookingMapper.mapIssuedLineItem.mock.calls.map((call) => [
      (call[0] as { invoice: { id: string } }).invoice.id,
      (call[0] as { documentLink?: string }).documentLink,
    ]);

    expect(links).toEqual([
      ['inv-a', 'BEDI "belege/INV-A.pdf"'],
      ['inv-a', 'BEDI "belege/INV-A.pdf"'],
      ['inv-b', undefined],
    ]);
  });

  it('books both the original and the cancellation for an invoice issued and voided in the same period', async () => {
    const invoice = {
      id: 'inv-v',
      userId: 'user-1',
      invoiceNumber: 'INV-V',
      status: 'void',
      issuedAt: new Date('2026-01-10'),
      voidedAt: new Date('2026-01-12'),
      createdAt: new Date('2026-01-10'),
      lineItems: [{ description: 'Line', lineGross: 10, taxCategory: 'standard' }],
    };

    invoicesRepository.findIssuedInPeriod.mockResolvedValue([invoice]);
    invoicesRepository.findVoidedInPeriod.mockResolvedValue([invoice]);
    customerProfilesRepository.findByUserId.mockResolvedValue({ userId: 'user-1', company: 'Acme' });
    debtorAccountService.resolveDebtorNumber.mockResolvedValue(10_001);
    bookingMapper.mapIssuedLineItem.mockReturnValue(['issued-row']);
    bookingMapper.mapVoidedLineItem.mockReturnValue(['void-row']);

    await service.runExport({
      scope: DatevExportScope.TENANT,
      tenantId: 'default',
      year: 2026,
      month: 1,
      periodStart: new Date('2026-01-01'),
      periodEnd: new Date('2026-01-31'),
      triggeredBy: 'scheduler',
    });

    expect(bookingMapper.mapIssuedLineItem).toHaveBeenCalledWith(expect.objectContaining({ invoice }));
    expect(bookingMapper.mapVoidedLineItem).toHaveBeenCalledWith(expect.objectContaining({ invoice }));
  });

  it('in ledger mode keeps document bookings dated before the accounting start next to the journal rows', async () => {
    const ledgerDatev = {
      isActive: () => true,
      buildRows: jest.fn().mockResolvedValue({ rows: [['journal-row']], allLocked: false }),
    };
    const accountingConfig = {
      isEnabled: () => true,
      getConfig: () => ({ startDate: '2026-01-11', functionalCurrency: 'EUR' }),
    };
    const ledgerService = new DatevExportService(
      configService as never,
      billingTenantService as never,
      invoicesRepository as never,
      customerProfilesRepository as never,
      supplierInvoicesRepository as never,
      supplierProfilesRepository as never,
      voidDocumentsRepository as never,
      creditDocumentsRepository as never,
      invoicePdfService as never,
      exportRepository as never,
      fileStorage as never,
      bookingMapper as never,
      debtorMapper as never,
      debtorAccountService as never,
      creditorAccountService as never,
      creditorMapper as never,
      extfCsvService as never,
      documentArchiveService as never,
      billingNotificationPublisher as never,
      { registerFromBuffer: jest.fn().mockResolvedValue({}) } as never,
      ledgerDatev as never,
      accountingConfig as never,
    );
    const invoice = (id: string, issuedAt: string) => ({
      id,
      userId: 'user-1',
      invoiceNumber: id,
      status: 'issued',
      issuedAt: new Date(issuedAt),
      createdAt: new Date(issuedAt),
      lineItems: [{ description: 'Line', lineGross: 10, taxCategory: 'standard' }],
    });

    invoicesRepository.findIssuedInPeriod.mockResolvedValue([
      invoice('INV-BEFORE', '2026-01-05T10:00:00Z'),
      invoice('INV-AFTER', '2026-01-20T10:00:00Z'),
    ]);
    invoicesRepository.findVoidedInPeriod.mockResolvedValue([]);
    customerProfilesRepository.findByUserId.mockResolvedValue({ userId: 'user-1', company: 'Acme' });
    debtorAccountService.resolveDebtorNumber.mockResolvedValue(10_001);
    bookingMapper.mapIssuedLineItem.mockImplementation(({ invoice: inv }: { invoice: { id: string } }) => [
      `row-${inv.id}`,
    ]);

    await ledgerService.runExport({
      scope: DatevExportScope.TENANT,
      tenantId: 'default',
      year: 2026,
      month: 1,
      periodStart: new Date('2026-01-01'),
      periodEnd: new Date('2026-01-31'),
      triggeredBy: 'scheduler',
      force: true,
    } as never);

    expect(extfCsvService.buildBookingBatchCsv).toHaveBeenLastCalledWith(
      expect.objectContaining({ bookingRows: [['row-INV-BEFORE'], ['journal-row']] }),
    );
  });

  it('fails unified export when an invoice has no customer profile', async () => {
    const invoice = {
      id: 'inv-1',
      userId: 'user-1',
      invoiceNumber: 'INV-1',
      issuedAt: new Date('2026-01-10'),
      createdAt: new Date('2026-01-10'),
      lineItems: [{ description: 'Line', lineGross: 10, taxCategory: 'standard' }],
    };

    invoicesRepository.findIssuedInPeriod.mockResolvedValue([invoice]);
    customerProfilesRepository.findByUserId.mockResolvedValue(null);

    const result = await service.runExport({
      scope: DatevExportScope.TENANT,
      tenantId: 'default',
      year: 2026,
      month: 1,
      periodStart: new Date('2026-01-01'),
      periodEnd: new Date('2026-01-31'),
      triggeredBy: 'scheduler',
    });

    expect(result.status).toBe(DatevExportStatus.FAILED);
    expect(result.errorMessage).toContain('Customer profile missing for invoice(s): inv-1');
    expect(billingNotificationPublisher.publishDatevExport).toHaveBeenCalledWith(
      'datev_export.started',
      expect.objectContaining({ id: 'exp-1', status: DatevExportStatus.RUNNING }),
    );
    expect(billingNotificationPublisher.publishDatevExport).toHaveBeenCalledWith(
      'datev_export.failed',
      expect.objectContaining({
        id: 'exp-1',
        status: DatevExportStatus.FAILED,
        errorMessage: expect.stringContaining('Customer profile missing'),
      }),
    );
  });

  it('uses per-tenant DATEV config for unified booking rows', async () => {
    const defaultConfig = {
      consultantNumber: '1',
      clientNumber: '2',
      chartOfAccounts: 'SKR03' as const,
      accountLength: 4,
      revenueAccountStandard: '8400',
      revenueAccountReduced: '8300',
      revenueAccountReverseCharge: '8336',
      revenueAccountOss: '8400',
      revenueAccountThirdCountry: '8338',
      debtorAccountStart: 10_000,
      debtorAccountEnd: 69_999,
      buKeyStandard: '',
      buKeyReduced: '',
      buKeyReverseCharge: '',
      buKeyOss: '',
      buKeyThirdCountry: '',
      includeDocuments: false,
      includeBankPostings: true,
      dictationAbbr: 'DEC',
      fiscalYearStartMonth: 1,
    };
    const acmeConfig = { ...defaultConfig, revenueAccountStandard: '8500' };
    const invoice = {
      id: 'inv-acme',
      userId: 'user-1',
      invoiceNumber: 'INV-ACME-1',
      issuedAt: new Date('2026-01-10'),
      createdAt: new Date('2026-01-10'),
      lineItems: [{ description: 'Line', lineGross: 10, taxCategory: 'standard' }],
    };

    configService.resolveUnified.mockReturnValue(defaultConfig);
    configService.resolveForTenant.mockImplementation((tenantId: string) =>
      tenantId === 'acme' ? acmeConfig : defaultConfig,
    );
    billingTenantService.getConfiguredTenants.mockReturnValue(['acme']);
    invoicesRepository.findIssuedInPeriod.mockResolvedValue([invoice]);
    customerProfilesRepository.findByUserId.mockResolvedValue({ userId: 'user-1', company: 'Acme' });
    debtorAccountService.resolveDebtorNumber.mockResolvedValue(10_001);
    bookingMapper.mapIssuedLineItem.mockReturnValue(['row']);

    await service.runExport({
      scope: DatevExportScope.UNIFIED,
      tenantId: 'default',
      year: 2026,
      month: 1,
      periodStart: new Date('2026-01-01'),
      periodEnd: new Date('2026-01-31'),
      triggeredBy: 'scheduler',
    });

    expect(bookingMapper.mapIssuedLineItem).toHaveBeenCalledWith(expect.objectContaining({ config: acmeConfig }));
  });

  describe('foreign-currency documents (legacy rows)', () => {
    const fx = { findRate: jest.fn() };
    const fxService = new DatevExportService(
      configService as never,
      billingTenantService as never,
      invoicesRepository as never,
      customerProfilesRepository as never,
      supplierInvoicesRepository as never,
      supplierProfilesRepository as never,
      voidDocumentsRepository as never,
      creditDocumentsRepository as never,
      invoicePdfService as never,
      exportRepository as never,
      fileStorage as never,
      bookingMapper as never,
      debtorMapper as never,
      debtorAccountService as never,
      creditorAccountService as never,
      creditorMapper as never,
      extfCsvService as never,
      documentArchiveService as never,
      billingNotificationPublisher as never,
      { registerFromBuffer: jest.fn().mockResolvedValue({}) } as never,
      undefined,
      undefined,
      undefined,
      fx as never,
    );
    const run = () =>
      runWithTenantId('default', () =>
        fxService.runExport({
          scope: DatevExportScope.TENANT,
          tenantId: 'default',
          year: 2026,
          month: 1,
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-01-31'),
          triggeredBy: 'scheduler',
        }),
      );
    const usdInvoice = {
      id: 'inv-usd',
      userId: 'user-1',
      invoiceNumber: 'INV-2026-00010',
      currency: 'USD',
      issuedAt: new Date('2026-01-12T10:00:00Z'),
      createdAt: new Date('2026-01-12T10:00:00Z'),
      lineItems: [{ description: 'Line', lineGross: 108.5, taxCategory: 'standard' }],
    };

    beforeEach(() => {
      customerProfilesRepository.findByUserId.mockResolvedValue({ userId: 'user-1', company: 'Co' });
      debtorAccountService.resolveDebtorNumber.mockResolvedValue(10_001);
      bookingMapper.mapIssuedLineItem.mockImplementation(() => ['row']);
    });

    it('passes the document rate at the issue date and labels the batch EUR', async () => {
      invoicesRepository.findIssuedInPeriod.mockResolvedValue([usdInvoice]);
      fx.findRate.mockResolvedValue({ rate: 1.085, rateDate: '2026-01-12', source: 'ecb' });

      const result = await run();

      expect(result.status).toBe(DatevExportStatus.COMPLETED);
      expect(fx.findRate).toHaveBeenCalledWith('USD', '2026-01-12', 'EUR');
      expect(bookingMapper.mapIssuedLineItem).toHaveBeenCalledWith(
        expect.objectContaining({ baseCurrency: 'EUR', fx: { currency: 'USD', rate: 1.085 } }),
      );
      expect(extfCsvService.buildBookingBatchCsv).toHaveBeenCalledWith(expect.objectContaining({ currency: 'EUR' }));
    });

    it('needs no rate for EUR documents', async () => {
      invoicesRepository.findIssuedInPeriod.mockResolvedValue([{ ...usdInvoice, currency: 'EUR' }]);

      await run();

      expect(fx.findRate).not.toHaveBeenCalled();
      expect(bookingMapper.mapIssuedLineItem).toHaveBeenCalledWith(
        expect.not.objectContaining({ fx: expect.anything() }),
      );
    });

    it('fails the export naming the document when a rate is missing', async () => {
      invoicesRepository.findIssuedInPeriod.mockResolvedValue([usdInvoice]);
      fx.findRate.mockResolvedValue(null);

      const result = await run();

      expect(result.status).toBe(DatevExportStatus.FAILED);
      expect(exportRepository.update).toHaveBeenCalledWith(
        'exp-1',
        expect.objectContaining({
          status: DatevExportStatus.FAILED,
          errorMessage: expect.stringContaining('INV-2026-00010 (USD, 2026-01-12)'),
        }),
      );
      expect(fileStorage.writeDatevExportFile).not.toHaveBeenCalled();
    });
  });
});
