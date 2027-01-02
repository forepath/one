import { FILES_API, type FilesApi } from '@decabill/files-api';
import { ISSUER_PROFILES, type IssuerProfilesApi, TENANTS, type TenantsApi } from '@decabill/platform-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { DocumentsEmailsService } from '../../notifications/documents/documents-emails.service';
import type { DocumentEmailInput } from '../../notifications/documents/documents-emails.types';
import { DocumentsEventsService } from '../../notifications/documents/documents-events.service';
import type { DocumentPartyCounts } from '../../notifications/documents/documents-events.types';
import { DocumentPartyAction, DocumentPartyKind, DocumentPartyStatus } from '../constants/document.constants';
import { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentEntity } from '../entities/document.entity';

/** Console path of a document's signing page per party kind (accounts sign in the console). */
export function documentSigningPath(document: { id: string }, party: { kind: DocumentPartyKind | string }): string {
  return party.kind === DocumentPartyKind.EMPLOYEE
    ? `/administration/documents/${document.id}/sign`
    : `/documents/${document.id}/sign`;
}

/** Public verification page of a Document ID. */
export function documentVerifyUrl(documentIdShort: string, frontendUrl: string): string {
  return `${frontendUrl}/verify?documentId=${encodeURIComponent(documentIdShort)}`;
}

/** Signing link of a party: the external token link as given (or built from a bare token), else the console page. */
export function documentSigningUrl(
  document: { id: string },
  party: { kind: DocumentPartyKind | string },
  frontendUrl: string,
  signingLink?: string,
): string {
  const link = signingLink?.trim();

  if (link) {
    return /^https?:\/\//i.test(link) ? link : `${frontendUrl}/sign/${encodeURIComponent(link)}`;
  }

  return `${frontendUrl}${documentSigningPath(document, party)}`;
}

/** Signer counters of the webhook payloads (replaced parties do not count). */
export function documentPartyCounts(parties: readonly DocumentPartyEntity[]): DocumentPartyCounts {
  const active = parties.filter((party) => party.status !== DocumentPartyStatus.REPLACED);
  const signers = active.filter((party) => party.action === DocumentPartyAction.SIGN);

  return {
    signers: signers.length,
    signed: signers.filter((party) => party.status === DocumentPartyStatus.SIGNED).length,
    copyRecipients: active.length - signers.length,
  };
}

/**
 * Emails and webhooks of the document lifecycle. Emails go out in the document's language: customer parties through
 * the `documents` routing group of their profile, employees and external signers at their party address; signing
 * codes are never routed. Webhook payloads carry ids, numbers, states and counts only.
 *
 * Everything here is best effort: a failed notification is logged and never fails the business action.
 */
@Injectable()
export class DocumentNotificationsService {
  private readonly logger = new Logger(DocumentNotificationsService.name);

  constructor(
    @InjectRepository(DocumentPartyEntity) private readonly parties: Repository<DocumentPartyEntity>,
    private readonly emails: DocumentsEmailsService,
    private readonly webhooks: DocumentsEventsService,
    @Inject(ISSUER_PROFILES) private readonly issuer: IssuerProfilesApi,
    @Inject(TENANTS) private readonly tenants: TenantsApi,
    @Optional() @Inject(FILES_API) private readonly storedFiles?: FilesApi,
  ) {}

  created(document: DocumentEntity): void {
    this.webhooks.publishDocument('document.created', document);
  }

  updated(document: DocumentEntity): void {
    this.webhooks.publishDocument('document.updated', document);
  }

  deleted(document: DocumentEntity): void {
    this.webhooks.publishDocument('document.deleted', document);
  }

  async sent(document: DocumentEntity): Promise<void> {
    await this.guard('sent', async () => {
      this.webhooks.publishDocument('document.sent', document, { counts: await this.counts(document) });
    });
  }

  async partyInvited(document: DocumentEntity, party: DocumentPartyEntity, signingLink?: string): Promise<void> {
    await this.guard('partyInvited', async () => {
      this.webhooks.publishDocumentParty('document.party.invited', document, party, await this.counts(document));
      await this.sendSignatureRequest(document, party, signingLink, false);
    });
  }

  async partyReminded(document: DocumentEntity, party: DocumentPartyEntity, signingLink?: string): Promise<void> {
    await this.guard('partyReminded', async () => {
      await this.sendSignatureRequest(document, party, signingLink, true);
    });
  }

  async signingCode(
    document: DocumentEntity,
    party: DocumentPartyEntity,
    code: string,
    expiresAt: Date,
  ): Promise<void> {
    // Not guarded: the signer waits for this code, a failure must reach the caller.
    await this.emails.publishDocumentSigningCode({ ...this.emailInput(document, party), code, expiresAt });
  }

  async partyViewed(document: DocumentEntity, party: DocumentPartyEntity): Promise<void> {
    await this.guard('partyViewed', async () => {
      this.webhooks.publishDocumentParty('document.party.viewed', document, party, await this.counts(document));
    });
  }

  async partySigned(document: DocumentEntity, party: DocumentPartyEntity): Promise<void> {
    await this.guard('partySigned', async () => {
      this.webhooks.publishDocumentParty('document.party.signed', document, party, await this.counts(document));
    });
  }

  /** A signer declined: party + document webhooks; every other informed party gets the notice. */
  async partyDeclined(document: DocumentEntity, party: DocumentPartyEntity): Promise<void> {
    await this.guard('partyDeclined', async () => {
      const counts = await this.counts(document);

      this.webhooks.publishDocumentParty('document.party.declined', document, party, counts);
      this.webhooks.publishDocument('document.declined', document, { counts });

      for (const recipient of await this.informedParties(document)) {
        if (recipient.id !== party.id) {
          await this.emails.publishDocumentClosed('declined', this.emailInput(document, recipient));
        }
      }
    });
  }

  /** Final signed PDF to every party (signers and copy recipients) plus the webhook. */
  async completed(document: DocumentEntity): Promise<void> {
    await this.guard('completed', async () => {
      const documentIdShort = await this.finalDocumentIdShort(document);

      this.webhooks.publishDocument('document.completed', document, {
        counts: await this.counts(document),
        documentIdShort,
      });

      if (!document.finalStorageKey) {
        return;
      }

      const verifyUrl = documentIdShort ? documentVerifyUrl(documentIdShort, this.getFrontendUrl()) : null;

      for (const party of await this.activeParties(document)) {
        await this.emails.publishDocumentCompleted({
          ...this.emailInput(document, party),
          pdfStorageKey: document.finalStorageKey,
          documentIdShort,
          verifyUrl,
        });
      }
    });
  }

  async voided(document: DocumentEntity): Promise<void> {
    await this.guard('voided', async () => {
      this.webhooks.publishDocument('document.voided', document, { counts: await this.counts(document) });

      for (const party of await this.informedParties(document)) {
        await this.emails.publishDocumentClosed('voided', {
          ...this.emailInput(document, party),
          reason: document.voidReason ?? null,
        });
      }
    });
  }

  async expired(document: DocumentEntity): Promise<void> {
    await this.guard('expired', async () => {
      this.webhooks.publishDocument('document.expired', document, { counts: await this.counts(document) });

      for (const party of await this.informedParties(document)) {
        await this.emails.publishDocumentClosed('expired', this.emailInput(document, party));
      }
    });
  }

  /**
   * Final copy for the explicit Send action (spooler `document.send`, email channel): the completion email to the
   * document's customer (its customer party, else the linked customer account), routed via the `documents` group.
   * Resolves `false` when no address was found.
   */
  async deliverToCustomer(document: DocumentEntity): Promise<boolean> {
    if (!document.finalStorageKey || !document.customerUserId) {
      return false;
    }

    const parties = await this.activeParties(document);
    const party: DocumentPartyEntity =
      parties.find(
        (candidate) => candidate.kind === DocumentPartyKind.CUSTOMER && candidate.userId === document.customerUserId,
      ) ??
      ({
        id: document.id,
        kind: DocumentPartyKind.CUSTOMER,
        userId: document.customerUserId,
        name: '',
        email: '',
      } as DocumentPartyEntity);
    const documentIdShort = await this.finalDocumentIdShort(document);

    return await this.emails.publishDocumentCompleted({
      ...this.emailInput(document, party),
      pdfStorageKey: document.finalStorageKey,
      documentIdShort,
      verifyUrl: documentIdShort ? documentVerifyUrl(documentIdShort, this.getFrontendUrl()) : null,
    });
  }

  private async sendSignatureRequest(
    document: DocumentEntity,
    party: DocumentPartyEntity,
    signingLink: string | undefined,
    reminder: boolean,
  ): Promise<void> {
    if (party.action !== DocumentPartyAction.SIGN) {
      return;
    }

    const personalLink = party.kind === DocumentPartyKind.EXTERNAL;

    await this.emails.publishDocumentSignatureRequest({
      ...this.emailInput(document, party),
      signingUrl: documentSigningUrl(document, party, this.getFrontendUrl(), personalLink ? signingLink : undefined),
      personalLink: personalLink && Boolean(signingLink?.trim()),
      reminder,
      senderName: this.issuer.getConfig().name?.trim() || 'Decabill',
    });
  }

  private getFrontendUrl(): string {
    return this.tenants.getFrontendUrlForTenant(getTenantIdOrDefault());
  }

  private emailInput(document: DocumentEntity, party: DocumentPartyEntity): DocumentEmailInput {
    return {
      document: {
        id: document.id,
        number: document.number,
        title: document.title,
        language: document.language,
        message: document.message ?? null,
        expiresAt: document.expiresAt ?? null,
      },
      party: { id: party.id, kind: party.kind, userId: party.userId, name: party.name, email: party.email },
    };
  }

  private async listParties(document: DocumentEntity): Promise<DocumentPartyEntity[]> {
    return await this.parties.find({
      where: { tenantId: document.tenantId, documentId: document.id },
      order: { signingOrder: 'ASC', createdAt: 'ASC' },
    });
  }

  private async counts(document: DocumentEntity): Promise<DocumentPartyCounts> {
    return documentPartyCounts(await this.listParties(document));
  }

  /** Every party except replaced ones (final copies). */
  private async activeParties(document: DocumentEntity): Promise<DocumentPartyEntity[]> {
    return (await this.listParties(document)).filter((party) => party.status !== DocumentPartyStatus.REPLACED);
  }

  /** Parties that already know the document: invited signers (copy recipients only get the final copy). */
  private async informedParties(document: DocumentEntity): Promise<DocumentPartyEntity[]> {
    return (await this.activeParties(document)).filter(
      (party) => party.action === DocumentPartyAction.SIGN && Boolean(party.invitedAt),
    );
  }

  private async finalDocumentIdShort(document: DocumentEntity): Promise<string | null> {
    if (!document.finalStorageKey || !this.storedFiles) {
      return null;
    }

    const row = await this.storedFiles.findByScopeKey(FileStorageScope.documentsSigned, document.finalStorageKey);

    return row?.shas.short ?? null;
  }

  private async guard(action: string, run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (error) {
      this.logger.error(
        `Document notification "${action}" failed (tenant ${getTenantIdOrDefault()}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
