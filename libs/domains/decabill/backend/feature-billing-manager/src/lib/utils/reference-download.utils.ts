import { StreamableFile } from '@nestjs/common';
import type { Response } from 'express';

import type { ReferenceDocumentResponseDto } from '../dto/customer-reference.dto';
import {
  attachmentResponseContentType,
  contentDispositionAttachment,
} from '../projects/controllers/project-ticket-attachments.controller';

/** Sends a stored reference document as a download (never rendered inline; nosniff). */
export function sendReferenceDocument(
  res: Response,
  result: { meta: ReferenceDocumentResponseDto; buffer: Buffer },
): StreamableFile {
  res.setHeader('Content-Type', attachmentResponseContentType(result.meta.contentType));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Length', String(result.buffer.length));
  res.setHeader('Content-Disposition', contentDispositionAttachment(result.meta.fileName));

  return new StreamableFile(result.buffer);
}
