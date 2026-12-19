import { Injectable, Logger } from '@nestjs/common';

import { DocumentSigningService } from './document-signing.service';

/** Expiry of documents not completed in time (coordinator lists expired documents, one unit per document). */
@Injectable()
export class DocumentExpirationJobHandler {
  private readonly logger = new Logger(DocumentExpirationJobHandler.name);

  constructor(private readonly signing: DocumentSigningService) {}

  async findExpiredDocumentIds(): Promise<string[]> {
    return await this.signing.findExpiredDocumentIds(new Date());
  }

  async expireDocument(documentId: string): Promise<void> {
    try {
      if (await this.signing.expire(documentId, new Date())) {
        this.logger.log(`Expired document ${documentId}`);
      }
    } catch (error) {
      this.logger.error(`Failed to expire document ${documentId}: ${(error as Error).message}`);
      throw error;
    }
  }
}
