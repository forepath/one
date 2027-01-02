import {
  DEFAULT_DOCUMENT_EXPIRY_DAYS,
  DocumentEventType,
  DocumentPartyAction,
  DocumentPartyKind,
  DocumentPartyStatus,
  DocumentStatus,
} from '@decabill/documents-api';
import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { DocumentPartyEntity } from '../../entities/document-party.entity';
import type { DocumentEntity } from '../../entities/document.entity';
import { DocumentPartySigningRepository } from '../../repositories/document-party-signing.repository';
import type { PartyInvitation, SigningRound } from '../../types/document-signatures.types';
import type { DocumentSigningTransaction } from '../../types/document-signing-transaction.types';
import {
  activeSigningTier,
  generateSigningToken,
  hashSigningToken,
  signingParties,
} from '../../utils/document-signing.utils';
import { DocumentCompletionService } from '../document-completion.service';
import { DocumentNotificationsService } from '../document-notifications.service';

const DAY_MS = 86_400_000;
const DOCUMENT_NOT_FOUND_MESSAGE = 'Document not found';

/**
 * Who may sign when: invites the parties of a signing order, again on request, and takes their access away. External
 * parties get a link, which replaces the one before. Everything that decides the order runs under the lock of the
 * document.
 */
@Injectable()
export class DocumentInvitationsService {
  private readonly logger = new Logger(DocumentInvitationsService.name);

  constructor(
    private readonly repository: DocumentPartySigningRepository,
    private readonly notifications: DocumentNotificationsService,
    private readonly completion: DocumentCompletionService,
    @Inject(TENANTS) private readonly addresses: TenantsApi,
  ) {}

  /** Invites the lowest pending signing tier of a sent document (call after the send transaction committed). */
  async startSigning(documentId: string): Promise<void> {
    const outcome = await this.repository.inDocumentTransaction(documentId, async (tx) => {
      if (tx.document.status !== DocumentStatus.IN_PROGRESS) {
        throw new ConflictException('Only documents in progress can be sent for signing');
      }

      return await this.advance(tx, await tx.listParties(), new Date());
    });

    if (!outcome) {
      throw new NotFoundException(DOCUMENT_NOT_FOUND_MESSAGE);
    }

    await this.announce(outcome);
  }

  /**
   * (Re)invites one party: a pending party of the active tier is invited, an invited one gets the invitation again
   * (external parties with a fresh link; the previous link stops working). Parties of later tiers stay pending.
   * Used for resending and after replacing a party.
   */
  async reinviteParty(documentId: string, partyId: string): Promise<{ invited: boolean }> {
    const outcome = await this.repository.inDocumentTransaction(documentId, async (tx) => {
      if (tx.document.status !== DocumentStatus.IN_PROGRESS) {
        throw new ConflictException('Only documents in progress can be resent');
      }

      const party = await tx.lockParty(partyId);

      if (!party) {
        throw new NotFoundException('Party not found');
      }

      if (party.action !== DocumentPartyAction.SIGN) {
        return { invited: false as const };
      }

      if (
        party.status !== DocumentPartyStatus.PENDING &&
        party.status !== DocumentPartyStatus.INVITED &&
        party.status !== DocumentPartyStatus.VIEWED
      ) {
        throw new ConflictException('This party cannot be invited anymore');
      }

      const parties = (await tx.listParties()).map((entry) => (entry.id === party.id ? party : entry));

      if (activeSigningTier(parties) !== party.signingOrder) {
        return { invited: false as const };
      }

      const invitation = await this.invite(tx, party, new Date(), party.status !== DocumentPartyStatus.PENDING);

      return { invited: true as const, document: tx.document, invitation };
    });

    if (!outcome) {
      throw new NotFoundException(DOCUMENT_NOT_FOUND_MESSAGE);
    }

    if (!outcome.invited) {
      return { invited: false };
    }

    await this.notifyInvitations(outcome.document, [outcome.invitation]);

    return { invited: true };
  }

  /** Invalidates every signing link, code and confirmation of a document (void, decline, expiry). */
  async invalidateAccess(documentId: string): Promise<void> {
    await this.repository.clearAccess(documentId);
  }

  /** Invalidates the link, code and confirmation of one party (replaced parties). */
  async invalidatePartyAccess(partyId: string): Promise<void> {
    await this.repository.clearPartyAccess(partyId);
  }

  /**
   * After a signature (or at the start): when every signer signed, the document goes to COMPLETING (completion runs
   * after commit and is retried by its job); otherwise the pending parties of the active tier are invited.
   */
  async advance(tx: DocumentSigningTransaction, parties: DocumentPartyEntity[], now: Date): Promise<SigningRound> {
    const tier = activeSigningTier(parties);

    if (tier === null) {
      Object.assign(tx.document, { status: DocumentStatus.COMPLETING, nextReminderAt: null });
      await tx.saveDocument(tx.document);

      return { document: tx.document, invitations: [], allSigned: true };
    }

    const pending = signingParties(parties).filter(
      (party) => party.signingOrder === tier && party.status === DocumentPartyStatus.PENDING,
    );
    const invitations: PartyInvitation[] = [];

    for (const party of pending) {
      invitations.push(await this.invite(tx, party, now, false));
    }

    const firstReminderDays = tx.document.reminderFirstDays ?? 0;

    if (pending.length > 0 && firstReminderDays > 0) {
      tx.document.nextReminderAt = new Date(now.getTime() + firstReminderDays * DAY_MS);
      await tx.saveDocument(tx.document);
    }

    return { document: tx.document, invitations, allSigned: false };
  }

  /** Sends the invitations of a round, or completes the document. Call it after the transaction. */
  async announce({ document, invitations, allSigned }: SigningRound): Promise<void> {
    await this.notifyInvitations(document, invitations);

    if (!allSigned) {
      return;
    }

    try {
      await this.completion.complete(document.id);
    } catch (error) {
      // The document stays COMPLETING; the completion retry job picks it up.
      this.logger.error(`Completing document ${document.id} failed: ${(error as Error).message}`);
    }
  }

  /** New signing link of an external party (replaces the previous one; valid until the document expires). */
  issueLinkToken(party: DocumentPartyEntity, document: DocumentEntity, now: Date): string {
    const token = generateSigningToken();

    party.accessTokenHash = hashSigningToken(token);
    party.accessTokenExpiresAt = document.expiresAt ?? new Date(now.getTime() + DEFAULT_DOCUMENT_EXPIRY_DAYS * DAY_MS);

    return `${this.addresses.getFrontendUrlForTenant(getTenantIdOrDefault())}/sign/${token}`;
  }

  private async invite(
    tx: DocumentSigningTransaction,
    party: DocumentPartyEntity,
    now: Date,
    resent: boolean,
  ): Promise<PartyInvitation> {
    if (party.status === DocumentPartyStatus.PENDING) {
      party.status = DocumentPartyStatus.INVITED;
      party.invitedAt = now;
    }

    const signingLink =
      party.kind === DocumentPartyKind.EXTERNAL ? this.issueLinkToken(party, tx.document, now) : undefined;

    await tx.saveParty(party);
    await tx.appendEvent({
      documentId: tx.document.id,
      partyId: party.id,
      type: DocumentEventType.INVITED,
      details: { tier: party.signingOrder, resent },
    });

    return { party, signingLink };
  }

  private async notifyInvitations(document: DocumentEntity, invitations: PartyInvitation[]): Promise<void> {
    for (const invitation of invitations) {
      try {
        await this.notifications.partyInvited(document, invitation.party, invitation.signingLink);
      } catch (error) {
        this.logger.error(`Inviting party ${invitation.party.id} failed: ${(error as Error).message}`);
      }
    }
  }
}
