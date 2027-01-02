import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable, Logger } from '@nestjs/common';

import { DocumentDeadlinesService } from '../services/signing/document-deadlines.service';

export interface DocumentExpirationPayload {
  tenantId: string;
  documentId: string;
}

@Injectable()
export class DocumentExpirationJob
  implements JobFinder<FoundPayload<DocumentExpirationPayload>>, JobRunner<DocumentExpirationPayload>
{
  private readonly logger = new Logger(DocumentExpirationJob.name);

  constructor(private readonly documents: DocumentDeadlinesService) {}

  async find(): Promise<FoundPayload<DocumentExpirationPayload>[]> {
    return (await this.documents.listExpiredIds(new Date())).map((documentId) => ({ documentId }));
  }

  async run({ documentId }: DocumentExpirationPayload): Promise<void> {
    try {
      if (await this.documents.expire(documentId, new Date())) {
        this.logger.log(`Expired document ${documentId}`);
      }
    } catch (error) {
      this.logger.error(`Failed to expire document ${documentId}: ${(error as Error).message}`);
      throw error;
    }
  }
}

/** Closes a document that was not signed in time. */
export const documentExpirationJob = defineJob<DocumentExpirationPayload>({
  name: 'document-expiration',
  queue: 'deadlines',
  schedule: { every: '15m', setting: 'DOCUMENT_EXPIRATION_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: DocumentExpirationJob,
  run: DocumentExpirationJob,
  id: ({ tenantId, documentId }) => ['document-expiration:document', tenantId, documentId],
  lock: ({ documentId }) => `document:${documentId}`,
  timeout: '5m',
  visible: ['documentId'],
});
