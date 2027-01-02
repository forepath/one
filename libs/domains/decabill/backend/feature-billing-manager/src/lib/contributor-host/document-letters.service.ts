import type { DocumentDeliveryApi } from '@decabill/documents-api';
import { DeliverableDocumentType, OUTPUT_API, type OutputApi } from '@decabill/output-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

/** Posts signed documents to customers who prefer letters. Goes to the area that sends letters. */
@Injectable()
export class DocumentLettersService implements DocumentDeliveryApi {
  constructor(private readonly moduleRef: ModuleRef) {}

  async sendPreferredLetter(document: Parameters<DocumentDeliveryApi['sendPreferredLetter']>[0]): Promise<void> {
    await this.moduleRef.get<OutputApi>(OUTPUT_API, { strict: false }).sendPreferredLetter({
      documentType: DeliverableDocumentType.SIGNED_DOCUMENT,
      documentId: document.id,
      documentNumber: document.number,
      userId: document.customerUserId,
    });
  }
}
