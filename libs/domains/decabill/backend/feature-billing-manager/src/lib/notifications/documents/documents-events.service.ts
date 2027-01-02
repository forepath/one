import { NOTIFICATIONS_API, type NotificationsApi } from '@decabill/notifications-api';
import { Injectable, Inject } from '@nestjs/common';

import { toDocumentWebhookPayload, toDocumentPartyWebhookPayload } from './documents-event-payloads';
import type {
  DocumentsEventType,
  DocumentWebhookSource,
  DocumentPartyCounts,
  DocumentPartyWebhookSource,
} from './documents-events.types';

@Injectable()
export class DocumentsEventsService {
  constructor(@Inject(NOTIFICATIONS_API) private readonly events: NotificationsApi) {}

  publish(type: DocumentsEventType, data: Record<string, unknown>, userId?: string): void {
    this.events.publish(type, data, userId);
  }

  /** Document lifecycle webhooks (allowlisted payload, see `toDocumentWebhookPayload`). */
  publishDocument(
    type:
      | 'document.created'
      | 'document.updated'
      | 'document.sent'
      | 'document.completed'
      | 'document.declined'
      | 'document.voided'
      | 'document.expired'
      | 'document.deleted'
      | 'document.delivered',
    document: DocumentWebhookSource,
    extra: { counts?: DocumentPartyCounts; documentIdShort?: string | null; channel?: string | null } = {},
  ): void {
    this.events.publish(type, toDocumentWebhookPayload(document, extra), document.customerUserId ?? undefined);
  }

  /** Party webhooks of a document (invited, viewed, signed, declined); no names or emails. */
  publishDocumentParty(
    type: 'document.party.invited' | 'document.party.viewed' | 'document.party.signed' | 'document.party.declined',
    document: DocumentWebhookSource,
    party: DocumentPartyWebhookSource,
    counts?: DocumentPartyCounts,
  ): void {
    this.events.publish(
      type,
      toDocumentPartyWebhookPayload(document, party, counts),
      document.customerUserId ?? undefined,
    );
  }

  /** A template version was published (ids, number, version and languages only). */
  publishDocumentTemplateVersionPublished(data: {
    templateId: string;
    number: string;
    version: number;
    versionId: string;
    languages: string[];
  }): void {
    this.events.publish('document_template.version_published', {
      templateId: data.templateId,
      number: data.number,
      version: data.version,
      versionId: data.versionId,
      languages: [...data.languages],
    });
  }

  /** A building block version was published (ids, number, version and languages only). */
  publishDocumentBuildingBlockVersionPublished(data: {
    buildingBlockId: string;
    number: string;
    version: number;
    versionId: string;
    languages: string[];
  }): void {
    this.events.publish('document_building_block.version_published', {
      buildingBlockId: data.buildingBlockId,
      number: data.number,
      version: data.version,
      versionId: data.versionId,
      languages: [...data.languages],
    });
  }
}
