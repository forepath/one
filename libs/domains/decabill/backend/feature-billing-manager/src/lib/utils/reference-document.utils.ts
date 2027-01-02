import type { ReferenceDocumentResponseDto } from '../dto/customer-reference.dto';
import type { ReferenceDocumentEntity } from '../entities/reference-document.entity';

export function mapReferenceDocument(row: ReferenceDocumentEntity, deletable: boolean): ReferenceDocumentResponseDto {
  return {
    id: row.id,
    ownerType: row.ownerType,
    ownerId: row.ownerId,
    fileName: row.fileName,
    contentType: row.contentType,
    byteSize: Number(row.byteSize),
    caption: row.caption ?? null,
    uploadedByAdmin: row.uploadedByAdmin,
    deletable,
    createdAt: row.createdAt,
  };
}
