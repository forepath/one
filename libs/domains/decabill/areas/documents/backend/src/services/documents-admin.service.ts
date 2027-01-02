import {
  type AdminDocumentDetail,
  DocumentEventType,
  DocumentPartyAction,
  DocumentPartyStatus,
  DocumentStatus,
} from '@decabill/documents-api';
import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import type { DocumentLinkInputDto, ReplaceDocumentPartyDto } from '../dto/document.dto';
import type { DocumentEntity } from '../entities/document.entity';
import { DocumentEventsRepository } from '../repositories/document-events.repository';
import { DocumentPartiesRepository } from '../repositories/document-parties.repository';
import { DocumentsRepository } from '../repositories/documents.repository';

import { DocumentLinksService } from './document-links.service';
import { DocumentNotificationsService } from './document-notifications.service';
import { DocumentPartyResolverService } from './document-party-resolver.service';
import { DocumentReadsService } from './document-reads.service';
import { DocumentSendService } from './document-send.service';
import { DocumentTrailService } from './document-trail.service';
import { DocumentInvitationsService } from './signing/document-invitations.service';

/** Party states that can still be replaced or reminded. */
const OPEN_PARTY_STATUSES: readonly DocumentPartyStatus[] = [
  DocumentPartyStatus.PENDING,
  DocumentPartyStatus.INVITED,
  DocumentPartyStatus.VIEWED,
];

/** Sent documents and their links: send, void, other signers, invitations again. */
@Injectable()
export class DocumentsAdminService {
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly parties: DocumentPartiesRepository,
    private readonly events: DocumentEventsRepository,
    private readonly links: DocumentLinksService,
    private readonly partyResolver: DocumentPartyResolverService,
    private readonly sender: DocumentSendService,
    private readonly invitations: DocumentInvitationsService,
    private readonly notifications: DocumentNotificationsService,
    private readonly reads: DocumentReadsService,
    private readonly trail: DocumentTrailService,
  ) {}

  async send(id: string, adminUserId?: string): Promise<AdminDocumentDetail> {
    return await this.reads.describe(await this.sender.send(id, adminUserId));
  }

  async void(id: string, reason: string, adminUserId?: string): Promise<AdminDocumentDetail> {
    const voided = await this.documents.inTransaction(async (manager) => {
      const document = await this.documents.lockByIdOrThrow(id, manager);

      if (document.status !== DocumentStatus.IN_PROGRESS) {
        throw new BadRequestException('Only documents in progress can be voided');
      }

      const saved = await this.documents.update(
        id,
        { status: DocumentStatus.VOIDED, voidedAt: new Date(), voidReason: reason.trim(), nextReminderAt: null },
        manager,
      );

      await this.events.append(
        {
          documentId: id,
          type: DocumentEventType.VOIDED,
          actorUserId: adminUserId ?? null,
          details: { reason: reason.trim() },
        },
        manager,
      );

      return saved;
    });

    await this.invitations.invalidateAccess(id);
    await this.trail.record('document.void', `Voided document ${voided.number}`, voided, adminUserId, { reason });
    await this.notifications.voided(voided);
    this.trail.index(voided);

    return await this.reads.describe(voided);
  }

  /** Replaces an unsigned signer of a document in progress (same role and signing order). */
  async replaceParty(
    id: string,
    partyId: string,
    dto: ReplaceDocumentPartyDto,
    adminUserId?: string,
  ): Promise<AdminDocumentDetail> {
    const result = await this.documents.inTransaction(async (manager) => {
      const document = await this.documents.lockByIdOrThrow(id, manager);

      if (document.status !== DocumentStatus.IN_PROGRESS) {
        throw new BadRequestException('Parties can only be replaced while the document is in progress');
      }

      const old = await this.parties.getById(id, partyId, manager);

      if (old.action !== DocumentPartyAction.SIGN || !OPEN_PARTY_STATUSES.includes(old.status)) {
        throw new BadRequestException('Only signers who have not signed or declined can be replaced');
      }

      const resolved = await this.partyResolver.resolve(
        { ...dto, action: DocumentPartyAction.SIGN, roleKey: old.roleKey, signingOrder: old.signingOrder },
        this.sender.languageOf(document),
      );
      const replacement = await this.parties.create(
        { ...resolved, documentId: id, status: DocumentPartyStatus.PENDING },
        manager,
      );

      await this.parties.update(
        old.id,
        { status: DocumentPartyStatus.REPLACED, replacedByPartyId: replacement.id },
        manager,
      );

      const parties = await this.parties.listForDocument(id, manager);
      const customerUserId = await this.links.customerOf(
        parties,
        await this.links.listForDocument(id, manager),
        manager,
      );
      const saved = await this.documents.update(id, { customerUserId }, manager);

      await this.events.append(
        {
          documentId: id,
          type: DocumentEventType.PARTY_REPLACED,
          partyId: old.id,
          actorUserId: adminUserId ?? null,
          details: { newPartyId: replacement.id, roleKey: old.roleKey, reason: dto.reason?.trim() || null },
        },
        manager,
      );

      return { document: saved, oldPartyId: old.id, newPartyId: replacement.id };
    });

    await this.invitations.invalidatePartyAccess(result.oldPartyId);
    // Invites the new party when its tier is active (later tiers stay pending).
    await this.invitations.reinviteParty(id, result.newPartyId);
    await this.trail.record(
      'document.party_replace',
      `Replaced a party of ${result.document.number}`,
      result.document,
      adminUserId,
      {
        oldPartyId: result.oldPartyId,
        newPartyId: result.newPartyId,
      },
    );
    this.notifications.updated(result.document);
    this.trail.index(result.document);

    return await this.reads.describe(result.document);
  }

  async resendInvitation(id: string, partyId: string, adminUserId?: string): Promise<AdminDocumentDetail> {
    const document = await this.documents.getById(id);
    const party = await this.parties.getById(id, partyId);

    if (document.status !== DocumentStatus.IN_PROGRESS) {
      throw new BadRequestException('Invitations can only be sent while the document is in progress');
    }

    if (
      party.action !== DocumentPartyAction.SIGN ||
      (party.status !== DocumentPartyStatus.INVITED && party.status !== DocumentPartyStatus.VIEWED)
    ) {
      throw new BadRequestException('Only invited signers who have not signed can be invited again');
    }

    await this.invitations.reinviteParty(id, partyId);
    await this.trail.record(
      'document.resend',
      `Sent the invitation of ${document.number} again`,
      document,
      adminUserId,
      {
        partyId,
      },
    );

    return await this.reads.describe(await this.documents.getById(id));
  }

  async addLink(id: string, dto: DocumentLinkInputDto, adminUserId?: string): Promise<AdminDocumentDetail> {
    const document = await this.documents.inTransaction(async (manager) => {
      const locked = await this.documents.lockByIdOrThrow(id, manager);

      await this.links.addLink(id, dto.linkType, dto.targetId, adminUserId, manager);

      return await this.refreshCustomer(locked, manager);
    });

    await this.trail.record('document.link', `Linked ${document.number} to ${dto.linkType}`, document, adminUserId, {
      linkType: dto.linkType,
      targetId: dto.targetId,
    });
    this.notifications.updated(document);
    this.trail.index(document);

    return await this.reads.describe(document);
  }

  async removeLink(id: string, linkId: string, adminUserId?: string): Promise<AdminDocumentDetail> {
    const { document, link } = await this.documents.inTransaction(async (manager) => {
      const locked = await this.documents.lockByIdOrThrow(id, manager);
      const removed = await this.links.removeLink(id, linkId, manager);

      return { document: await this.refreshCustomer(locked, manager), link: removed };
    });

    await this.trail.record('document.unlink', `Removed a link of ${document.number}`, document, adminUserId, {
      linkType: link.linkType,
      targetId: link.targetId,
    });
    this.notifications.updated(document);
    this.trail.index(document);

    return await this.reads.describe(document);
  }

  private async refreshCustomer(document: DocumentEntity, manager: EntityManager): Promise<DocumentEntity> {
    const customerUserId = await this.links.customerOf(
      await this.parties.listForDocument(document.id, manager),
      await this.links.listForDocument(document.id, manager),
      manager,
    );

    return customerUserId === (document.customerUserId ?? null)
      ? await this.documents.getById(document.id, manager)
      : await this.documents.update(document.id, { customerUserId }, manager);
  }
}
