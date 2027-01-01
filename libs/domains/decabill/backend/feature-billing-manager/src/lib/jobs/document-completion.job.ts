import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { DocumentCompletionJobHandler } from '../documents/services/document-completion.job-handler';

export interface DocumentCompletionPayload {
  tenantId: string;
  documentId: string;
}

@Injectable()
export class DocumentCompletionFinder implements JobFinder<FoundPayload<DocumentCompletionPayload>> {
  constructor(private readonly handler: DocumentCompletionJobHandler) {}

  async find(): Promise<Array<FoundPayload<DocumentCompletionPayload>>> {
    return (await this.handler.findStuckDocumentIds()).map((documentId) => ({ documentId }));
  }
}

@Injectable()
export class DocumentCompletionRunner implements JobRunner<DocumentCompletionPayload> {
  constructor(private readonly handler: DocumentCompletionJobHandler) {}

  async run({ documentId }: DocumentCompletionPayload): Promise<void> {
    await this.handler.completeDocument(documentId);
  }
}

/** Seals a signed document whose completion failed before. */
export const documentCompletionJob = defineJob<DocumentCompletionPayload>({
  name: 'document-completion',
  queue: 'output',
  schedule: { every: '5m', setting: 'DOCUMENT_COMPLETION_RETRY_INTERVAL' },
  per: 'tenant',
  find: DocumentCompletionFinder,
  run: DocumentCompletionRunner,
  id: ({ tenantId, documentId }) => ['document-completion:document', tenantId, documentId],
  lock: ({ documentId }) => `document:${documentId}`,
  timeout: '15m',
  visible: ['documentId'],
});
