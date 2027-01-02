import type { ReferenceDocument } from '@decabill/documents-api';

import type { ReferenceDocumentEntity } from '../entities/reference-document.entity';

const EXTENSIONS: Readonly<Record<string, string>> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'application/xml': 'xml',
};
const SHOWN_BY_BROWSERS: readonly string[] = ['application/pdf', 'image/png', 'image/jpeg'];

/** A name without folders and special characters, with the extension of the type that was found in the content. */
export function referenceDocumentFileName(name: string, contentType: string): string {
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

export const mapReferenceDocument = (row: ReferenceDocumentEntity, deletable: boolean): ReferenceDocument<Date> => ({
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
});

/** Always a download. Browsers must not guess the type, and XML is sent as plain bytes. */
export const referenceDocumentHeaders = ({
  contentType,
  fileName,
  size,
}: {
  contentType: string;
  fileName: string;
  size: number;
}): Record<string, string> => {
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  const plain = fileName.replace(/[^A-Za-z0-9._-]/g, '_') || 'attachment';

  return {
    'Content-Type': SHOWN_BY_BROWSERS.includes(contentType) ? contentType : 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': String(size),
    'Content-Disposition': `attachment; filename="${plain}"; filename*=UTF-8''${encoded}`,
  };
};
