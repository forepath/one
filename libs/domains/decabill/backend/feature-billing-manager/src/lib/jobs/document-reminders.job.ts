import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { DocumentRemindersJobHandler } from '../documents/services/document-reminders.job-handler';

export interface DocumentRemindersPayload {
  tenantId: string;
  documentId: string;
}

@Injectable()
export class DocumentRemindersFinder implements JobFinder<FoundPayload<DocumentRemindersPayload>> {
  constructor(private readonly handler: DocumentRemindersJobHandler) {}

  async find(): Promise<Array<FoundPayload<DocumentRemindersPayload>>> {
    return (await this.handler.findDueDocumentIds()).map((documentId) => ({ documentId }));
  }
}

@Injectable()
export class DocumentRemindersRunner implements JobRunner<DocumentRemindersPayload> {
  constructor(private readonly handler: DocumentRemindersJobHandler) {}

  async run({ documentId }: DocumentRemindersPayload): Promise<void> {
    await this.handler.remindDocument(documentId);
  }
}

/** Reminds the signers of an open document. */
export const documentRemindersJob = defineJob<DocumentRemindersPayload>({
  name: 'document-reminders',
  queue: 'deadlines',
  schedule: { every: '1h', setting: 'DOCUMENT_REMINDERS_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: DocumentRemindersFinder,
  run: DocumentRemindersRunner,
  id: ({ tenantId, documentId }) => ['document-reminders:document', tenantId, documentId],
  lock: ({ documentId }) => `document:${documentId}`,
  timeout: '5m',
  visible: ['documentId'],
});
