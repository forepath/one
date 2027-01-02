import { ReferenceDocumentOwner } from '@decabill/documents-api';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { BadRequestException, ConflictException, NotFoundException, PayloadTooLargeException } from '@nestjs/common';

import { ReferenceDocumentEntity } from '../entities/reference-document.entity';

import { ReferenceDocumentsService } from './reference-documents.service';

const PDF = Buffer.from('%PDF-1.7\n%test');

function document(overrides: Partial<ReferenceDocumentEntity> = {}): ReferenceDocumentEntity {
  return {
    id: 'doc-1',
    tenantId: 'default',
    ownerType: ReferenceDocumentOwner.CUSTOMER_REFERENCE,
    ownerId: 'ref-1',
    userId: 'user-1',
    storageKey: 'default/customer_reference/ref-1/doc-1-po.pdf',
    fileName: 'po.pdf',
    contentType: 'application/pdf',
    byteSize: '12',
    uploadedByAdmin: false,
    createdAt: new Date(),
    ...overrides,
  } as ReferenceDocumentEntity;
}

describe('ReferenceDocumentsService', () => {
  let documents: Record<
    'findById' | 'listByOwners' | 'countByOwner' | 'countByCustomer' | 'create' | 'delete' | 'deleteByOwner',
    jest.Mock
  >;
  let owners: { getOwner: jest.Mock; isLocked: jest.Mock };
  let fileStorage: { writeFile: jest.Mock; readFile: jest.Mock };
  let registry: { registerFromBuffer: jest.Mock };
  let auditLog: { log: jest.Mock };
  let publisher: { publish: jest.Mock };
  let service: ReferenceDocumentsService;

  beforeEach(() => {
    documents = {
      findById: jest.fn().mockResolvedValue(document()),
      listByOwners: jest.fn().mockResolvedValue([document()]),
      countByOwner: jest.fn().mockResolvedValue(0),
      countByCustomer: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation(async (row) => ({ ...row, createdAt: new Date() })),
      delete: jest.fn(),
      deleteByOwner: jest.fn(),
    };
    owners = {
      getOwner: jest.fn().mockResolvedValue({ userId: 'user-1' }),
      isLocked: jest.fn().mockResolvedValue(false),
    };
    fileStorage = { writeFile: jest.fn(), readFile: jest.fn().mockResolvedValue(PDF) };
    registry = { registerFromBuffer: jest.fn().mockResolvedValue({ id: 'stored-1' }) };
    auditLog = { log: jest.fn() };
    publisher = { publish: jest.fn() };
    service = new ReferenceDocumentsService(
      documents as never,
      owners as never,
      fileStorage as never,
      registry as never,
      auditLog as never,
      publisher as never,
    );
  });

  const run = <T>(fn: () => Promise<T>) => runWithTenantId('default', fn);

  it("stores an uploaded PDF of the customer's own reference in the signed registry", async () => {
    const result = await run(() =>
      service.upload(
        ReferenceDocumentOwner.CUSTOMER_REFERENCE,
        'ref-1',
        { buffer: PDF, originalname: 'Bestellung 4711.pdf', mimetype: 'text/html' },
        { userId: 'user-1', isAdmin: false },
      ),
    );

    expect(result.contentType).toBe('application/pdf');
    expect(result.fileName).toBe('Bestellung 4711.pdf');
    expect(fileStorage.writeFile).toHaveBeenCalledWith(
      'referenceDocuments',
      expect.stringMatching(/^default\/customer_reference\/ref-1\/.+-Bestellung 4711\.pdf$/),
      PDF,
    );
    expect(registry.registerFromBuffer).toHaveBeenCalled();
    expect(publisher.publish).toHaveBeenCalledWith(
      'reference_document.uploaded',
      expect.objectContaining({ referenceDocument: expect.not.objectContaining({ fileName: expect.anything() }) }),
    );
  });

  it('rejects content that is not a PDF, image or XML regardless of the client type', async () => {
    await expect(
      run(() =>
        service.upload(
          ReferenceDocumentOwner.CUSTOMER_REFERENCE,
          'ref-1',
          { buffer: Buffer.from('<html></html>'), originalname: 'po.pdf', mimetype: 'application/pdf' },
          { userId: 'user-1', isAdmin: false },
        ),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(fileStorage.writeFile).not.toHaveBeenCalled();
  });

  it('enforces the size limit and the per-owner maximum', async () => {
    process.env.BILLING_REFERENCE_DOCUMENT_MAX_BYTES = '4';

    try {
      await expect(
        run(() =>
          service.upload(
            ReferenceDocumentOwner.CUSTOMER_REFERENCE,
            'ref-1',
            { buffer: PDF },
            { userId: 'user-1', isAdmin: false },
          ),
        ),
      ).rejects.toBeInstanceOf(PayloadTooLargeException);
    } finally {
      delete process.env.BILLING_REFERENCE_DOCUMENT_MAX_BYTES;
    }

    documents.countByOwner.mockResolvedValueOnce(10);
    await expect(
      run(() =>
        service.upload(
          ReferenceDocumentOwner.CUSTOMER_REFERENCE,
          'ref-1',
          { buffer: PDF },
          { userId: 'user-1', isAdmin: false },
        ),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Per customer across all their references.
    documents.countByCustomer.mockResolvedValueOnce(200);
    await expect(
      run(() =>
        service.upload(
          ReferenceDocumentOwner.CUSTOMER_REFERENCE,
          'ref-1',
          { buffer: PDF },
          { userId: 'user-1', isAdmin: false },
        ),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("hides another customer's reference and documents", async () => {
    owners.getOwner.mockRejectedValue(new NotFoundException('Reference not found'));

    await expect(
      run(() =>
        service.upload(
          ReferenceDocumentOwner.CUSTOMER_REFERENCE,
          'ref-1',
          { buffer: PDF },
          { userId: 'user-1', isAdmin: false },
        ),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    documents.findById.mockResolvedValue(document({ userId: 'user-2' }));
    await expect(run(() => service.download('doc-1', { userId: 'user-1', isAdmin: false }))).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('never gives customers supplier documents and refuses supplier owners for them', async () => {
    documents.findById.mockResolvedValue(
      document({ ownerType: ReferenceDocumentOwner.SUPPLIER_INVOICE, ownerId: 'si-1', userId: null }),
    );

    await expect(run(() => service.download('doc-1', { userId: 'user-1', isAdmin: false }))).rejects.toBeInstanceOf(
      NotFoundException,
    );
    owners.getOwner.mockRejectedValue(new NotFoundException('Record not found'));
    await expect(
      run(() =>
        service.upload(
          ReferenceDocumentOwner.SUPPLIER_INVOICE,
          'si-1',
          { buffer: PDF },
          { userId: 'user-1', isAdmin: false },
        ),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('serves a document only through the routes of its owner kind', async () => {
    documents.findById.mockResolvedValue(
      document({ ownerType: ReferenceDocumentOwner.SUPPLIER_INVOICE, ownerId: 'si-1', userId: null }),
    );

    await expect(
      run(() =>
        service.download('doc-1', { userId: 'admin-1', isAdmin: true }, ReferenceDocumentOwner.CUSTOMER_REFERENCE),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      run(() =>
        service.download('doc-1', { userId: 'admin-1', isAdmin: true }, ReferenceDocumentOwner.SUPPLIER_INVOICE),
      ),
    ).resolves.toEqual(expect.objectContaining({ buffer: PDF }));
  });

  it('keeps documents of references used by final documents (archive)', async () => {
    owners.isLocked.mockResolvedValue(true);

    await expect(run(() => service.delete('doc-1', { userId: 'user-1', isAdmin: false }))).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(run(() => service.delete('doc-1', { userId: 'admin-1', isAdmin: true }))).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(documents.delete).not.toHaveBeenCalled();
  });

  it('deletes documents of unused references', async () => {
    await run(() => service.delete('doc-1', { userId: 'user-1', isAdmin: false }));

    expect(documents.delete).toHaveBeenCalledWith('doc-1');
    expect(publisher.publish).toHaveBeenCalledWith('reference_document.deleted', expect.any(Object));
  });

  it('locks supplier documents once the supplier invoice left its draft', async () => {
    documents.findById.mockResolvedValue(
      document({ ownerType: ReferenceDocumentOwner.SUPPLIER_INVOICE, ownerId: 'si-1', userId: null }),
    );
    owners.isLocked.mockResolvedValue(true);

    await expect(run(() => service.delete('doc-1', { userId: 'admin-1', isAdmin: true }))).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('lists the documents of a record, deletable while nothing final uses it', async () => {
    const access = { userId: 'user-1', isAdmin: false };

    await expect(service.listByOwner('customer_reference', 'ref-1', access)).resolves.toMatchObject([
      { id: 'doc-1', deletable: true },
    ]);
    expect(owners.getOwner).toHaveBeenCalledWith('customer_reference', 'ref-1', access);

    owners.isLocked.mockResolvedValue(true);
    await expect(service.listByOwner('customer_reference', 'ref-1', access)).resolves.toMatchObject([
      { deletable: false },
    ]);
  });

  it('answers for several records at once without a look at them', async () => {
    await expect(service.listByOwners('customer_reference', ['ref-1', 'ref-2'])).resolves.toMatchObject([
      { id: 'doc-1', deletable: false },
    ]);
    expect(documents.listByOwners).toHaveBeenCalledWith('customer_reference', ['ref-1', 'ref-2']);
    expect(owners.getOwner).not.toHaveBeenCalled();
  });

  it('deletes with the record, in its transaction', async () => {
    await service.deleteByOwner('customer_reference', 'ref-1', 'manager' as never);

    expect(documents.deleteByOwner).toHaveBeenCalledWith('customer_reference', 'ref-1', 'manager');
  });
});
