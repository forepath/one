import { DocumentEventType, type DocumentRecord, type DocumentsApi } from '@decabill/documents-api';
import { Injectable } from '@nestjs/common';

import { DocumentDeliveryClaimsRepository } from '../repositories/document-delivery-claims.repository';
import { DocumentEventsRepository } from '../repositories/document-events.repository';
import { DocumentsRepository } from '../repositories/documents.repository';
import type { DocumentDeliveryChannel } from '../types/document-delivery.types';

import { DocumentNotificationsService } from './document-notifications.service';
import { DocumentsEventsService } from './documents-events.service';

/** What other areas need to send a signed document to its customer. */
@Injectable()
export class DocumentsApiService implements DocumentsApi {
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly claims: DocumentDeliveryClaimsRepository,
    private readonly history: DocumentEventsRepository,
    private readonly notifications: DocumentNotificationsService,
    private readonly events: DocumentsEventsService,
  ) {}

  async findById(id: string): Promise<DocumentRecord | null> {
    return await this.documents.findById(id);
  }

  async isFinalFile(storageKey: string): Promise<boolean> {
    return await this.documents.hasFinalFile(storageKey);
  }

  async claimDelivery(id: string, at: Date, channel: DocumentDeliveryChannel): Promise<boolean> {
    return await this.claims.claim(id, at, channel);
  }

  async releaseDelivery(id: string, at: Date): Promise<boolean> {
    return await this.claims.release(id, at);
  }

  async sendFinalCopy(id: string): Promise<boolean> {
    const document = await this.documents.findById(id);

    return document ? await this.notifications.deliverToCustomer(document) : false;
  }

  async recordDelivery(
    id: string,
    { actorUserId, ...details }: Parameters<DocumentsApi['recordDelivery']>[1],
  ): Promise<void> {
    await this.history.append({ documentId: id, type: DocumentEventType.DELIVERED, actorUserId, details });
  }

  async publishDelivered(id: string, channel: string): Promise<void> {
    const document = await this.documents.findById(id);

    if (document) this.events.publishDocument('document.delivered', document, { channel });
  }
}
