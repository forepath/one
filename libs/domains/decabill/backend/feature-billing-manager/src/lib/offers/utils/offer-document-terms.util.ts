import {
  type DocumentTermsApi,
  type DocumentTermsColumns,
  documentTermsLayerFromFields,
  mapDocumentTermsToResponse,
  mapEffectiveDocumentTermsToResponse,
  toDeliveryTermsColumns,
} from '@decabill/documents-api';

import type { DocumentTermsInputDto, EffectiveDocumentTermsResponseDto } from '../../dto/document-terms.dto';
import type { OfferEntity } from '../entities/offer.entity';

/** Draft-offer overrides from the admin editor (null = global default). Throws 400 on invalid combinations. */
export function buildOfferDraftDocumentTerms(
  dto: DocumentTermsInputDto,
  documentTerms: DocumentTermsApi,
): DocumentTermsColumns {
  return {
    paymentDueDays: documentTerms.normalizePaymentDueDays(dto.paymentDueDays),
    ...toDeliveryTermsColumns(documentTerms.normalizeDeliveryTerms(dto)),
  };
}

/** Stored + effective terms for the admin offer detail response. */
export function mapAdminOfferDocumentTerms(
  offer: Pick<OfferEntity, 'paymentDueDays' | 'deliveryTermsCode' | 'deliveryTermsPlace' | 'deliveryTermsText'>,
  documentTerms: DocumentTermsApi,
): ReturnType<typeof mapDocumentTermsToResponse> & { effectiveDocumentTerms: EffectiveDocumentTermsResponseDto } {
  return {
    ...mapDocumentTermsToResponse(offer),
    effectiveDocumentTerms: mapEffectiveDocumentTermsToResponse(
      documentTerms.resolve(documentTermsLayerFromFields(offer)),
    ),
  };
}
