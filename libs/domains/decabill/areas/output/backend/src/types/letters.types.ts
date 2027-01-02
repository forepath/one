import type { DeliverableDocumentType, LetterContent } from '@decabill/output-api';
import type { IssuerProfile } from '@decabill/platform-api';
import type { PostalAddressPosition, PostalLetterRecipient } from '@forepath/decabill/backend/util-contributor-host';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';

export interface PostalLetterRequest extends LetterContent<Buffer> {
  documentType: DeliverableDocumentType;
  documentId: string;
  userId: string;
  /** The date of sending in the document. For letters in addition to an email it only names the letter. */
  claimedAt: Date;
  adminUserId: string | null;
  supplementary: boolean;
}

export interface LetterPdfRequest extends LetterContent<Buffer> {
  recipient: PostalLetterRecipient;
  issuer: IssuerProfile;
  documentType: DeliverableDocumentType;
  /** Language of the document. The cover page is written in it. */
  language: OutputLanguage;
  customerReference: string | null;
  addressPosition: PostalAddressPosition;
  coverPage: boolean;
  /** Printed on both sides. Every part starts on a new sheet. */
  duplex: boolean;
  /** Line with the sender above the address. Not needed when the postal service prints the sender. */
  returnAddress: boolean;
}

export interface LetterPdf {
  pdf: Buffer;
  pageCount: number;
}

export type PostalWebhookResult = 'processed' | 'ignored';
