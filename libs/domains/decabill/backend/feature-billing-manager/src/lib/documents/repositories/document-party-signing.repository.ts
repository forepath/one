import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, LessThanOrEqual } from 'typeorm';

import { DocumentStatus } from '../constants/document.constants';
import { DocumentFieldEntity } from '../entities/document-field.entity';
import { DocumentPartyEntity } from '../entities/document-party.entity';
import { DocumentSignatureEntity } from '../entities/document-signature.entity';
import { DocumentEntity } from '../entities/document.entity';

import { DocumentEventsRepository, type DocumentEventInput } from './document-events.repository';

/** Access columns of a party (link token, emailed code, confirmation); cleared to revoke every way in. */
export const CLEARED_PARTY_ACCESS: Readonly<Partial<DocumentPartyEntity>> = {
  accessTokenHash: null,
  accessTokenExpiresAt: null,
  otpCode: null,
  otpExpiresAt: null,
  otpFailedAttempts: 0,
  confirmationTokenHash: null,
  confirmationExpiresAt: null,
  confirmationMethod: null,
};

/** Operations on one document inside a transaction that holds its row lock (`SELECT ... FOR UPDATE`). */
export interface DocumentSigningTransaction {
  /** The locked document row. */
  readonly document: DocumentEntity;
  /** Locks a party of the document (`FOR UPDATE`); null when it is not part of the document. */
  lockParty(partyId: string): Promise<DocumentPartyEntity | null>;
  listParties(): Promise<DocumentPartyEntity[]>;
  listFields(): Promise<DocumentFieldEntity[]>;
  saveDocument(document: DocumentEntity): Promise<DocumentEntity>;
  saveParty(party: DocumentPartyEntity): Promise<DocumentPartyEntity>;
  saveFields(fields: DocumentFieldEntity[]): Promise<void>;
  insertSignature(row: Partial<DocumentSignatureEntity>): Promise<DocumentSignatureEntity>;
  appendEvent(input: DocumentEventInput): Promise<void>;
  /** Clears link tokens, codes and confirmations of all parties of the document. */
  clearAccess(): Promise<void>;
}

/**
 * Data access of the signing flows (parties, fields, documents in the signing phase). Everything is tenant scoped;
 * state changes that decide signing order or completion run in {@link inDocumentTransaction} with row locks.
 */
@Injectable()
export class DocumentPartySigningRepository {
  constructor(
    private readonly dataSource: DataSource,
    private readonly events: DocumentEventsRepository,
  ) {}

  async findDocument(documentId: string): Promise<DocumentEntity | null> {
    return await this.dataSource
      .getRepository(DocumentEntity)
      .findOne({ where: { id: documentId, tenantId: getTenantIdOrDefault() } });
  }

  async findParty(documentId: string, partyId: string): Promise<DocumentPartyEntity | null> {
    return await this.dataSource
      .getRepository(DocumentPartyEntity)
      .findOne({ where: { id: partyId, documentId, tenantId: getTenantIdOrDefault() } });
  }

  /** Party of an external signing link (by token hash; the unique index makes it unambiguous). */
  async findPartyByTokenHash(tokenHash: string): Promise<DocumentPartyEntity | null> {
    return await this.dataSource
      .getRepository(DocumentPartyEntity)
      .findOne({ where: { accessTokenHash: tokenHash, tenantId: getTenantIdOrDefault() } });
  }

  async listParties(documentId: string): Promise<DocumentPartyEntity[]> {
    return await this.dataSource.getRepository(DocumentPartyEntity).find({
      where: { documentId, tenantId: getTenantIdOrDefault() },
      order: { signingOrder: 'ASC', createdAt: 'ASC' },
    });
  }

  async listFields(documentId: string): Promise<DocumentFieldEntity[]> {
    return await this.dataSource.getRepository(DocumentFieldEntity).find({
      where: { documentId, tenantId: getTenantIdOrDefault() },
      order: { fieldKey: 'ASC' },
    });
  }

  async updateParty(partyId: string, patch: Partial<DocumentPartyEntity>): Promise<void> {
    await this.dataSource
      .getRepository(DocumentPartyEntity)
      .update({ id: partyId, tenantId: getTenantIdOrDefault() }, patch as never);
  }

  /** Counts a wrong code atomically; at `max` the code is discarded (a new one must be requested). */
  async registerFailedCodeAttempt(partyId: string, max: number): Promise<number> {
    const tenantId = getTenantIdOrDefault();

    return await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(DocumentPartyEntity);
      const party = await repository.findOne({
        where: { id: partyId, tenantId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!party) {
        return max;
      }

      const attempts = (party.otpFailedAttempts ?? 0) + 1;

      await repository.update(
        { id: partyId, tenantId },
        attempts >= max
          ? { otpFailedAttempts: attempts, otpCode: null, otpExpiresAt: null }
          : { otpFailedAttempts: attempts },
      );

      return attempts;
    });
  }

  /** Clears link tokens, codes and confirmations of every party of a document (void, decline, expiry). */
  async clearAccess(documentId: string, manager?: EntityManager): Promise<void> {
    await (manager ?? this.dataSource.manager)
      .getRepository(DocumentPartyEntity)
      .update({ documentId, tenantId: getTenantIdOrDefault() }, { ...CLEARED_PARTY_ACCESS } as never);
  }

  async clearPartyAccess(partyId: string): Promise<void> {
    await this.updateParty(partyId, { ...CLEARED_PARTY_ACCESS });
  }

  async appendEvent(input: DocumentEventInput): Promise<void> {
    await this.events.append(input);
  }

  /** In-progress documents whose next reminder is due (not yet expired). */
  async findDueReminderDocumentIds(now: Date): Promise<string[]> {
    const rows = await this.dataSource
      .getRepository(DocumentEntity)
      .createQueryBuilder('document')
      .select('document.id', 'id')
      .where('document.tenant_id = :tenantId', { tenantId: getTenantIdOrDefault() })
      .andWhere('document.status = :status', { status: DocumentStatus.IN_PROGRESS })
      .andWhere('document.next_reminder_at IS NOT NULL AND document.next_reminder_at <= :now', { now })
      .andWhere('(document.expires_at IS NULL OR document.expires_at > :now)', { now })
      .orderBy('document.next_reminder_at', 'ASC')
      .limit(500)
      .getRawMany<{ id: string }>();

    return rows.map((row) => row.id);
  }

  /** In-progress documents past their expiry. */
  async findExpiredDocumentIds(now: Date): Promise<string[]> {
    const rows = await this.dataSource.getRepository(DocumentEntity).find({
      select: { id: true },
      where: {
        tenantId: getTenantIdOrDefault(),
        status: DocumentStatus.IN_PROGRESS,
        // `NULL <= now` is never true: documents without expiry are not matched.
        expiresAt: LessThanOrEqual(now),
      },
      order: { expiresAt: 'ASC' },
      take: 500,
    });

    return rows.map((row) => row.id);
  }

  /**
   * Runs `work` in a transaction holding the document row lock (serializes signers, tier changes and completion of
   * one document). Returns null when the document does not exist in the tenant.
   */
  async inDocumentTransaction<T>(
    documentId: string,
    work: (tx: DocumentSigningTransaction) => Promise<T>,
  ): Promise<T | null> {
    const tenantId = getTenantIdOrDefault();

    return await this.dataSource.transaction(async (manager) => {
      const document = await manager.getRepository(DocumentEntity).findOne({
        where: { id: documentId, tenantId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!document) {
        return null;
      }

      const parties = manager.getRepository(DocumentPartyEntity);
      const fields = manager.getRepository(DocumentFieldEntity);
      const tx: DocumentSigningTransaction = {
        document,
        lockParty: async (partyId) =>
          await parties.findOne({ where: { id: partyId, documentId, tenantId }, lock: { mode: 'pessimistic_write' } }),
        listParties: async () =>
          await parties.find({ where: { documentId, tenantId }, order: { signingOrder: 'ASC', createdAt: 'ASC' } }),
        listFields: async () => await fields.find({ where: { documentId, tenantId }, order: { fieldKey: 'ASC' } }),
        saveDocument: async (entity) => await manager.getRepository(DocumentEntity).save(entity),
        saveParty: async (entity) => await parties.save(entity),
        saveFields: async (entities) => {
          if (entities.length > 0) {
            await fields.save(entities);
          }
        },
        insertSignature: async (row) => {
          const repository = manager.getRepository(DocumentSignatureEntity);

          return await repository.save(repository.create({ ...row, tenantId, documentId }));
        },
        appendEvent: async (input) => {
          await this.events.append(input, manager);
        },
        clearAccess: async () => await this.clearAccess(documentId, manager),
      };

      return await work(tx);
    });
  }
}
