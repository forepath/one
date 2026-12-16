import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';

import { shouldNotify } from '../../dto/document-delivery.dto';
import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { mapOfferToSearchDocument } from '../../search/billing-search-document.mapper';
import { BillingSearchIndexService } from '../../search/billing-search-index.service';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { CustomerProfilesService } from '../../services/customer-profiles.service';
import { CustomerReferencesService } from '../../services/customer-references.service';
import { recordOfferTransition } from '../../utils/billing-metrics.utils';
import {
  type CustomerReferencesPayload,
  customerReferencesFromPayload,
  mergeCustomerReferences,
  toCustomerReferencesPayload,
} from '../../utils/customer-reference.utils';
import { getRequiredTenantId } from '../../utils/tenant-query.utils';
import { OfferStatus } from '../constants/offer-status.constants';
import type { OfferEntity } from '../entities/offer.entity';
import { OffersRepository } from '../repositories/offers.repository';
import { isOfferPastExpiry } from '../utils/offer-capabilities.util';

import { OfferConfirmationService } from './offer-confirmation.service';
import { OfferFulfillmentService } from './offer-fulfillment.service';

/** Who answered the offer: the customer in their account, or an admin recording an answer given outside of it. */
export type OfferResponseActor = { kind: 'customer' } | { kind: 'admin'; adminUserId?: string };

export interface OfferAcceptOptions {
  /** Email the acceptance confirmation with the order confirmation PDF. Default `true`. */
  notifyCustomer?: boolean;
  /** Email the invoices issued right away by the acceptance (held invoices are emailed when issued). Default `true`. */
  notifyInvoices?: boolean;
  /**
   * The customer's references given with the acceptance (purchase order, ...): merged over the offer's own and the
   * profile's standing order reference, then frozen onto the offer (order confirmation, fulfillment, invoices).
   */
  customerReferences?: CustomerReferencesPayload | null;
}

export interface OfferDeclineOptions {
  /** Email the decline confirmation (admin only; a customer declining is not emailed). Default `true`. */
  notifyCustomer?: boolean;
}

const NOT_MODIFIABLE = 'Offer cannot be modified in its current status';

/**
 * Accepting and declining an offer, shared by the customer and the admin path so both apply the same checks
 * (archived, not expired, complete customer profile) and the same fulfillment. Callers resolve the offer
 * tenant-scoped (and, for customers, owner-scoped) first. The status change is an atomic claim, so concurrent
 * answers fulfill an offer exactly once.
 */
@Injectable()
export class OfferResponseService {
  private readonly logger = new Logger(OfferResponseService.name);

  constructor(
    private readonly offersRepository: OffersRepository,
    private readonly customerProfilesService: CustomerProfilesService,
    private readonly offerFulfillmentService: OfferFulfillmentService,
    private readonly offerConfirmationService: OfferConfirmationService,
    private readonly billingEmailPublisher: BillingEmailPublisher,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly billingSearchIndexService: BillingSearchIndexService,
    private readonly auditLog: BillingAuditLogService,
    @Optional() private readonly customerReferencesService?: CustomerReferencesService,
  ) {}

  async accept(offer: OfferEntity, actor: OfferResponseActor, options: OfferAcceptOptions = {}): Promise<OfferEntity> {
    if (offer.status !== OfferStatus.ARCHIVED) {
      throw new BadRequestException(NOT_MODIFIABLE);
    }

    if (isOfferPastExpiry(offer)) {
      throw new BadRequestException('Offer has expired');
    }

    const profile = await this.customerProfilesService.getByUserId(offer.userId);

    if (!this.customerProfilesService.isProfileComplete(profile)) {
      throw new BadRequestException('Customer profile must be complete before accepting offer');
    }

    // Given references first, then the offer's own, then the customer's standing order reference.
    const references = mergeCustomerReferences(customerReferencesFromPayload(options.customerReferences), offer, {
      customerOrderReference: profile?.standingOrderReference ?? null,
    });

    if ((offer.customerReferenceRequired || profile?.orderReferenceRequired) && !references.customerOrderReference) {
      throw new BadRequestException('An order reference (your purchase order number) is required to accept this offer');
    }

    if (
      !(await this.offersRepository.claimResponse(offer.id, {
        status: OfferStatus.ACCEPTED,
        acceptedAt: new Date(),
        acceptedByAdmin: actor.kind === 'admin',
        ...references,
      }))
    ) {
      throw new BadRequestException(NOT_MODIFIABLE);
    }

    try {
      await this.customerReferencesService?.registerSnapshot(offer.userId, references, {
        userId: actor.kind === 'admin' ? actor.adminUserId : offer.userId,
        isAdmin: actor.kind === 'admin',
      });
    } catch (error) {
      // The registry is a convenience: the offer keeps its snapshot either way.
      this.logger.warn(`Registering the references of offer ${offer.id} failed: ${(error as Error).message}`);
    }

    let accepted = await this.offersRepository.findByIdOrThrow(offer.id, true);
    const notifyCustomer = actor.kind === 'customer' || shouldNotify(options.notifyCustomer);
    const notifyInvoices = actor.kind === 'customer' || shouldNotify(options.notifyInvoices);

    await this.auditLog.log({
      process: 'offer.accept',
      level: 'info',
      message: actor.kind === 'admin' ? 'Admin recorded offer acceptance' : 'Customer accepted offer',
      offerId: offer.id,
      userId: offer.userId,
      context: {
        offerNumber: accepted.offerNumber,
        customerReferences: toCustomerReferencesPayload(accepted),
        ...(actor.kind === 'admin'
          ? { adminUserId: actor.adminUserId, recordedByAdmin: true, notifyCustomer, notifyInvoices }
          : {}),
      },
    });

    // The acceptance is binding: the customer gets the order confirmation (and integrations the event) before the
    // fulfillment runs, so a failing line (reported as `offer.line.fulfillment_failed`) cannot suppress them.
    try {
      accepted = await this.offerConfirmationService.issueOnAcceptance(accepted.id, {
        notifyCustomer,
        adminUserId: actor.kind === 'admin' ? actor.adminUserId : undefined,
      });
    } catch (error) {
      // Never blocks the fulfillment: the confirmation can be downloaded (rendered on demand) and sent later.
      this.logger.error(`Order confirmation of offer ${offer.id} failed: ${(error as Error).message}`);
    }

    this.billingNotificationPublisher.publishOffer('offer.accepted', accepted);
    recordOfferTransition(OfferStatus.ACCEPTED);
    this.billingSearchIndexService.scheduleUpsert('offers', mapOfferToSearchDocument(accepted, getRequiredTenantId()));

    await this.offerFulfillmentService.fulfillAcceptedOffer(accepted.id, { skipInvoiceNotification: !notifyInvoices });

    return accepted;
  }

  async decline(
    offer: OfferEntity,
    actor: OfferResponseActor,
    options: OfferDeclineOptions = {},
  ): Promise<OfferEntity> {
    if (offer.status !== OfferStatus.ARCHIVED) {
      throw new BadRequestException(NOT_MODIFIABLE);
    }

    if (
      !(await this.offersRepository.claimResponse(offer.id, { status: OfferStatus.DECLINED, declinedAt: new Date() }))
    ) {
      throw new BadRequestException(NOT_MODIFIABLE);
    }

    const declined = await this.offersRepository.findByIdOrThrow(offer.id, true);
    const emailed =
      actor.kind === 'admin' && shouldNotify(options.notifyCustomer)
        ? await this.billingEmailPublisher.publishOfferDeclinedConfirmation(declined)
        : false;

    await this.auditLog.log({
      process: 'offer.decline',
      level: 'info',
      message: actor.kind === 'admin' ? 'Admin recorded offer decline' : 'Customer declined offer',
      offerId: offer.id,
      userId: offer.userId,
      context: {
        offerNumber: declined.offerNumber,
        ...(actor.kind === 'admin'
          ? { adminUserId: actor.adminUserId, recordedByAdmin: true, customerNotified: emailed }
          : {}),
      },
    });

    this.billingNotificationPublisher.publishOffer('offer.declined', declined);
    recordOfferTransition(OfferStatus.DECLINED);
    this.billingSearchIndexService.scheduleUpsert('offers', mapOfferToSearchDocument(declined, getRequiredTenantId()));

    return declined;
  }
}
