import { DOCUMENTS_API, type DocumentsApi } from '@decabill/documents-api';
import { SpoolJobKind, SpoolOutputTarget } from '@decabill/output-api';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import type { SpoolJobEntity } from '../entities/spool-job.entity';

import { SpoolerService } from './spooler.service';

/** Prints documents that people sign. */
@Injectable()
export class SignedDocumentPrintsService {
  constructor(
    private readonly spooler: SpoolerService,
    @Inject(DOCUMENTS_API) private readonly documents: DocumentsApi,
  ) {}

  /** `final` is the signed PDF of a completed document, `content` the PDF that was sent to the signers. */
  async print(documentId: string, which: 'final' | 'content', userId?: string): Promise<SpoolJobEntity> {
    const document = await this.documents.findById(documentId);
    const isFinal = which === 'final';

    if (!document) throw new NotFoundException('Document not found');

    if (!(isFinal ? document.finalStorageKey : document.contentStorageKey)) {
      throw new BadRequestException(
        isFinal ? 'The document is not completed yet' : 'The document has not been sent yet',
      );
    }

    return await this.spooler.create({
      kind: SpoolJobKind.SIGNED_DOCUMENT,
      outputTarget: SpoolOutputTarget.DOWNLOAD,
      title: `${isFinal ? 'Signed document' : 'Document'} ${document.number}`,
      payload: { documentId, document: which },
      createdByUserId: userId ?? null,
    });
  }
}
