import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { DocumentExpirationJobHandler } from '../documents/services/document-expiration.job-handler';

export interface DocumentExpirationPayload {
  tenantId: string;
  documentId: string;
}

@Injectable()
export class DocumentExpirationFinder implements JobFinder<FoundPayload<DocumentExpirationPayload>> {
  constructor(private readonly handler: DocumentExpirationJobHandler) {}

  async find(): Promise<Array<FoundPayload<DocumentExpirationPayload>>> {
    return (await this.handler.findExpiredDocumentIds()).map((documentId) => ({ documentId }));
  }
}

@Injectable()
export class DocumentExpirationRunner implements JobRunner<DocumentExpirationPayload> {
  constructor(private readonly handler: DocumentExpirationJobHandler) {}

  async run({ documentId }: DocumentExpirationPayload): Promise<void> {
    await this.handler.expireDocument(documentId);
  }
}

/** Closes a document that was not signed in time. */
export const documentExpirationJob = defineJob<DocumentExpirationPayload>({
  name: 'document-expiration',
  queue: 'deadlines',
  schedule: { every: '15m', setting: 'DOCUMENT_EXPIRATION_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: DocumentExpirationFinder,
  run: DocumentExpirationRunner,
  id: ({ tenantId, documentId }) => ['document-expiration:document', tenantId, documentId],
  lock: ({ documentId }) => `document:${documentId}`,
  timeout: '5m',
  visible: ['documentId'],
});
