import { randomUUID } from 'crypto';

import { FILES_API, type FilesApi } from '@decabill/files-api';
import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import {
  CUSTOMER_REFERENCES,
  type CustomerReferenceRecord,
  type CustomerReferencesApi,
  REFERENCE_LOOKUP,
  type ReferenceLookupApi,
} from '@decabill/profiles-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  PayloadTooLargeException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  REFERENCE_DOCUMENT_CONTENT_TYPES,
  REFERENCE_DOCUMENT_MAX_PER_CUSTOMER,
  REFERENCE_DOCUMENT_MAX_PER_OWNER,
  ReferenceDocumentOwner,
  referenceDocumentMaxBytes,
} from '../constants/customer-reference.constants';
import type { ReferenceDocumentResponseDto } from '../dto/customer-reference.dto';
import { ReferenceDocumentEntity } from '../entities/reference-document.entity';
import { DocumentsEventsService } from '../notifications/documents/documents-events.service';
import { mapReferenceDocument } from '../utils/reference-document.utils';
import { sniffAttachmentType } from '../vehicles/services/vehicle-accidents.service';

/** Uploaded file (multer memory storage). */
export interface UploadedReferenceDocumentFile {
  buffer: Buffer;
  originalname?: string;
  mimetype?: string;
  size?: number;
}

/**
 * Who accesses a reference document: a customer (only documents of their own references) or an admin / manager of
 * the tenant (every document of the tenant, including supplier invoice documents).
 */
export interface ReferenceDocumentAccess {
  userId?: string | null;
  isAdmin: boolean;
}

const EXTENSIONS: Readonly<Record<string, string>> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'application/xml': 'xml',
};

/**
 * Detects the type of a reference document from its content: PDF, PNG, JPEG, or XML with an XML declaration
 * (order e-documents such as UBL / openTRANS orders). Null for anything else (the client's type is never trusted).
 */
export function sniffReferenceDocumentType(buffer: Buffer): string | null {
  const binary = sniffAttachmentType(buffer);

  if (binary) {
    return binary;
  }

  // UTF-8 BOM and leading whitespace before the XML declaration.
  let start = 0;

  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    start = 3;
  }

  while (start < buffer.length && start < 64 && [0x20, 0x09, 0x0a, 0x0d].includes(buffer[start])) {
    start += 1;
  }

  return buffer.toString('utf8', start, start + 5) === '<?xml' ? 'application/xml' : null;
}

/** Safe file name (no path parts, control or special characters) with the extension of the detected type. */
export function sanitizeReferenceDocumentFileName(name: string, contentType: string): string {
  const base = (name.split(/[\\/]/).pop() ?? '')
    .replace(/\.[^.]*$/, '')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}._ -]+/gu, '_')
    .replace(/^[.\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

  return `${base || 'document'}.${EXTENSIONS[contentType] ?? 'bin'}`;
}

/**
 * Files backing references: the customer's signed purchase order (owned by a registry entry) or supporting documents
 * of a supplier invoice. Stored in the signed file registry; documents of references in use by final documents (and
 * of issued supplier invoices) cannot be deleted.
 */
@Injectable()
export class ReferenceDocumentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly fileStorage: FileStorageService,
    @Inject(FILES_API) private readonly storedFileRegistry: FilesApi,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    @Inject(CUSTOMER_REFERENCES) private readonly customerReferences: CustomerReferencesApi,
    @Inject(REFERENCE_LOOKUP) private readonly referenceLookup: ReferenceLookupApi,
    @Optional() private readonly publisher?: DocumentsEventsService,
  ) {}

  async list(
    ownerType: ReferenceDocumentOwner,
    ownerId: string,
    access: ReferenceDocumentAccess,
  ): Promise<ReferenceDocumentResponseDto[]> {
    const owner = await this.resolveOwner(ownerType, ownerId, access);
    const rows = await this.dataSource
      .getRepository(ReferenceDocumentEntity)
      .find({ where: { ownerType, ownerId, tenantId: getRequiredTenantId() }, order: { createdAt: 'ASC' } });
    const deletable = !(await this.isOwnerLocked(owner));

    return rows.map((row) => mapReferenceDocument(row, deletable));
  }

  async upload(
    ownerType: ReferenceDocumentOwner,
    ownerId: string,
    file: UploadedReferenceDocumentFile | undefined,
    access: ReferenceDocumentAccess,
    caption?: string | null,
  ): Promise<ReferenceDocumentResponseDto> {
    const owner = await this.resolveOwner(ownerType, ownerId, access);

    if (!file?.buffer?.length) {
      throw new BadRequestException('A file is required');
    }

    const size = file.buffer.byteLength;

    if (size > referenceDocumentMaxBytes()) {
      throw new PayloadTooLargeException('The file exceeds the maximum document size');
    }

    const contentType = sniffReferenceDocumentType(file.buffer);

    if (!contentType || !REFERENCE_DOCUMENT_CONTENT_TYPES.has(contentType)) {
      throw new BadRequestException('Only PDF documents, PNG / JPEG images and XML files can be uploaded');
    }

    const tenantId = getRequiredTenantId();
    const [{ count }] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS count FROM billing_reference_documents
        WHERE tenant_id = $1 AND owner_type = $2 AND owner_id = $3`,
      [tenantId, ownerType, ownerId],
    );

    if (count >= REFERENCE_DOCUMENT_MAX_PER_OWNER) {
      throw new BadRequestException(`At most ${REFERENCE_DOCUMENT_MAX_PER_OWNER} documents per reference`);
    }

    if (owner.userId) {
      const [{ count: customerCount }] = await this.dataSource.query(
        `SELECT COUNT(*)::int AS count FROM billing_reference_documents WHERE tenant_id = $1 AND user_id = $2`,
        [tenantId, owner.userId],
      );

      if (customerCount >= REFERENCE_DOCUMENT_MAX_PER_CUSTOMER) {
        throw new BadRequestException(
          `At most ${REFERENCE_DOCUMENT_MAX_PER_CUSTOMER} reference documents per customer`,
        );
      }
    }

    const id = randomUUID();
    const fileName = sanitizeReferenceDocumentFileName(file.originalname || 'document', contentType);
    const storageKey = `${tenantId}/${ownerType}/${ownerId}/${id}-${fileName}`;

    await this.fileStorage.writeFile(FileStorageScope.referenceDocuments, storageKey, file.buffer);

    const stored = await this.storedFileRegistry.registerFromBuffer({
      tenantId,
      scope: FileStorageScope.referenceDocuments,
      storageKey,
      content: file.buffer,
    });
    const row = await this.dataSource.getRepository(ReferenceDocumentEntity).save({
      id,
      tenantId,
      ownerType,
      ownerId,
      userId: owner.userId,
      storedFileId: stored.id,
      storageKey,
      fileName,
      contentType,
      byteSize: String(size),
      caption: caption?.trim().slice(0, 255) || null,
      createdByUserId: access.userId ?? null,
      uploadedByAdmin: access.isAdmin,
    });

    await this.auditLog.log({
      process: 'reference_document.upload',
      level: 'info',
      message: 'Uploaded reference document',
      userId: owner.userId ?? undefined,
      context: {
        referenceDocumentId: row.id,
        ownerType,
        ownerId,
        ...(ownerType === ReferenceDocumentOwner.SUPPLIER_INVOICE ? { supplierInvoiceId: ownerId } : {}),
        contentType,
        byteSize: size,
        actorUserId: access.userId ?? null,
        byAdmin: access.isAdmin,
      },
    });
    this.publish('reference_document.uploaded', row);

    return mapReferenceDocument(row, !(await this.isOwnerLocked(owner)));
  }

  /** `ownerType`: the route's owner kind (a customer-reference route never serves supplier documents). */
  async download(
    documentId: string,
    access: ReferenceDocumentAccess,
    ownerType?: ReferenceDocumentOwner,
  ): Promise<{ meta: ReferenceDocumentResponseDto; buffer: Buffer }> {
    const row = await this.findAccessible(documentId, access, ownerType);

    return {
      meta: mapReferenceDocument(row, false),
      buffer: await this.fileStorage.readFile(FileStorageScope.referenceDocuments, row.storageKey),
    };
  }

  async delete(documentId: string, access: ReferenceDocumentAccess, ownerType?: ReferenceDocumentOwner): Promise<void> {
    const row = await this.findAccessible(documentId, access, ownerType);
    const owner = await this.resolveOwner(row.ownerType, row.ownerId, access);

    if (await this.isOwnerLocked(owner)) {
      throw new ConflictException('The document belongs to a final order or invoice and is archived');
    }

    await this.dataSource.getRepository(ReferenceDocumentEntity).delete({ id: row.id });
    await this.auditLog.log({
      process: 'reference_document.delete',
      level: 'info',
      message: 'Deleted reference document',
      userId: owner.userId ?? undefined,
      context: {
        referenceDocumentId: row.id,
        ownerType: row.ownerType,
        ownerId: row.ownerId,
        ...(row.ownerType === ReferenceDocumentOwner.SUPPLIER_INVOICE ? { supplierInvoiceId: row.ownerId } : {}),
        actorUserId: access.userId ?? null,
        byAdmin: access.isAdmin,
      },
    });
    this.publish('reference_document.deleted', row);
  }

  private async findAccessible(
    documentId: string,
    access: ReferenceDocumentAccess,
    ownerType?: ReferenceDocumentOwner,
  ): Promise<ReferenceDocumentEntity> {
    const row = await this.dataSource
      .getRepository(ReferenceDocumentEntity)
      .findOne({ where: { id: documentId, tenantId: getRequiredTenantId() } });

    // Customers only reach documents of their own references (never supplier documents).
    if (
      !row ||
      (ownerType !== undefined && row.ownerType !== ownerType) ||
      (!access.isAdmin &&
        (row.ownerType !== ReferenceDocumentOwner.CUSTOMER_REFERENCE || !access.userId || row.userId !== access.userId))
    ) {
      throw new NotFoundException('Document not found');
    }

    return row;
  }

  /** Owner of a document in the current tenant (and, for customers, of their own). */
  private async resolveOwner(
    ownerType: ReferenceDocumentOwner,
    ownerId: string,
    access: ReferenceDocumentAccess,
  ): Promise<{
    ownerType: ReferenceDocumentOwner;
    ownerId: string;
    userId: string | null;
    reference?: CustomerReferenceRecord;
  }> {
    const tenantId = getRequiredTenantId();

    if (ownerType === ReferenceDocumentOwner.CUSTOMER_REFERENCE) {
      const reference = await this.referenceLookup.findReference(ownerId);

      if (!reference || (!access.isAdmin && (!access.userId || reference.userId !== access.userId))) {
        throw new NotFoundException('Reference not found');
      }

      return { ownerType, ownerId, userId: reference.userId, reference };
    }

    if (ownerType === ReferenceDocumentOwner.SUPPLIER_INVOICE && access.isAdmin) {
      const rows = await this.dataSource.query(
        `SELECT si.id FROM billing_supplier_invoices si
           INNER JOIN billing_supplier_profiles supplier ON supplier.id = si.supplier_id
          WHERE si.id = $1 AND supplier.tenant_id = $2`,
        [ownerId, tenantId],
      );

      if (rows.length === 0) {
        throw new NotFoundException('Supplier invoice not found');
      }

      return { ownerType, ownerId, userId: null };
    }

    throw new NotFoundException('Record not found');
  }

  /**
   * Archived owners: a reference used by a final document of its customer (accepted offer, subscription, project,
   * article order, issued invoice), or a supplier invoice past its draft.
   */
  private async isOwnerLocked(owner: {
    ownerType: ReferenceDocumentOwner;
    ownerId: string;
    reference?: CustomerReferenceRecord;
  }): Promise<boolean> {
    if (owner.ownerType === ReferenceDocumentOwner.SUPPLIER_INVOICE) {
      const rows: Array<{ status: string }> = await this.dataSource.query(
        `SELECT status FROM billing_supplier_invoices WHERE id = $1`,
        [owner.ownerId],
      );

      return rows[0]?.status !== 'draft';
    }

    return owner.reference ? await this.customerReferences.isInUse(owner.reference) : true;
  }

  private publish(
    type: 'reference_document.uploaded' | 'reference_document.deleted',
    row: ReferenceDocumentEntity,
  ): void {
    try {
      // No file name: webhook payloads carry ids, types and sizes only.
      this.publisher?.publish(type, {
        referenceDocument: {
          id: row.id,
          ownerType: row.ownerType,
          ownerId: row.ownerId,
          userId: row.userId ?? null,
          contentType: row.contentType,
          byteSize: Number(row.byteSize),
          uploadedByAdmin: row.uploadedByAdmin,
        },
      });
    } catch {
      // Webhooks are best effort.
    }
  }
}
