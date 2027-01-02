import type { ExtensionClass } from '@forepath/shared/shared/util-contributor-contract';

import type { DeliverableDocumentType, DocumentDeliveryChannel } from '../constants/document-delivery.constants';

import type { SpooledDeliveryChannel } from './spool-jobs.types';

export interface DocumentRecipient {
  readonly userId: string;
  readonly number: string;
}

/** What is printed. On the server `Content` is `Buffer`. */
export interface LetterContent<Content extends Uint8Array = Uint8Array> {
  readonly documentNumber: string;
  readonly documentDate: Date | null;
  /** The document first, then everything that goes with it. */
  readonly pdfs: Content[];
}

/** What the cover page of a letter needs of the document. */
export interface LetterCover {
  readonly customerReference: string | null;
  readonly language: string | null;
}

export interface DocumentSent {
  readonly channel: SpooledDeliveryChannel;
  /** The date in the document. For letters in addition to an email, the time of posting. */
  readonly sentAt: Date | string;
  readonly spoolJobId: string;
  readonly supplementary: boolean;
  readonly adminUserId: string | null;
}

/** A document that a job sends now. */
export interface OpenedDocument<Content extends Uint8Array = Uint8Array> extends DocumentRecipient {
  /** `false` when the customer has no address. */
  sendEmail(): Promise<boolean>;
  readLetter(): Promise<LetterContent<Content>>;
  /** Writes the history and tells others. */
  recordSent(sent: DocumentSent): Promise<void>;
}

/** Everything that depends on the kind of document. All answers are for the current tenant. */
export interface DeliverableDocumentSource<Content extends Uint8Array = Uint8Array> {
  /** Refuses (4xx) when the document cannot be sent or has been sent. `isRetry`: for a job that has failed. */
  getSendable(id: string, isRetry?: boolean): Promise<DocumentRecipient>;
  /** Marks the document as sent. `false` when somebody else was faster. */
  claim(id: string, at: Date, channel: DocumentDeliveryChannel): Promise<boolean>;
  /** Takes the mark back, but only the one from `at`. */
  release(id: string, at: Date): Promise<boolean>;
  /**
   * Opens the document for its job. Refuses with `permanentSpoolError` when the mark is no longer the one from
   * `claimedAt`, or when the customer must not get the document any more. `null` only checks the document.
   */
  open(id: string, claimedAt: Date | null): Promise<OpenedDocument<Content>>;
  getLetterCover(id: string): Promise<LetterCover>;
}

export interface DeliverableDocumentKind {
  readonly type: DeliverableDocumentType;
  /** English name for jobs and the audit log. */
  readonly title: string;
  /** Permission that tokens need to send the document. Letters need `letters:admin` as well. */
  readonly scope: string;
  /** Taken from the application when it is needed. Its area provides it. */
  readonly source: ExtensionClass<DeliverableDocumentSource>;
}
