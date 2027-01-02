import {
  CUSTOMER_EMAILS,
  type CustomerEmailsApi,
  type EmailAttachment,
  type PartyEmail,
} from '@decabill/notifications-api';
import type { OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Inject, Injectable } from '@nestjs/common';

import { DOCUMENTS_EMAIL_ROUTING } from './documents-emails.constants';
import type { DocumentEmailInput } from './documents-emails.types';

type RoutedDocumentEvent = Exclude<keyof typeof DOCUMENTS_EMAIL_ROUTING, 'document.signing_code'>;

const MINUTE_MS = 60_000;
const documentContext = ({
  number,
  title,
}: DocumentEmailInput['document']): { documentNumber: string; documentTitle: string } => ({
  documentNumber: number,
  documentTitle: title,
});

/**
 * Customers get these emails at the address of their route, everybody else at the own address. All answers are `false`
 * when no email was queued.
 */
@Injectable()
export class DocumentsEmailsService {
  constructor(@Inject(CUSTOMER_EMAILS) private readonly emails: CustomerEmailsApi<OutputLanguage>) {}

  /** People without an account get their personal link, others a link into the console. */
  async publishDocumentSignatureRequest(
    input: DocumentEmailInput & {
      signingUrl: string;
      personalLink: boolean;
      reminder?: boolean;
      senderName: string;
    },
  ): Promise<boolean> {
    const message = input.document.message?.trim();

    return await this.send(
      input.reminder ? 'document.signature_reminder' : 'document.signature_requested',
      input.reminder ? 'document-signature-reminder' : 'document-signature-requested',
      input,
      ({ date }) => {
        const expiresAtLabel = date(input.document.expiresAt);

        return {
          senderName: input.senderName,
          signingUrl: input.signingUrl,
          ...(input.personalLink ? { personalLink: true } : {}),
          ...(message ? { message } : {}),
          ...(expiresAtLabel ? { expiresAtLabel } : {}),
        };
      },
    );
  }

  /** The code checks who signs, so it always goes to the own address. */
  async publishDocumentSigningCode(input: DocumentEmailInput & { code: string; expiresAt: Date }): Promise<boolean> {
    const to = input.party.email?.trim();

    if (!to) return false;

    await this.emails.sendTo({
      eventType: 'document.signing_code',
      to,
      language: input.document.language,
      templateKey: 'document-signing-code',
      context: () => ({
        ...documentContext(input.document),
        code: input.code,
        minutes: Math.max(1, Math.round((input.expiresAt.getTime() - Date.now()) / MINUTE_MS)),
      }),
    });

    return true;
  }

  /** The signed PDF. */
  async publishDocumentCompleted(
    input: DocumentEmailInput & { pdfStorageKey: string; documentIdShort?: string | null; verifyUrl?: string | null },
  ): Promise<boolean> {
    const { document, pdfStorageKey, documentIdShort, verifyUrl } = input;

    return await this.send(
      'document.completed',
      'document-completed',
      input,
      () => (documentIdShort && verifyUrl ? { documentId: documentIdShort, verifyUrl } : {}),
      [{ storageKey: pdfStorageKey, filename: `${document.number}-signed.pdf` }],
    );
  }

  async publishDocumentClosed(
    kind: 'declined' | 'voided' | 'expired',
    input: DocumentEmailInput & { reason?: string | null },
  ): Promise<boolean> {
    const reason = input.reason?.trim();

    return await this.send(`document.${kind}`, `document-${kind}`, input, () => (reason ? { reason } : {}));
  }

  private async send(
    eventType: RoutedDocumentEvent,
    templateKey: string,
    { document, party }: DocumentEmailInput,
    context: PartyEmail<OutputLanguage>['context'],
    attachments?: EmailAttachment[],
  ): Promise<boolean> {
    return await this.emails.sendToParty({
      eventType,
      party,
      routing: DOCUMENTS_EMAIL_ROUTING[eventType],
      language: document.language,
      templateKey,
      context: (format) => ({ ...documentContext(document), ...context(format) }),
      ...(attachments ? { attachments } : {}),
      correlationId: party.id,
    });
  }
}
