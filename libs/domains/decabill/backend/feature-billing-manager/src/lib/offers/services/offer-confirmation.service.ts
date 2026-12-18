import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import { DeliverableDocumentType, DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { BillingIssuerConfigService } from '../../services/billing-issuer-config.service';
import { CustomerProfilesService } from '../../services/customer-profiles.service';
import { buildOrderConfirmationDocumentOptions } from '../../services/e-invoice-document-options';
import { PreferredLetterService } from '../../spooler/preferred-letter.service';
import { OfferLineType } from '../constants/offer-line-type.constants';
import type { OfferLineItemEntity } from '../entities/offer-line-item.entity';
import type { OfferEntity } from '../entities/offer.entity';
import { OfferLineItemsRepository } from '../repositories/offer-line-items.repository';
import { OffersRepository } from '../repositories/offers.repository';
import { assertOfferAccepted } from '../utils/offer-capabilities.util';
import { buildOrderConfirmationPdfStorageKey } from '../utils/offer-pdf-storage.util';

import { OfferInvoicingConfigService } from './offer-invoicing-config.service';
import {
  buildOrderConfirmationNumber,
  buildOrderConfirmationPresentation,
  type OrderConfirmationContext,
} from './offer-pdf-presentation.util';
import { OfferPdfService } from './offer-pdf.service';

export interface IssueOrderConfirmationOptions {
  /** Email the confirmation (PDF attached) right away; otherwise it can be sent later. */
  notifyCustomer: boolean;
  adminUserId?: string;
}

/**
 * Order confirmation of an accepted offer (`{offerNumber}-OC`): a PDF with the accepted lines, totals and frozen terms
 * (and the same embedded e-invoice XML as the offer), generated on every acceptance and stored next to the offer PDF.
 * It is emailed with the acceptance confirmation unless suppressed (admin-recorded answers), and can be sent later on
 * either channel through the spooler, like the offer itself.
 */
@Injectable()
export class OfferConfirmationService {
  private readonly logger = new Logger(OfferConfirmationService.name);

  constructor(
    private readonly offersRepository: OffersRepository,
    private readonly offerLineItemsRepository: OfferLineItemsRepository,
    private readonly customerProfilesService: CustomerProfilesService,
    private readonly billingIssuerConfig: BillingIssuerConfigService,
    private readonly offerPdfService: OfferPdfService,
    private readonly offerInvoicingConfig: OfferInvoicingConfigService,
    private readonly billingEmailPublisher: BillingEmailPublisher,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly auditLog: BillingAuditLogService,
    @Optional() private readonly preferredLetter?: PreferredLetterService,
  ) {}

  /**
   * Generates the confirmation of a freshly accepted offer and sends it when asked. Never throws: the acceptance is
   * binding already, so a PDF that cannot be rendered is logged (and rendered on the next download) and the email goes
   * out without it.
   */
  async issueOnAcceptance(offerId: string, options: IssueOrderConfirmationOptions): Promise<OfferEntity> {
    const offer = await this.offersRepository.findByIdOrThrow(offerId, true);
    const confirmationNumber = buildOrderConfirmationNumber(offer);
    let storageKey: string | null = null;

    try {
      storageKey = await this.generate({ ...offer, confirmationNumber } as OfferEntity);
    } catch (error) {
      this.logger.error(`Order confirmation PDF of offer ${offer.id} failed: ${(error as Error).message}`);
      await this.auditLog.log({
        process: 'offer.confirmation.failed',
        level: 'error',
        message: 'Order confirmation PDF could not be generated; it is generated again on download',
        offerId: offer.id,
        userId: offer.userId,
        context: { confirmationNumber, error: (error as Error).message },
      });
    }

    let confirmed = await this.offersRepository.update(offer.id, {
      confirmationNumber,
      ...(storageKey ? { confirmationPdfStorageKey: storageKey } : {}),
    });

    await this.auditLog.log({
      process: 'offer.confirmation.generated',
      level: 'info',
      message: `Order confirmation ${confirmationNumber} generated`,
      offerId: offer.id,
      userId: offer.userId,
      context: {
        adminUserId: options.adminUserId,
        confirmationNumber,
        stored: storageKey !== null,
        notifyCustomer: options.notifyCustomer,
      },
    });

    if (options.notifyCustomer) {
      confirmed = await this.emailOnAcceptance(confirmed, storageKey, options.adminUserId);
    }

    return confirmed;
  }

  /** Accepted, confirmation not sent yet (send / send as letter). */
  assertConfirmationSendable(offer: OfferEntity): void {
    assertOfferAccepted(offer);

    if (offer.confirmationSentAt) {
      throw new BadRequestException('Order confirmation has already been sent');
    }
  }

  /** Stored confirmation of an accepted offer, rendered and stored first when missing or unreadable. */
  async getStoredPdfKey(offer: OfferEntity): Promise<string> {
    assertOfferAccepted(offer);

    if (offer.confirmationPdfStorageKey && process.env.BILLING_SKIP_FILE_CACHE !== 'true') {
      try {
        await this.offerPdfService.readPdf(offer.confirmationPdfStorageKey);

        return offer.confirmationPdfStorageKey;
      } catch {
        // Stored file missing or unreadable — regenerate below.
      }
    }

    return await this.ensureStored(offer);
  }

  async getPdfBuffer(offer: OfferEntity): Promise<{ buffer: Buffer; filename: string }> {
    const storageKey = await this.getStoredPdfKey(offer);

    return {
      buffer: await this.offerPdfService.readPdf(storageKey),
      filename: `${offer.confirmationNumber ?? buildOrderConfirmationNumber(offer)}.pdf`,
    };
  }

  /** Context printed on the confirmation: who accepted and how each kind of position is billed. */
  buildContext(offer: OfferEntity, lines: OfferLineItemEntity[]): OrderConfirmationContext {
    const hasSubscriptions = lines.some((line) => line.lineType === OfferLineType.PLAN_TEMPLATE);
    const hasStandardLines = lines.some(
      (line) => line.lineType === OfferLineType.STANDARD || line.lineType === OfferLineType.ARTICLE,
    );
    // Standard lines go to open positions only together with a subscription (`OfferFulfillmentService`).
    const billedToOpenPositions = offer.billToOpenPositions && hasSubscriptions && hasStandardLines;
    const invoicing = this.offerInvoicingConfig.resolve(offer);

    return {
      recordedByAdmin: offer.acceptedByAdmin === true,
      invoicing: hasStandardLines && !billedToOpenPositions ? invoicing : null,
      billedToOpenPositions,
      hasSubscriptions,
      hasProjects: lines.some((line) => line.lineType === OfferLineType.PROJECT_TEMPLATE),
    };
  }

  private async emailOnAcceptance(
    offer: OfferEntity,
    storageKey: string | null,
    adminUserId?: string,
  ): Promise<OfferEntity> {
    const at = new Date();

    if (!(await this.offersRepository.claimConfirmationSent(offer.id, at, DocumentDeliveryChannel.EMAIL))) {
      return offer;
    }

    let emailed: boolean;

    try {
      emailed = await this.billingEmailPublisher.publishOfferAcceptedConfirmation(offer, storageKey);
    } catch (error) {
      // The email could not be queued (e.g. the queue is down): the confirmation stays unsent and can be sent later.
      this.logger.error(`Order confirmation email of offer ${offer.id} failed: ${(error as Error).message}`);
      emailed = false;
    }

    if (emailed) {
      this.billingNotificationPublisher.publishOfferConfirmationSent(offer, { channel: 'email', sentAt: at });
    } else {
      // No billing email address (or the queue failed): the confirmation stays unsent and can be sent later.
      await this.offersRepository.releaseConfirmationSent(offer.id, at);
    }

    // Customers who prefer letters also get it posted, like invoices: in addition to the email, and also when no email
    // could be queued. The letter is supplementary (it never takes over the sent state); its job renders a PDF that
    // could not be stored at acceptance.
    await this.preferredLetter?.sendIfPreferred({
      documentType: DeliverableDocumentType.ORDER_CONFIRMATION,
      documentId: offer.id,
      documentNumber: offer.confirmationNumber ?? buildOrderConfirmationNumber(offer),
      userId: offer.userId,
      adminUserId,
    });

    return await this.offersRepository.findByIdOrThrow(offer.id, true);
  }

  private async ensureStored(offer: OfferEntity): Promise<string> {
    const confirmationNumber = offer.confirmationNumber ?? buildOrderConfirmationNumber(offer);
    const storageKey = await this.generate({ ...offer, confirmationNumber } as OfferEntity);

    await this.offersRepository.update(offer.id, { confirmationNumber, confirmationPdfStorageKey: storageKey });

    return storageKey;
  }

  private async generate(offer: OfferEntity): Promise<string> {
    const profile = await this.customerProfilesService.getByUserId(offer.userId);

    if (!profile) {
      throw new NotFoundException('Customer profile required for the order confirmation');
    }

    this.billingIssuerConfig.assertConfigured();

    const lines = await this.offerLineItemsRepository.findByOfferId(offer.id);
    const presentation = buildOrderConfirmationPresentation(offer, this.buildContext(offer, lines));

    return await this.offerPdfService.generateAndStore(offer, lines, this.billingIssuerConfig.getConfig(), profile, {
      presentation,
      documentOptions: buildOrderConfirmationDocumentOptions(
        offer,
        presentation.documentNumber,
        presentation.issueDate,
      ),
      storageKey: buildOrderConfirmationPdfStorageKey(offer),
    });
  }
}
