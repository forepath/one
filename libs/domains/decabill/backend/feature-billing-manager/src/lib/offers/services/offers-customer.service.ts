import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';

import { mapEffectiveDocumentTermsToResponse } from '../../dto/document-terms.dto';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { BillingDocumentTermsConfigService } from '../../services/billing-document-terms-config.service';
import { toCustomerReferencesPayload } from '../../utils/customer-reference.utils';
import { documentTermsLayerFromFields } from '../../utils/document-terms.utils';
import { OfferStatus } from '../constants/offer-status.constants';
import type {
  AcceptOfferDto,
  CustomerOfferDetailResponseDto,
  CustomerOfferListItemDto,
  OffersSummaryResponseDto,
  PaginatedCustomerOffersResponseDto,
} from '../dto/offer.dto';
import { OfferLineItemsRepository } from '../repositories/offer-line-items.repository';
import { OffersRepository } from '../repositories/offers.repository';
import { mapOfferLineItemToResponse } from '../utils/map-offer-line-items.util';

import { OfferArchiveService } from './offer-archive.service';
import { OfferConfirmationService } from './offer-confirmation.service';
import { OfferInvoicingConfigService } from './offer-invoicing-config.service';
import { OfferResponseService } from './offer-response.service';

@Injectable()
export class OffersCustomerService {
  constructor(
    private readonly offersRepository: OffersRepository,
    private readonly offerLineItemsRepository: OfferLineItemsRepository,
    private readonly offerArchiveService: OfferArchiveService,
    private readonly documentTermsConfig: BillingDocumentTermsConfigService,
    private readonly offerResponseService: OfferResponseService,
    private readonly offerConfirmationService: OfferConfirmationService,
    private readonly offerInvoicingConfig: OfferInvoicingConfigService,
    @Optional() private readonly customerProfilesRepository?: CustomerProfilesRepository,
  ) {}

  async getSummary(userId: string): Promise<OffersSummaryResponseDto> {
    const [pendingCount, acceptedCount, historyCount] = await Promise.all([
      this.offersRepository.countPendingForUser(userId),
      this.offersRepository.countByUserAndStatus(userId, [OfferStatus.ACCEPTED]),
      this.offersRepository.countByUserAndStatus(userId, [
        OfferStatus.ACCEPTED,
        OfferStatus.DECLINED,
        OfferStatus.EXPIRED,
      ]),
    ]);

    return {
      pendingCount,
      actionRequiredCount: pendingCount,
      acceptedCount,
      historyCount,
    };
  }

  /** One page of the caller's pending offers (only `userId`'s own offers). */
  async listPending(
    userId: string,
    limit: number,
    offset: number,
    search?: string,
  ): Promise<PaginatedCustomerOffersResponseDto> {
    const { items, total } = await this.offersRepository.findPendingByUserId(userId, { limit, offset, search });

    return { items: items.map((item) => this.mapListItem(item)), total, limit, offset };
  }

  /** One page of the caller's offer history (only `userId`'s own offers). */
  async listHistory(
    userId: string,
    limit: number,
    offset: number,
    search?: string,
  ): Promise<PaginatedCustomerOffersResponseDto> {
    const { items, total } = await this.offersRepository.findHistoryByUserId(userId, { limit, offset, search });

    return { items: items.map((item) => this.mapListItem(item)), total, limit, offset };
  }

  async getDetail(userId: string, offerId: string): Promise<CustomerOfferDetailResponseDto> {
    const offer = await this.assertCustomerOffer(userId, offerId);
    const lines = await this.offerLineItemsRepository.findByOfferId(offerId);

    return {
      ...this.mapListItem(offer),
      subtotalNet: Number(offer.subtotalNet),
      taxTotal: Number(offer.taxTotal),
      billToOpenPositions: offer.billToOpenPositions,
      lineItems: lines.map((line) => mapOfferLineItemToResponse(line)),
      ...mapEffectiveDocumentTermsToResponse(this.documentTermsConfig.resolve(documentTermsLayerFromFields(offer))),
      note: offer.note ?? null,
      invoicing: this.offerInvoicingConfig.resolve(offer),
      // The customer's profile can require an order reference on every order.
      customerReferenceRequired:
        offer.customerReferenceRequired || (await this.orderReferenceRequiredByProfile(userId)),
    };
  }

  async readPdf(userId: string, offerId: string): Promise<{ buffer: Buffer; filename: string }> {
    const offer = await this.assertCustomerOffer(userId, offerId);
    const buffer = await this.offerArchiveService.getPdfBuffer(offer);

    return {
      buffer,
      filename: `${offer.offerNumber ?? offer.id}.pdf`,
    };
  }

  /** Order confirmation of the caller's own accepted offer. */
  async readConfirmationPdf(userId: string, offerId: string): Promise<{ buffer: Buffer; filename: string }> {
    const offer = await this.assertCustomerOffer(userId, offerId);

    if (offer.status !== OfferStatus.ACCEPTED) {
      throw new NotFoundException('Order confirmation not found');
    }

    return await this.offerConfirmationService.getPdfBuffer(offer);
  }

  async accept(userId: string, offerId: string, dto?: AcceptOfferDto): Promise<CustomerOfferDetailResponseDto> {
    const offer = await this.assertCustomerOffer(userId, offerId, [OfferStatus.ARCHIVED]);

    await this.offerResponseService.accept(
      offer,
      { kind: 'customer' },
      { customerReferences: dto?.customerReferences, cloudAccountSelections: dto?.cloudAccountSelections },
    );

    return await this.getDetail(userId, offerId);
  }

  async decline(userId: string, offerId: string): Promise<CustomerOfferDetailResponseDto> {
    const offer = await this.assertCustomerOffer(userId, offerId, [OfferStatus.ARCHIVED]);

    await this.offerResponseService.decline(offer, { kind: 'customer' });

    return await this.getDetail(userId, offerId);
  }

  private async assertCustomerOffer(userId: string, offerId: string, allowedStatuses?: OfferStatus[]) {
    const offer = await this.offersRepository.findByIdOrThrow(offerId);

    if (offer.userId !== userId) {
      throw new ForbiddenException('Offer not found');
    }

    if (!this.isCustomerVisibleStatus(offer.status)) {
      throw new NotFoundException('Offer not found');
    }

    if (allowedStatuses && !allowedStatuses.includes(offer.status)) {
      throw new BadRequestException('Offer cannot be modified in its current status');
    }

    return offer;
  }

  private isCustomerVisibleStatus(status: OfferStatus): boolean {
    return [OfferStatus.ARCHIVED, OfferStatus.ACCEPTED, OfferStatus.DECLINED, OfferStatus.EXPIRED].includes(status);
  }

  private mapListItem(offer: Awaited<ReturnType<OffersRepository['findByIdOrThrow']>>): CustomerOfferListItemDto {
    return {
      id: offer.id,
      offerNumber: offer.offerNumber ?? null,
      status: offer.status,
      currency: offer.currency,
      totalGross: Number(offer.totalGross),
      expiresAt: offer.expiresAt?.toISOString() ?? null,
      archivedAt: offer.archivedAt?.toISOString() ?? null,
      acceptedAt: offer.acceptedAt?.toISOString() ?? null,
      declinedAt: offer.declinedAt?.toISOString() ?? null,
      confirmationNumber: offer.status === OfferStatus.ACCEPTED ? (offer.confirmationNumber ?? null) : null,
      canDownloadConfirmation: offer.status === OfferStatus.ACCEPTED,
      customerReferences: toCustomerReferencesPayload(offer),
      customerReferenceRequired: offer.customerReferenceRequired ?? false,
    };
  }

  private async orderReferenceRequiredByProfile(userId: string): Promise<boolean> {
    return (await this.customerProfilesRepository?.findByUserId(userId))?.orderReferenceRequired ?? false;
  }
}
