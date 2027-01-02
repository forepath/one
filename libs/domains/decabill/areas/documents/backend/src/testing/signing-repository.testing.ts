import { DocumentEventType } from '@decabill/documents-api';

import type { DocumentFieldEntity } from '../entities/document-field.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentSignatureEntity } from '../entities/document-signature.entity';
import type { DocumentEntity } from '../entities/document.entity';
import type { DocumentSigningTransaction } from '../types/document-signing-transaction.types';

import { clone, required } from './signing-rows.testing';

/** In-memory signing repository: copies on read / write, rollback on failed transactions, unique evidence per party. */
export class FakeSigningRepository {
  documents: DocumentEntity[] = [];
  parties: DocumentPartyEntity[] = [];
  fields: DocumentFieldEntity[] = [];
  signatures: DocumentSignatureEntity[] = [];
  events: Array<{ type: DocumentEventType; partyId?: string | null; details?: Record<string, unknown> | null }> = [];

  findDocument = jest.fn(async (id: string) => clone(this.documents.find((d) => d.id === id) ?? null));
  findParty = jest.fn(async (documentId: string, id: string) =>
    clone(this.parties.find((p) => p.id === id && p.documentId === documentId) ?? null),
  );
  findPartyByTokenHash = jest.fn(async (hash: string) =>
    clone(this.parties.find((p) => p.accessTokenHash === hash) ?? null),
  );
  listParties = jest.fn(async (documentId: string) => clone(this.parties.filter((p) => p.documentId === documentId)));
  listFields = jest.fn(async (documentId: string) => clone(this.fields.filter((f) => f.documentId === documentId)));
  updateParty = jest.fn(async (id: string, patch: Partial<DocumentPartyEntity>) => {
    Object.assign(required(this.parties.find((p) => p.id === id)), clone(patch));
  });
  registerFailedCodeAttempt = jest.fn(async (id: string, max: number) => {
    const party = required(this.parties.find((p) => p.id === id));

    party.otpFailedAttempts = (party.otpFailedAttempts ?? 0) + 1;

    if (party.otpFailedAttempts >= max) {
      party.otpCode = null;
      party.otpExpiresAt = null;
    }

    return party.otpFailedAttempts;
  });
  clearAccess = jest.fn(async (documentId: string) => {
    for (const party of this.parties.filter((p) => p.documentId === documentId)) {
      Object.assign(party, {
        accessTokenHash: null,
        accessTokenExpiresAt: null,
        otpCode: null,
        otpExpiresAt: null,
        otpFailedAttempts: 0,
        confirmationTokenHash: null,
        confirmationExpiresAt: null,
        confirmationMethod: null,
      });
    }
  });
  clearPartyAccess = jest.fn(async (id: string) => {
    Object.assign(required(this.parties.find((p) => p.id === id)), {
      accessTokenHash: null,
      confirmationTokenHash: null,
    });
  });
  appendEvent = jest.fn(async (input: { type: DocumentEventType; partyId?: string | null }) => {
    this.events.push(input);
  });
  listDueReminderIds = jest.fn(async () => this.documents.map((d) => d.id));
  listExpiredIds = jest.fn(async () => this.documents.map((d) => d.id));

  /** The database locks the document, so the second transaction waits for the first one. */
  inDocumentTransaction = jest.fn(<T>(documentId: string, work: (tx: DocumentSigningTransaction) => Promise<T>) => {
    const result = this.lastTransaction.then(() => this.runTransaction(documentId, work));

    this.lastTransaction = result.catch(() => undefined);

    return result;
  });

  private lastTransaction: Promise<unknown> = Promise.resolve();

  private async runTransaction<T>(
    documentId: string,
    work: (tx: DocumentSigningTransaction) => Promise<T>,
  ): Promise<T | null> {
    const snapshot = clone({
      documents: this.documents,
      parties: this.parties,
      fields: this.fields,
      signatures: this.signatures,
      events: this.events,
    });
    const document = clone(this.documents.find((d) => d.id === documentId) ?? null);

    if (!document) {
      return null;
    }

    const replace = <E extends { id: string }>(list: E[], entity: E): void => {
      const index = list.findIndex((entry) => entry.id === entity.id);

      list[index] = clone(entity);
    };
    const tx: DocumentSigningTransaction = {
      document,
      lockParty: async (id) => clone(this.parties.find((p) => p.id === id && p.documentId === documentId) ?? null),
      listParties: async () => clone(this.parties.filter((p) => p.documentId === documentId)),
      listFields: async () => clone(this.fields.filter((f) => f.documentId === documentId)),
      saveDocument: async (entity) => {
        replace(this.documents, entity);

        return entity;
      },
      saveParty: async (entity) => {
        replace(this.parties, entity);

        return entity;
      },
      saveFields: async (entities) => entities.forEach((entity) => replace(this.fields, entity)),
      insertSignature: async (row) => {
        if (this.signatures.some((s) => s.partyId === row.partyId)) {
          throw new Error('duplicate key value violates unique constraint "uq_billing_document_signatures_party"');
        }

        const entity = { ...row, id: `sig-${this.signatures.length + 1}`, documentId } as DocumentSignatureEntity;

        this.signatures.push(clone(entity));

        return entity;
      },
      appendEvent: async (input) => {
        this.events.push(input);
      },
      clearAccess: async () => this.clearAccess(documentId),
    };

    try {
      return await work(tx);
    } catch (error) {
      Object.assign(this, snapshot);
      throw error;
    }
  }
}
