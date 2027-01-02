import type { ReferenceDocumentDownload } from '@decabill/documents-api';
import { StreamableFile } from '@nestjs/common';
import type { Response } from 'express';

import {
  attachmentResponseContentType,
  contentDispositionAttachment,
} from '../projects/controllers/project-ticket-attachments.controller';

/** Always a download and never shown inline. */
export function sendReferenceDocument(
  response: Response,
  { meta, buffer }: ReferenceDocumentDownload<Buffer>,
): StreamableFile {
  response.setHeader('Content-Type', attachmentResponseContentType(meta.contentType));
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Length', String(buffer.length));
  response.setHeader('Content-Disposition', contentDispositionAttachment(meta.fileName));

  return new StreamableFile(buffer);
}
