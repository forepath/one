import { DocumentEventType, DocumentPartyKind, DocumentPartyStatus, DocumentStatus } from '@decabill/documents-api';
import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { Inject, Injectable } from '@nestjs/common';

import { DocumentPartySigningRepository } from '../../repositories/document-party-signing.repository';
import type { PartyInvitation } from '../../types/document-signatures.types';
import { activeSigningTier, signingParties } from '../../utils/document-signing.utils';
import { DocumentNotificationsService } from '../document-notifications.service';

import { DocumentInvitationsService } from './document-invitations.service';

const DAY_MS = 86_400_000;

/** Reminders and the end of the time to sign. Called by the jobs. */
@Injectable()
export class DocumentDeadlinesService {
  constructor(
    private readonly repository: DocumentPartySigningRepository,
    private readonly notifications: DocumentNotificationsService,
    private readonly invitations: DocumentInvitationsService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
  ) {}

  async listDueReminderIds(now = new Date()): Promise<string[]> {
    return await this.repository.listDueReminderIds(now);
  }

  async listExpiredIds(now = new Date()): Promise<string[]> {
    return await this.repository.listExpiredIds(now);
  }

  /** Reminds the invited, unsigned parties of the active tier and schedules the next reminder. */
  async remind(documentId: string, now = new Date()): Promise<number> {
    const outcome = await this.repository.inDocumentTransaction(documentId, async (tx) => {
      const document = tx.document;

      if (
        document.status !== DocumentStatus.IN_PROGRESS ||
        !document.nextReminderAt ||
        document.nextReminderAt.getTime() > now.getTime() ||
        (document.expiresAt && document.expiresAt.getTime() <= now.getTime())
      ) {
        return null;
      }

      const parties = await tx.listParties();
      const tier = activeSigningTier(parties);
      const targets = signingParties(parties).filter(
        (party) =>
          party.signingOrder === tier &&
          (party.status === DocumentPartyStatus.INVITED || party.status === DocumentPartyStatus.VIEWED),
      );
      const reminders: PartyInvitation[] = [];

      for (const party of targets) {
        const signingLink =
          party.kind === DocumentPartyKind.EXTERNAL ? this.invitations.issueLinkToken(party, document, now) : undefined;

        party.lastRemindedAt = now;
        await tx.saveParty(party);
        await tx.appendEvent({ documentId, partyId: party.id, type: DocumentEventType.REMINDED });
        reminders.push({ party, signingLink });
      }

      const interval = document.reminderIntervalDays ?? 0;

      document.nextReminderAt = interval > 0 ? new Date(now.getTime() + interval * DAY_MS) : null;
      await tx.saveDocument(document);

      return { document, reminders };
    });

    if (!outcome) {
      return 0;
    }

    for (const reminder of outcome.reminders) {
      await this.notifications.partyReminded(outcome.document, reminder.party, reminder.signingLink);
    }

    return outcome.reminders.length;
  }

  /** Expires an in-progress document past its expiry (terminal; links and codes stop working). */
  async expire(documentId: string, now = new Date()): Promise<boolean> {
    const outcome = await this.repository.inDocumentTransaction(documentId, async (tx) => {
      const document = tx.document;

      if (
        document.status !== DocumentStatus.IN_PROGRESS ||
        !document.expiresAt ||
        document.expiresAt.getTime() > now.getTime()
      ) {
        return null;
      }

      Object.assign(document, { status: DocumentStatus.EXPIRED, expiredAt: now, nextReminderAt: null });
      await tx.saveDocument(document);
      await tx.clearAccess();
      await tx.appendEvent({ documentId, type: DocumentEventType.EXPIRED });

      return document;
    });

    if (!outcome) {
      return false;
    }

    await this.auditLog.log({
      process: 'document.expire',
      level: 'info',
      message: `Document ${outcome.number} expired`,
      correlationId: outcome.id,
      context: { documentId: outcome.id },
    });
    await this.notifications.expired(outcome);

    return true;
  }
}
