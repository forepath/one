import {
  COLLECTION_EMAILS,
  COLLECTION_SETTINGS,
  type CollectionEmailsApi,
  type CollectionSettingsApi,
  type CollectionCaseSubmission,
  type CollectionProvider,
  CollectionProviderError,
  type CollectionSubmissionResult,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { MANUAL_COLLECTION_TYPE } from '../constants/manual-collection.constants';

/**
 * For any agency: the case file (PDF + JSON) is stored for download and, when the tenant set
 * `COLLECTION_AGENCY_EMAIL`, emailed to the agency. Payouts and outcomes are recorded by admins.
 */
@Injectable()
export class ManualCollection implements CollectionProvider {
  constructor(
    @Inject(COLLECTION_SETTINGS) private readonly config: CollectionSettingsApi,
    @Inject(COLLECTION_EMAILS) private readonly emails: CollectionEmailsApi,
  ) {}

  getType(): string {
    return MANUAL_COLLECTION_TYPE;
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

    const queued = await this.emails.publishCollectionCaseFile({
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
