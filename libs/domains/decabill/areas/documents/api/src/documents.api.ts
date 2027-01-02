import type { DocumentStatus } from './constants/documents.constants';
import type { ReferenceDocumentOwner } from './constants/reference-documents.constants';
import type {
  DeliveryTerms,
  DeliveryTermsInput,
  DocumentTermsLayer,
  ResolvedDocumentTerms,
} from './types/document-terms.types';
import type {
  ReferenceDocument,
  ReferenceDocumentAccess,
  ReferenceDocumentDownload,
  ReferenceDocumentUpload,
} from './types/reference-documents.types';

/** What others need of a document to deliver it. */
export interface DocumentRecord {
  readonly id: string;
  readonly number: string;
  readonly title: string;
  readonly status: DocumentStatus;
  readonly language: string;
  readonly customerUserId?: string | null;
  /** Both PDFs are in the storage area `documentsSigned`. */
  readonly contentStorageKey?: string | null;
  readonly finalStorageKey?: string | null;
  readonly completedAt?: Date | null;
  readonly deliveredAt?: Date | null;
}

/** Documents that people sign. All answers are for the current tenant. */
export interface DocumentsApi {
  findById(id: string): Promise<DocumentRecord | null>;
  /** Whether the file is the signed PDF of a document, so that it may be attached to an email. */
  isFinalFile(storageKey: string): Promise<boolean>;
  /** Marks a completed document as sent. `false` when somebody else was faster. */
  claimDelivery(id: string, at: Date, channel: string): Promise<boolean>;
  /** Takes the mark back, but only the one from `at`. */
  releaseDelivery(id: string, at: Date): Promise<boolean>;
  /** Emails the signed PDF to the customer. `false` when there is no address. */
  sendFinalCopy(id: string): Promise<boolean>;
  /** Writes the delivery into the history of the document. */
  recordDelivery(
    id: string,
    delivery: { channel: string; spoolJobId: string; supplementary: boolean; actorUserId?: string | null },
  ): Promise<void>;
  /** Sends the event that the document was delivered. */
  publishDelivered(id: string, channel: string): Promise<void>;
}

/** Files that belong to references and to invoices of suppliers. On the server `Content` is `Buffer`. */
export interface ReferenceDocumentsApi<Content extends Uint8Array = Uint8Array, Manager = unknown> {
  listByOwner(
    ownerType: ReferenceDocumentOwner,
    ownerId: string,
    access: ReferenceDocumentAccess,
  ): Promise<ReferenceDocument<Date>[]>;
  /** Without a look at the owners. Nothing is marked as deletable. */
  listByOwners(ownerType: ReferenceDocumentOwner, ownerIds: readonly string[]): Promise<ReferenceDocument<Date>[]>;
  upload(
    ownerType: ReferenceDocumentOwner,
    ownerId: string,
    file: ReferenceDocumentUpload<Content> | undefined,
    access: ReferenceDocumentAccess,
    caption?: string | null,
  ): Promise<ReferenceDocument<Date>>;
  download(
    documentId: string,
    access: ReferenceDocumentAccess,
    ownerType?: ReferenceDocumentOwner,
  ): Promise<ReferenceDocumentDownload<Content>>;
  delete(documentId: string, access: ReferenceDocumentAccess, ownerType?: ReferenceDocumentOwner): Promise<void>;
  /** When the owner is deleted. The stored files stay in the register. */
  deleteByOwner(ownerType: ReferenceDocumentOwner, ownerId: string, manager?: Manager): Promise<void>;
}

/**
 * Terms of payment and delivery of offers, orders, invoices and plans. Every layer may leave a value to the next one:
 * the document, then its plan, then the default of the tenant. Mapping from and to columns is in the utils.
 */
export interface DocumentTermsApi {
  /** Default of the tenant. */
  getDefaults(): ResolvedDocumentTerms;
  /** The same with the text for this language. */
  getDefaultsFor(language: 'en' | 'de'): ResolvedDocumentTerms;
  /** The first layer with a value counts, separately for payment and delivery. */
  resolve(...layers: (DocumentTermsLayer | null | undefined)[]): ResolvedDocumentTerms;
  resolveFor(language: 'en' | 'de', ...layers: (DocumentTermsLayer | null | undefined)[]): ResolvedDocumentTerms;
  /** Checks what somebody entered for a plan or a document. Refuses the request (400) when it does not fit. */
  normalizeDeliveryTerms(input: DeliveryTermsInput): DeliveryTerms | null;
  normalizePaymentDueDays(value: number | null | undefined): number | null;
  /** Sentences for documents, English when no language is given. Nothing without terms. */
  formatPaymentTerms(paymentDueDays: number | null | undefined, language?: 'en' | 'de'): string | undefined;
  formatDeliveryTerms(terms: DeliveryTerms | null | undefined, language?: 'en' | 'de'): string | undefined;
}
