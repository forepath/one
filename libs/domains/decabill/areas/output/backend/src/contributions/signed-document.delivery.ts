import { type DocumentRecord, DOCUMENTS_API, type DocumentsApi, DocumentStatus } from '@decabill/documents-api';
import {
  assertDeliveryClaim,
  type DeliverableDocumentSource,
  type DocumentDeliveryChannel,
  type DocumentRecipient,
  type DocumentSent,
  type LetterContent,
  type LetterCover,
  type OpenedDocument,
  permanentSpoolError,
} from '@decabill/output-api';
import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { FileStorageScope, FileStorageService } from '@forepath/shared/backend/util-file-storage';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

/** Sends the signed PDF of a completed document to its customer. */
@Injectable()
export class SignedDocumentDelivery implements DeliverableDocumentSource<Buffer> {
  constructor(
    @Inject(DOCUMENTS_API) private readonly documents: DocumentsApi,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    private readonly fileStorage: FileStorageService,
  ) {}

  async getSendable(id: string, isRetry = false): Promise<DocumentRecipient> {
    const document = await this.documents.findById(id);

    if (!document) {
      throw isRetry
        ? new BadRequestException('The document no longer exists')
        : new NotFoundException('Document not found');
    }

    const { status, finalStorageKey, deliveredAt, customerUserId, number } = document;

    if (status !== DocumentStatus.COMPLETED || !finalStorageKey) {
      throw new BadRequestException('Only completed documents can be sent');
    }

    if (deliveredAt) throw new BadRequestException('Signed document has already been sent');

    if (!customerUserId) throw new BadRequestException('The document has no customer to send it to');

    return { userId: customerUserId, number };
  }

  async claim(id: string, at: Date, channel: DocumentDeliveryChannel): Promise<boolean> {
    return await this.documents.claimDelivery(id, at, channel);
  }

  async release(id: string, at: Date): Promise<boolean> {
    return await this.documents.releaseDelivery(id, at);
  }

  async open(id: string, claimedAt: Date | null): Promise<OpenedDocument<Buffer>> {
    const document = await this.documents.findById(id);

    if (!document) throw permanentSpoolError('The document no longer exists');

    assertDeliveryClaim(document.deliveredAt, claimedAt);

    const { status, finalStorageKey, customerUserId, number } = document;

    if (status !== DocumentStatus.COMPLETED || !finalStorageKey || !customerUserId) {
      throw permanentSpoolError('Only completed documents of a customer are sent');
    }

    return {
      userId: customerUserId,
      number,
      sendEmail: async () => await this.documents.sendFinalCopy(id),
      readLetter: async () => await this.readLetter(document, finalStorageKey),
      recordSent: async (sent) => await this.recordSent(document, sent),
    };
  }

  async getLetterCover(id: string): Promise<LetterCover> {
    const document = await this.documents.findById(id);

    return { customerReference: null, language: document?.language ?? null };
  }

  private async readLetter(
    { number, completedAt }: DocumentRecord,
    storageKey: string,
  ): Promise<LetterContent<Buffer>> {
    return {
      documentNumber: number,
      documentDate: completedAt ?? null,
      pdfs: [await this.fileStorage.readFile(FileStorageScope.documentsSigned, storageKey)],
    };
  }

  private async recordSent(
    { id, number, customerUserId }: DocumentRecord,
    { channel, spoolJobId, supplementary, adminUserId }: DocumentSent,
  ): Promise<void> {
    const isLetter = channel === 'letter';

    // The document is sent, whether others hear of it or not
    void this.documents.publishDelivered(id, channel).catch(() => undefined);
    await this.documents.recordDelivery(id, { channel, spoolJobId, supplementary, actorUserId: adminUserId });
    await this.auditLog.log({
      process: `document.send${isLetter ? '_letter' : ''}`,
      level: 'info',
      message: `Sent signed document ${number} to the customer${isLetter ? ' as a letter' : ''}`,
      userId: customerUserId ?? undefined,
      correlationId: id,
      context: { adminUserId, documentId: id, number },
    });
  }
}
