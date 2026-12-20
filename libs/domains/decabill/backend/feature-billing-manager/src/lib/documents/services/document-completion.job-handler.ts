import { Injectable, Logger } from '@nestjs/common';

import { DocumentCompletionService } from './document-completion.service';

/**
 * Retries completions that did not finish (status `completing` with a stale claim): the coordinator lists them per
 * tenant, one unit job completes each.
 */
@Injectable()
export class DocumentCompletionJobHandler {
  private readonly logger = new Logger(DocumentCompletionJobHandler.name);

  constructor(private readonly completion: DocumentCompletionService) {}

  async findStuckDocumentIds(): Promise<string[]> {
    return await this.completion.findStuckDocumentIds(new Date());
  }

  async completeDocument(documentId: string): Promise<void> {
    try {
      await this.completion.complete(documentId);
      this.logger.log(`Completed document ${documentId}`);
    } catch (error) {
      this.logger.error(`Failed to complete document ${documentId}: ${(error as Error).message}`);
      throw error;
    }
  }
}
