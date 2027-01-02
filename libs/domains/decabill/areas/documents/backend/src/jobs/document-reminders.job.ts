import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable, Logger } from '@nestjs/common';

import { DocumentDeadlinesService } from '../services/signing/document-deadlines.service';

export interface DocumentRemindersPayload {
  tenantId: string;
  documentId: string;
}

@Injectable()
export class DocumentRemindersJob
  implements JobFinder<FoundPayload<DocumentRemindersPayload>>, JobRunner<DocumentRemindersPayload>
{
  private readonly logger = new Logger(DocumentRemindersJob.name);

  constructor(private readonly documents: DocumentDeadlinesService) {}

  async find(): Promise<FoundPayload<DocumentRemindersPayload>[]> {
    return (await this.documents.listDueReminderIds(new Date())).map((documentId) => ({ documentId }));
  }

  async run({ documentId }: DocumentRemindersPayload): Promise<void> {
    try {
      const reminded = await this.documents.remind(documentId, new Date());

      if (reminded > 0) {
        this.logger.log(`Reminded ${reminded} signer(s) of document ${documentId}`);
      }
    } catch (error) {
      this.logger.error(`Failed to remind signers of document ${documentId}: ${(error as Error).message}`);
      throw error;
    }
  }
}

/** Reminds the signers of an open document. */
export const documentRemindersJob = defineJob<DocumentRemindersPayload>({
  name: 'document-reminders',
  queue: 'deadlines',
  schedule: { every: '1h', setting: 'DOCUMENT_REMINDERS_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: DocumentRemindersJob,
  run: DocumentRemindersJob,
  id: ({ tenantId, documentId }) => ['document-reminders:document', tenantId, documentId],
  lock: ({ documentId }) => `document:${documentId}`,
  timeout: '5m',
  visible: ['documentId'],
});
