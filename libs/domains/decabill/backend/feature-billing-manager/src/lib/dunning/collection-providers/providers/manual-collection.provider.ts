import { Injectable } from '@nestjs/common';

import { BillingEmailPublisher } from '../../../email/billing-email.publisher';
import { MANUAL_COLLECTION_PROVIDER } from '../../constants/collection.constants';
import { DunningConfigService } from '../../services/dunning-config.service';
import type {
  CollectionCaseSubmission,
  CollectionProvider,
  CollectionSubmissionResult,
} from '../collection-provider.interface';
import { CollectionProviderError } from '../collection-provider.interface';

/**
 * Built-in provider for any agency: the case file (PDF + JSON) is stored for download and, when the tenant set
 * `COLLECTION_AGENCY_EMAIL`, emailed to the agency. Payouts and outcomes are recorded by admins.
 */
@Injectable()
export class ManualCollectionProvider implements CollectionProvider {
  constructor(
    private readonly config: DunningConfigService,
    private readonly emailPublisher: BillingEmailPublisher,
  ) {}

  getType(): string {
    return MANUAL_COLLECTION_PROVIDER;
  }

  getDisplayName(): string {
    return this.config.getCollectionConfig().agencyName ?? 'Manual handover';
  }

  isConfigured(): boolean {
    return true;
  }

  async submitCase(submission: CollectionCaseSubmission): Promise<CollectionSubmissionResult> {
    const { agencyName, agencyEmail } = this.config.getCollectionConfig();

    if (!agencyEmail) {
      return { externalId: null, agencyName, sentTo: null };
    }

    const queued = await this.emailPublisher.publishCollectionCaseFile({
      to: agencyEmail,
      agencyName,
      caseNumber: submission.caseNumber,
      invoiceNumber: submission.data.invoice.number,
      claimTotal: submission.data.claimTotal,
      currency: submission.data.currency,
      pdfStorageKey: submission.caseFile.pdfStorageKey,
      jsonStorageKey: submission.caseFile.jsonStorageKey,
      correlationId: submission.idempotencyKey,
    });

    if (!queued) {
      throw new CollectionProviderError('The case file could not be emailed to the agency', true);
    }

    return { externalId: null, agencyName, sentTo: agencyEmail };
  }
}
