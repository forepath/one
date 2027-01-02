import type { DocumentDeliveryApi } from '@decabill/documents-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { DeliverableDocumentType } from '../constants/document-delivery.constants';
import { PreferredLetterService } from '../spooler/preferred-letter.service';

/** Posts signed documents to customers who prefer letters. Goes to the area that sends letters. */
@Injectable()
export class DocumentLettersService implements DocumentDeliveryApi {
  constructor(private readonly moduleRef: ModuleRef) {}

  async sendPreferredLetter(document: Parameters<DocumentDeliveryApi['sendPreferredLetter']>[0]): Promise<void> {
    await this.moduleRef.get(PreferredLetterService, { strict: false }).sendIfPreferred({
      documentType: DeliverableDocumentType.SIGNED_DOCUMENT,
      documentId: document.id,
      documentNumber: document.number,
      userId: document.customerUserId,
    });
  }
}
