import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable, Logger } from '@nestjs/common';

import { DocumentCompletionService } from '../services/document-completion.service';

export interface DocumentCompletionPayload {
  tenantId: string;
  documentId: string;
}

@Injectable()
export class DocumentCompletionJob
  implements JobFinder<FoundPayload<DocumentCompletionPayload>>, JobRunner<DocumentCompletionPayload>
{
  private readonly logger = new Logger(DocumentCompletionJob.name);

  constructor(private readonly documents: DocumentCompletionService) {}

  async find(): Promise<FoundPayload<DocumentCompletionPayload>[]> {
    return (await this.documents.listStuckIds(new Date())).map((documentId) => ({ documentId }));
  }

  async run({ documentId }: DocumentCompletionPayload): Promise<void> {
    try {
      await this.documents.complete(documentId);
      this.logger.log(`Completed document ${documentId}`);
    } catch (error) {
      this.logger.error(`Failed to complete document ${documentId}: ${(error as Error).message}`);
      throw error;
    }
  }
}

/** Seals a signed document whose completion failed before. */
export const documentCompletionJob = defineJob<DocumentCompletionPayload>({
  name: 'document-completion',
  queue: 'output',
  schedule: { every: '5m', setting: 'DOCUMENT_COMPLETION_RETRY_INTERVAL' },
  per: 'tenant',
  find: DocumentCompletionJob,
  run: DocumentCompletionJob,
  id: ({ tenantId, documentId }) => ['document-completion:document', tenantId, documentId],
  lock: ({ documentId }) => `document:${documentId}`,
  timeout: '15m',
  visible: ['documentId'],
});
