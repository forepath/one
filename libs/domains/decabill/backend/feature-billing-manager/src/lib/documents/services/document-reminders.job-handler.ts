import { Injectable, Logger } from '@nestjs/common';

import { DocumentSigningService } from './document-signing.service';

/** Signing reminders (coordinator lists due documents, one unit per document). */
@Injectable()
export class DocumentRemindersJobHandler {
  private readonly logger = new Logger(DocumentRemindersJobHandler.name);

  constructor(private readonly signing: DocumentSigningService) {}

  async findDueDocumentIds(): Promise<string[]> {
    return await this.signing.findDueReminderDocumentIds(new Date());
  }

  async remindDocument(documentId: string): Promise<void> {
    try {
      const reminded = await this.signing.remind(documentId, new Date());

      if (reminded > 0) {
        this.logger.log(`Reminded ${reminded} signer(s) of document ${documentId}`);
      }
    } catch (error) {
      this.logger.error(`Failed to remind signers of document ${documentId}: ${(error as Error).message}`);
      throw error;
    }
  }
}
