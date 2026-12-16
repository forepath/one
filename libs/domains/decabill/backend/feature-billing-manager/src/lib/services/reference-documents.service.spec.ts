import { runWithTenantId } from '@forepath/shared/backend';
import { BadRequestException, ConflictException, NotFoundException, PayloadTooLargeException } from '@nestjs/common';

import { CustomerReferenceKind, ReferenceDocumentOwner } from '../constants/customer-reference.constants';
import { CustomerReferenceEntity } from '../entities/customer-reference.entity';
import { ReferenceDocumentEntity } from '../entities/reference-document.entity';

import {
  ReferenceDocumentsService,
  sanitizeReferenceDocumentFileName,
  sniffReferenceDocumentType,
} from './reference-documents.service';

const PDF = Buffer.from('%PDF-1.7\n%test');
const XML = Buffer.from('\ufeff  <?xml version="1.0"?><Order/>', 'utf8');

function reference(overrides: Partial<CustomerReferenceEntity> = {}): CustomerReferenceEntity {
  return {
    id: 'ref-1',
    tenantId: 'default',
    userId: 'user-1',
    kind: CustomerReferenceKind.ORDER,
    value: 'PO-1',
    createdByAdmin: false,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as CustomerReferenceEntity;
}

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

describe('sniffReferenceDocumentType', () => {
  it('detects PDF, images and XML with a declaration from the content', () => {
    expect(sniffReferenceDocumentType(PDF)).toBe('application/pdf');
    expect(sniffReferenceDocumentType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffReferenceDocumentType(XML)).toBe('application/xml');
  });

  it('rejects HTML, SVG without declaration and unknown bytes', () => {
    expect(sniffReferenceDocumentType(Buffer.from('<html><script>alert(1)</script></html>'))).toBeNull();
    expect(sniffReferenceDocumentType(Buffer.from('<svg onload="x"/>'))).toBeNull();
    expect(sniffReferenceDocumentType(Buffer.from('MZ\x90\x00'))).toBeNull();
  });
});

describe('sanitizeReferenceDocumentFileName', () => {
  it('drops path parts and forces the detected extension', () => {
    expect(sanitizeReferenceDocumentFileName('../../etc/passwd.html', 'application/pdf')).toBe('passwd.pdf');
    expect(sanitizeReferenceDocumentFileName('C:\\orders\\PO 4711.xml', 'application/xml')).toBe('PO 4711.xml');
    expect(sanitizeReferenceDocumentFileName('', 'image/png')).toBe('document.png');
    expect(sanitizeReferenceDocumentFileName('...hidden', 'application/pdf')).toBe('document.pdf');
  });
});

describe('ReferenceDocumentsService', () => {
  let referenceRepo: { findOne: jest.Mock };
  let documentRepo: { find: jest.Mock; findOne: jest.Mock; save: jest.Mock; delete: jest.Mock };
  let dataSource: { getRepository: jest.Mock; query: jest.Mock };
  let fileStorage: { writeFile: jest.Mock; readFile: jest.Mock };
  let registry: { registerFromBuffer: jest.Mock };
  let auditLog: { log: jest.Mock };
  let customerReferences: { isInUse: jest.Mock };
  let publisher: { publish: jest.Mock };
  let service: ReferenceDocumentsService;

  beforeEach(() => {
    referenceRepo = { findOne: jest.fn().mockResolvedValue(reference()) };
    documentRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(document()),
      save: jest.fn().mockImplementation(async (row) => ({ ...row, createdAt: new Date() })),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    dataSource = {
      getRepository: jest.fn((entity) => (entity === CustomerReferenceEntity ? referenceRepo : documentRepo)),
      query: jest.fn().mockResolvedValue([{ count: 0 }]),
    };
    fileStorage = { writeFile: jest.fn(), readFile: jest.fn().mockResolvedValue(PDF) };
    registry = { registerFromBuffer: jest.fn().mockResolvedValue({ id: 'stored-1' }) };
    auditLog = { log: jest.fn() };
    customerReferences = { isInUse: jest.fn().mockResolvedValue(false) };
    publisher = { publish: jest.fn() };
    service = new ReferenceDocumentsService(
      dataSource as never,
      fileStorage as never,
      registry as never,
      auditLog as never,
      customerReferences as never,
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

    dataSource.query.mockResolvedValueOnce([{ count: 10 }]);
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
    dataSource.query.mockResolvedValueOnce([{ count: 0 }]).mockResolvedValueOnce([{ count: 200 }]);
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
    referenceRepo.findOne.mockResolvedValue(reference({ userId: 'user-2' }));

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

    documentRepo.findOne.mockResolvedValue(document({ userId: 'user-2' }));
    await expect(run(() => service.download('doc-1', { userId: 'user-1', isAdmin: false }))).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('never gives customers supplier documents and refuses supplier owners for them', async () => {
    documentRepo.findOne.mockResolvedValue(
      document({ ownerType: ReferenceDocumentOwner.SUPPLIER_INVOICE, ownerId: 'si-1', userId: null }),
    );

    await expect(run(() => service.download('doc-1', { userId: 'user-1', isAdmin: false }))).rejects.toBeInstanceOf(
      NotFoundException,
    );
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
    documentRepo.findOne.mockResolvedValue(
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
    customerReferences.isInUse.mockResolvedValue(true);

    await expect(run(() => service.delete('doc-1', { userId: 'user-1', isAdmin: false }))).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(run(() => service.delete('doc-1', { userId: 'admin-1', isAdmin: true }))).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(documentRepo.delete).not.toHaveBeenCalled();
  });

  it('deletes documents of unused references', async () => {
    await run(() => service.delete('doc-1', { userId: 'user-1', isAdmin: false }));

    expect(documentRepo.delete).toHaveBeenCalledWith({ id: 'doc-1' });
    expect(publisher.publish).toHaveBeenCalledWith('reference_document.deleted', expect.any(Object));
  });

  it('locks supplier documents once the supplier invoice left its draft', async () => {
    documentRepo.findOne.mockResolvedValue(
      document({ ownerType: ReferenceDocumentOwner.SUPPLIER_INVOICE, ownerId: 'si-1', userId: null }),
    );
    dataSource.query.mockImplementation(async (sql: string) =>
      sql.includes('INNER JOIN billing_supplier_profiles') ? [{ id: 'si-1' }] : [{ status: 'open' }],
    );

    await expect(run(() => service.delete('doc-1', { userId: 'admin-1', isAdmin: true }))).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
