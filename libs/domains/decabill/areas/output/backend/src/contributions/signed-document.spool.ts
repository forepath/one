import { DOCUMENTS_API, type DocumentsApi } from '@decabill/documents-api';
import {
  endWhenMissing,
  permanentSpoolError,
  readSpoolId,
  readSpoolText,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
  toSpoolFileName,
} from '@decabill/output-api';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { Inject, Injectable } from '@nestjs/common';

/** Prints the signed PDF of a document, or the one before anybody signed. */
@Injectable()
export class SignedDocumentSpool implements SpoolKindHandler<Buffer> {
  constructor(
    private readonly fileStorage: FileStorageService,
    @Inject(DOCUMENTS_API) private readonly documents: DocumentsApi,
  ) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const documentId = readSpoolId(job, 'documentId');
    const isFinal = readSpoolText(job, 'document', ['final', 'content']) !== 'content';
    const document = await this.documents.findById(documentId);
    const storageKey = isFinal ? document?.finalStorageKey : document?.contentStorageKey;

    if (!document || !storageKey) throw permanentSpoolError('The document has no such PDF');

    return {
      output: {
        content: await endWhenMissing(this.fileStorage.readFile(FileStorageScope.documentsSigned, storageKey)),
        fileName: toSpoolFileName(`${document.number}${isFinal ? '-signed' : ''}.pdf`),
        contentType: 'application/pdf',
      },
    };
  }
}
