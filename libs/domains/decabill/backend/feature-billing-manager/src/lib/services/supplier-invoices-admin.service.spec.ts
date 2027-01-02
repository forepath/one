import { BadRequestException } from '@nestjs/common';

import { InvoiceStatus } from '../constants/invoice-status.constants';
import { SupplierDocumentSource } from '../constants/supplier-document-source.constants';

import { SupplierInvoicesAdminService } from './supplier-invoices-admin.service';

describe('SupplierInvoicesAdminService', () => {
  const supplierInvoicesRepository = {
    findByIdOrThrow: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    findIdByInvoiceNumber: jest.fn().mockResolvedValue(null),
  };
  const supplierInvoiceLineItemsRepository = {
    findByInvoiceId: jest.fn(),
    createMany: jest.fn(),
    deleteByInvoiceId: jest.fn(),
  };
  const supplierProfilesRepository = { getById: jest.fn() };
  const supplierContractsService = { getOrCreateByNumber: jest.fn() };
  const supplierInvoiceNumberSequencesRepository = { nextInvoiceNumber: jest.fn() };
  const taxCalculationService = {
    computeLines: jest.fn().mockReturnValue({
      subtotalNet: 100,
      taxTotal: 19,
      totalGross: 119,
      lines: [
        {
          description: 'Line',
          quantity: 1,
          unitPriceNet: 100,
          taxCategory: 'standard',
          taxRate: 19,
          lineNet: 100,
          lineTax: 19,
          lineGross: 119,
        },
      ],
      taxTreatment: { taxMode: 'domestic_vat', taxCountryCode: 'DE' },
      resolvedTaxRate: 19,
    }),
  };
  const billingIssuerConfigService = {
    getConfig: jest.fn().mockReturnValue({ country: 'DE' }),
    assertConfigured: jest.fn(),
  };
  const supplierInvoicePdfService = { generateAndStore: jest.fn().mockResolvedValue('generated.pdf') };
  const fileStorage = { writeSupplierInvoiceFile: jest.fn() };
  const storedFileRegistry = { registerFromBuffer: jest.fn().mockResolvedValue({}) };
  const auditLog = { log: jest.fn() };
  const billingNotificationPublisher = {
    publishSupplierInvoiceCreated: jest.fn(),
    publishSupplierInvoiceIssued: jest.fn(),
    publishSupplierInvoiceDraft: jest.fn(),
    publishSupplierInvoiceDocumentUploaded: jest.fn(),
  };
  const entityRepository = { update: jest.fn() };
  const manager = { getRepository: jest.fn(() => entityRepository) };
  const dataSource = { transaction: jest.fn(async (work: (m: typeof manager) => Promise<unknown>) => work(manager)) };
  const documentSettlementService = { listForDocument: jest.fn().mockResolvedValue([]), apply: jest.fn() };
  const referenceDocuments = { listByOwner: jest.fn(async () => [{ id: 'note' }]), deleteByOwner: jest.fn() };
  const postingPort = { onSupplierInvoiceIssued: jest.fn(), onSupplierInvoiceVoided: jest.fn() };
  const service = new SupplierInvoicesAdminService(
    supplierInvoicesRepository as never,
    supplierInvoiceLineItemsRepository as never,
    supplierProfilesRepository as never,
    supplierContractsService as never,
    supplierInvoiceNumberSequencesRepository as never,
    taxCalculationService as never,
    billingIssuerConfigService as never,
    supplierInvoicePdfService as never,
    fileStorage as never,
    auditLog as never,
    billingNotificationPublisher as never,
    storedFileRegistry as never,
    dataSource as never,
    documentSettlementService as never,
    { functionalCurrency: () => 'EUR' } as never,
    postingPort as never,
    referenceDocuments as never,
  );
  const draftInvoice = {
    id: 'inv-1',
    supplierId: 'supplier-1',
    status: InvoiceStatus.DRAFT,
    currency: 'EUR',
    subtotalNet: 100,
    taxTotal: 19,
    totalGross: 119,
    balanceDue: 119,
    issueDate: '2026-01-15',
    dueDate: '2026-01-29',
    hasUploadedDocument: false,
    createdAt: new Date(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    supplierProfilesRepository.getById.mockResolvedValue({ id: 'supplier-1', country: 'DE' });
    supplierInvoicesRepository.findByIdOrThrow.mockImplementation(async () => ({
      ...draftInvoice,
      lineItems: [{ description: 'Line', lineGross: 119, position: 0 }],
      supplier: { supplierNumber: 'SUP-000001', company: 'Acme' },
    }));
  });

  it('issue generates PDF when no uploaded document', async () => {
    supplierInvoicesRepository.update.mockResolvedValue({
      ...draftInvoice,
      status: InvoiceStatus.ISSUED,
      invoiceNumber: 'SINV-2026-00001',
      documentStorageKey: 'generated.pdf',
      documentSource: SupplierDocumentSource.GENERATED,
    });
    supplierInvoiceNumberSequencesRepository.nextInvoiceNumber.mockResolvedValue('SINV-2026-00001');

    await service.issue('inv-1', 'admin-1');

    expect(supplierInvoicePdfService.generateAndStore).toHaveBeenCalled();
    expect(billingNotificationPublisher.publishSupplierInvoiceIssued).toHaveBeenCalled();
  });

  it('issue books the invoice in the same transaction as the status change', async () => {
    supplierInvoiceNumberSequencesRepository.nextInvoiceNumber.mockResolvedValue('SINV-2026-00002');

    await service.issue('inv-1', 'admin-1');

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(entityRepository.update).toHaveBeenCalledWith(
      'inv-1',
      expect.objectContaining({ status: InvoiceStatus.ISSUED, invoiceNumber: 'SINV-2026-00002' }),
    );
    expect(postingPort.onSupplierInvoiceIssued).toHaveBeenCalledWith(manager, 'inv-1');
  });

  it('issue skips PDF generation when document already uploaded', async () => {
    supplierInvoicesRepository.findByIdOrThrow.mockResolvedValue({
      ...draftInvoice,
      hasUploadedDocument: true,
      documentStorageKey: 'uploaded.pdf',
      documentSource: SupplierDocumentSource.UPLOADED,
      lineItems: [{ description: 'Line', lineGross: 119, position: 0 }],
      supplier: { supplierNumber: 'SUP-000001' },
    });
    supplierInvoicesRepository.update.mockResolvedValue({
      ...draftInvoice,
      status: InvoiceStatus.ISSUED,
      invoiceNumber: 'SINV-2026-00001',
      hasUploadedDocument: true,
      documentStorageKey: 'uploaded.pdf',
    });
    supplierInvoiceNumberSequencesRepository.nextInvoiceNumber.mockResolvedValue('SINV-2026-00001');

    await service.issue('inv-1', 'admin-1');

    expect(supplierInvoicePdfService.generateAndStore).not.toHaveBeenCalled();
  });

  it('issue uses manual invoice number and skips sequence', async () => {
    supplierInvoicesRepository.findByIdOrThrow.mockResolvedValue({
      ...draftInvoice,
      invoiceNumber: 'SUPPLIER-42',
      lineItems: [{ description: 'Line', lineGross: 119, position: 0 }],
      supplier: { supplierNumber: 'SUP-000001' },
    });
    supplierInvoicesRepository.findIdByInvoiceNumber.mockResolvedValue(null);
    supplierInvoicesRepository.update.mockResolvedValue({
      ...draftInvoice,
      status: InvoiceStatus.ISSUED,
      invoiceNumber: 'SUPPLIER-42',
      documentStorageKey: 'generated.pdf',
      documentSource: SupplierDocumentSource.GENERATED,
    });

    await service.issue('inv-1', 'admin-1');

    expect(supplierInvoiceNumberSequencesRepository.nextInvoiceNumber).not.toHaveBeenCalled();
    expect(entityRepository.update).toHaveBeenCalledWith(
      'inv-1',
      expect.objectContaining({ invoiceNumber: 'SUPPLIER-42' }),
    );
  });

  it('issue rejects missing dates', async () => {
    supplierInvoicesRepository.findByIdOrThrow.mockResolvedValue({
      ...draftInvoice,
      issueDate: null,
      dueDate: null,
      lineItems: [{ description: 'Line' }],
      supplier: {},
    });

    await expect(service.issue('inv-1', 'admin-1')).rejects.toThrow(BadRequestException);
  });

  describe('our references', () => {
    const createDto = {
      supplierId: 'supplier-1',
      lineItems: [{ description: 'Line', quantity: 1, unitPriceNet: 100 }],
    };

    beforeEach(() => {
      supplierInvoicesRepository.create.mockResolvedValue({ ...draftInvoice });
    });

    it('stores our order reference, order date and buyer reference normalized on create', async () => {
      await service.createDraft(
        {
          ...createDto,
          ourOrderReference: '  PO\n4711 ',
          ourOrderDate: '2026-12-01',
          buyerReference: ' 04011000-1234-56 ',
        } as never,
        'admin-1',
      );

      expect(supplierInvoicesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ourOrderReference: 'PO 4711',
          ourOrderDate: '2026-12-01',
          buyerReference: '04011000-1234-56',
        }),
      );
    });

    it('keeps stored references when an update omits them and records changed ones in the audit log', async () => {
      supplierInvoicesRepository.findByIdOrThrow.mockResolvedValue({
        ...draftInvoice,
        ourOrderReference: 'PO-1',
        buyerReference: 'BR-1',
        lineItems: [],
        supplier: {},
      });

      await service.updateDraft('inv-1', { ...createDto, ourOrderReference: 'PO-2' } as never, 'admin-1');

      expect(supplierInvoicesRepository.update).toHaveBeenCalledWith(
        'inv-1',
        expect.objectContaining({ ourOrderReference: 'PO-2', buyerReference: 'BR-1' }),
      );
      expect(auditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({
          process: 'supplier_invoice.update',
          context: expect.objectContaining({
            referenceChanges: { ourOrderReference: { from: 'PO-1', to: 'PO-2' } },
          }),
        }),
      );
    });

    it('checks invoice numbers per supplier', async () => {
      await service.createDraft({ ...createDto, invoiceNumber: '1001' } as never, 'admin-1');

      expect(supplierInvoicesRepository.findIdByInvoiceNumber).toHaveBeenCalledWith('1001', 'supplier-1', undefined);
    });
  });

  describe('uploaded documents', () => {
    const createDto = {
      supplierId: 'supplier-1',
      lineItems: [{ description: 'Line', quantity: 1, unitPriceNet: 100 }],
    };

    beforeEach(() => {
      supplierInvoicesRepository.create.mockResolvedValue({ ...draftInvoice });
    });

    it('rejects content that is neither PDF nor XML, whatever the declared type', async () => {
      await expect(
        service.createDraft(createDto as never, 'admin-1', {
          buffer: Buffer.from('<html><script>alert(1)</script></html>'),
          mimetype: 'application/pdf',
          originalname: 'invoice.pdf',
        }),
      ).rejects.toThrow('Unsupported document type');
      expect(fileStorage.writeSupplierInvoiceFile).not.toHaveBeenCalled();
    });

    it('stores XML e-invoices under the detected extension even when declared as octet-stream', async () => {
      await service.createDraft(createDto as never, 'admin-1', {
        buffer: Buffer.from('<?xml version="1.0"?><rsm:CrossIndustryInvoice/>'),
        mimetype: 'application/octet-stream',
      });

      expect(fileStorage.writeSupplierInvoiceFile).toHaveBeenCalledWith(
        expect.stringMatching(/\.xml$/),
        expect.any(Buffer),
      );
    });

    it('accepts PDFs', async () => {
      await service.createDraft(createDto as never, 'admin-1', {
        buffer: Buffer.from('%PDF-1.7 test'),
        mimetype: 'application/pdf',
      });

      expect(fileStorage.writeSupplierInvoiceFile).toHaveBeenCalledWith(
        expect.stringMatching(/\.pdf$/),
        expect.any(Buffer),
      );
    });
  });

  it('shows the supporting documents, and deletes them with the draft', async () => {
    supplierInvoicesRepository.findByIdOrThrow.mockResolvedValue(draftInvoice);

    await expect(service.getById('inv-1')).resolves.toMatchObject({ supportingDocuments: [{ id: 'note' }] });
    expect(referenceDocuments.listByOwner).toHaveBeenCalledWith('supplier_invoice', 'inv-1', { isAdmin: true });

    await service.deleteDraft('inv-1', 'admin-1');
    expect(referenceDocuments.deleteByOwner).toHaveBeenCalledWith('supplier_invoice', 'inv-1');
  });
});
