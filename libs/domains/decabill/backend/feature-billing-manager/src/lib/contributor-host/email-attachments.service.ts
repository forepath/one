import type { EmailAttachmentRef, EmailAttachments } from '@forepath/notification-delivery-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { BillingEmailAttachmentResolver } from '../email/billing-email-attachment.resolver';

/** Reads the documents that emails carry. */
@Injectable()
export class EmailAttachmentsService implements EmailAttachments {
  constructor(private readonly moduleRef: ModuleRef) {}

  /** The resolver is taken when needed: it belongs to the billing module, which itself needs the areas to start. */
  async resolve(refs: EmailAttachmentRef[]): Promise<{ filename: string; content: Uint8Array }[]> {
    return await this.moduleRef.get(BillingEmailAttachmentResolver, { strict: false }).resolve(refs);
  }
}
