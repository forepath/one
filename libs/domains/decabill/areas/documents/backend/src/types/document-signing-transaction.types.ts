import type { DocumentFieldEntity } from '../entities/document-field.entity';
import type { DocumentPartyEntity } from '../entities/document-party.entity';
import type { DocumentSignatureEntity } from '../entities/document-signature.entity';
import type { DocumentEntity } from '../entities/document.entity';

import type { DocumentEventInput } from './document-events.types';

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
