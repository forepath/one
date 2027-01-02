import { randomUUID } from 'crypto';

import {
  findReferenceDocumentType,
  REFERENCE_DOCUMENT_CAPTION_MAX_LENGTH,
  REFERENCE_DOCUMENT_CONTENT_TYPES,
  REFERENCE_DOCUMENT_MAX_PER_CUSTOMER,
  REFERENCE_DOCUMENT_MAX_PER_OWNER,
  type ReferenceDocument,
  type ReferenceDocumentAccess,
  type ReferenceDocumentDownload,
  ReferenceDocumentOwner,
  type ReferenceDocumentsApi,
  type ReferenceDocumentUpload,
} from '@decabill/documents-api';
import { FILES_API, type FilesApi } from '@decabill/files-api';
import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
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
import type { EntityManager } from 'typeorm';

import { DOCUMENTS_SETTINGS } from '../constants/documents.settings';
import { ReferenceDocumentEntity } from '../entities/reference-document.entity';
import { ReferenceDocumentsRepository } from '../repositories/reference-documents.repository';
import { mapReferenceDocument, referenceDocumentFileName } from '../utils/reference-documents.utils';

import { DocumentsEventsService } from './documents-events.service';
import { ReferenceDocumentOwnersService } from './reference-document-owners.service';

/**
 * Documents of records that something final uses cannot be deleted, such as the order of an issued invoice.
 */
@Injectable()
export class ReferenceDocumentsService implements ReferenceDocumentsApi<Buffer, EntityManager> {
  constructor(
    private readonly documents: ReferenceDocumentsRepository,
    private readonly owners: ReferenceDocumentOwnersService,
    private readonly fileStorage: FileStorageService,
    @Inject(FILES_API) private readonly storedFileRegistry: FilesApi,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    @Optional() private readonly publisher?: DocumentsEventsService,
  ) {}

  async listByOwner(
    ownerType: ReferenceDocumentOwner,
    ownerId: string,
    access: ReferenceDocumentAccess,
  ): Promise<ReferenceDocument<Date>[]> {
    await this.owners.getOwner(ownerType, ownerId, access);

    const rows = await this.documents.listByOwners(ownerType, [ownerId]);
    const deletable = !(await this.owners.isLocked(ownerType, ownerId));

    return rows.map((row) => mapReferenceDocument(row, deletable));
  }

  async listByOwners(
    ownerType: ReferenceDocumentOwner,
    ownerIds: readonly string[],
  ): Promise<ReferenceDocument<Date>[]> {
    return (await this.documents.listByOwners(ownerType, ownerIds)).map((row) => mapReferenceDocument(row, false));
  }

  async upload(
    ownerType: ReferenceDocumentOwner,
    ownerId: string,
    file: ReferenceDocumentUpload<Buffer> | undefined,
    access: ReferenceDocumentAccess,
    caption?: string | null,
  ): Promise<ReferenceDocument<Date>> {
    const owner = await this.owners.getOwner(ownerType, ownerId, access);

    if (!file?.buffer?.length) {
      throw new BadRequestException('A file is required');
    }

    const size = file.buffer.byteLength;

    if (size > DOCUMENTS_SETTINGS.values.referenceMaxBytes) {
      throw new PayloadTooLargeException('The file exceeds the maximum document size');
    }

    const contentType = findReferenceDocumentType(file.buffer);

    if (!contentType || !REFERENCE_DOCUMENT_CONTENT_TYPES.has(contentType)) {
      throw new BadRequestException('Only PDF documents, PNG / JPEG images and XML files can be uploaded');
    }

    const tenantId = getRequiredTenantId();

    if ((await this.documents.countByOwner(ownerType, ownerId)) >= REFERENCE_DOCUMENT_MAX_PER_OWNER) {
      throw new BadRequestException(`At most ${REFERENCE_DOCUMENT_MAX_PER_OWNER} documents per reference`);
    }

    if (owner.userId && (await this.documents.countByCustomer(owner.userId)) >= REFERENCE_DOCUMENT_MAX_PER_CUSTOMER) {
      throw new BadRequestException(`At most ${REFERENCE_DOCUMENT_MAX_PER_CUSTOMER} reference documents per customer`);
    }

    const id = randomUUID();
    const fileName = referenceDocumentFileName(file.originalname || 'document', contentType);
    const storageKey = `${tenantId}/${ownerType}/${ownerId}/${id}-${fileName}`;

    await this.fileStorage.writeFile(FileStorageScope.referenceDocuments, storageKey, file.buffer);

    const stored = await this.storedFileRegistry.registerFromBuffer({
      tenantId,
      scope: FileStorageScope.referenceDocuments,
      storageKey,
      content: file.buffer,
    });
    const row = await this.documents.create({
      id,
      ownerType,
      ownerId,
      userId: owner.userId,
      storedFileId: stored.id,
      storageKey,
      fileName,
      contentType,
      byteSize: String(size),
      caption: caption?.trim().slice(0, REFERENCE_DOCUMENT_CAPTION_MAX_LENGTH) || null,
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

    return mapReferenceDocument(row, !(await this.owners.isLocked(ownerType, ownerId)));
  }

  /** With `ownerType`, documents of other owners are not found. */
  async download(
    documentId: string,
    access: ReferenceDocumentAccess,
    ownerType?: ReferenceDocumentOwner,
  ): Promise<ReferenceDocumentDownload<Buffer>> {
    const row = await this.getAccessible(documentId, access, ownerType);

    return {
      meta: mapReferenceDocument(row, false),
      buffer: await this.fileStorage.readFile(FileStorageScope.referenceDocuments, row.storageKey),
    };
  }

  async delete(documentId: string, access: ReferenceDocumentAccess, ownerType?: ReferenceDocumentOwner): Promise<void> {
    const row = await this.getAccessible(documentId, access, ownerType);
    const owner = await this.owners.getOwner(row.ownerType, row.ownerId, access);

    if (await this.owners.isLocked(row.ownerType, row.ownerId)) {
      throw new ConflictException('The document belongs to a final order or invoice and is archived');
    }

    await this.documents.delete(row.id);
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

  async deleteByOwner(ownerType: ReferenceDocumentOwner, ownerId: string, manager?: EntityManager): Promise<void> {
    await this.documents.deleteByOwner(ownerType, ownerId, manager);
  }

  private async getAccessible(
    documentId: string,
    access: ReferenceDocumentAccess,
    ownerType?: ReferenceDocumentOwner,
  ): Promise<ReferenceDocumentEntity> {
    const row = await this.documents.findById(documentId);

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
