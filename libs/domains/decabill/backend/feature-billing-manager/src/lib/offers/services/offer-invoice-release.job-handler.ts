import { Injectable, Logger } from '@nestjs/common';

import { OfferInvoiceReleaseService } from './offer-invoice-release.service';

/** `offer-invoice-release`: issues draft invoices held for accepted offers once their release date has come. */
@Injectable()
export class OfferInvoiceReleaseJobHandler {
  private readonly logger = new Logger(OfferInvoiceReleaseJobHandler.name);

  constructor(private readonly offerInvoiceReleaseService: OfferInvoiceReleaseService) {}

  async findDueInvoiceIds(): Promise<string[]> {
    return await this.offerInvoiceReleaseService.findDueInvoiceIds(new Date());
  }

  async processInvoice(invoiceId: string): Promise<void> {
    try {
      if (await this.offerInvoiceReleaseService.releaseIfDue(invoiceId)) {
        this.logger.log(`Issued held offer invoice ${invoiceId}`);
      }
    } catch (error) {
      this.logger.error(`Failed to issue held offer invoice ${invoiceId}: ${(error as Error).message}`);
      throw error;
    }
  }
}
