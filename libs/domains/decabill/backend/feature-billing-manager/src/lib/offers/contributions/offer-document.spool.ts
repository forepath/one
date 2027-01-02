import {
  endWhenMissing,
  readSpoolId,
  readSpoolText,
  type SpooledJob,
  type SpoolKindHandler,
  type SpoolRunResult,
  toSpoolFileName,
} from '@decabill/output-api';
import { Injectable } from '@nestjs/common';

import { OffersAdminService } from '../services/offers-admin.service';

/** Prints an offer or its order confirmation. */
@Injectable()
export class OfferDocumentSpool implements SpoolKindHandler<Buffer> {
  constructor(private readonly offers: OffersAdminService) {}

  async run(job: SpooledJob): Promise<SpoolRunResult<Buffer>> {
    const offerId = readSpoolId(job, 'offerId');
    const isConfirmation = readSpoolText(job, 'document', ['offer', 'confirmation']) === 'confirmation';
    const { buffer, filename } = await endWhenMissing(
      isConfirmation ? this.offers.readConfirmationPdf(offerId) : this.offers.readPdf(offerId),
    );

    return { output: { content: buffer, fileName: toSpoolFileName(filename), contentType: 'application/pdf' } };
  }
}
