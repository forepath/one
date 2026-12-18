import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';

import { InvoiceStatus } from '../../constants/invoice-status.constants';
import type { InvoiceEntity } from '../../entities/invoice.entity';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { InvoiceIssuanceService } from '../../services/invoice-issuance.service';
import { documentTermsLayerFromFields } from '../../utils/document-terms.utils';
import { OfferStatus } from '../constants/offer-status.constants';
import type { OfferEntity } from '../entities/offer.entity';
import { OffersRepository } from '../repositories/offers.repository';

export interface ReleaseHeldInvoiceOptions {
  /** `schedule`: the release date was reached (job); `admin`: issued by an admin before or without a date. */
  releasedBy: 'schedule' | 'admin';
  adminUserId?: string;
  /** Email the issued invoice. Default `true`. */
  notifyCustomer?: boolean;
  /** Only release a draft of this offer (admin routes under `/offers/:id`). */
  offerId?: string;
}

/**
 * Draft invoices held for accepted offers (`delayed` / `manual` invoicing). They are locked: lines and amounts match the
 * accepted offer, so they are only issued (on their release date or by an admin) or get a new release date. Issuing
 * uses the offer's frozen payment / delivery terms, like an invoice issued on acceptance.
 */
@Injectable()
export class OfferInvoiceReleaseService {
  private readonly logger = new Logger(OfferInvoiceReleaseService.name);

  constructor(
    private readonly invoicesRepository: InvoicesRepository,
    private readonly offersRepository: OffersRepository,
    private readonly invoiceIssuanceService: InvoiceIssuanceService,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly auditLog: BillingAuditLogService,
  ) {}

  /** Held drafts whose release date has come (current tenant). */
  async findDueInvoiceIds(now: Date = new Date()): Promise<string[]> {
    return await this.invoicesRepository.findDueHeldOfferDraftIds(now);
  }

  /** Held drafts of one offer (current tenant). */
  async listHeld(offerId: string): Promise<InvoiceEntity[]> {
    return await this.invoicesRepository.findHeldDraftsByOfferId(offerId);
  }

  /** Issues a held draft (number, booking, email). Throws 400 when it is not (or no longer) a held draft. */
  async release(invoiceId: string, options: ReleaseHeldInvoiceOptions): Promise<InvoiceEntity> {
    const { invoice, offer } = await this.loadHeld(invoiceId, options.offerId);
    const notifyCustomer = options.notifyCustomer !== false;
    let issued: InvoiceEntity;

    try {
      issued = await this.invoiceIssuanceService.issueDraft(invoice.id, {
        terms: documentTermsLayerFromFields(offer),
        skipNotification: !notifyCustomer,
      });
    } catch (error) {
      const current = await this.invoicesRepository.findById(invoice.id);

      if (current && current.status !== InvoiceStatus.DRAFT) {
        // Released meanwhile (job and admin at the same time): the other release won.
        throw new BadRequestException('The held invoice has been issued already');
      }

      throw error;
    }

    await this.auditLog.log({
      process: 'offer.invoice.released',
      level: 'info',
      message:
        options.releasedBy === 'admin'
          ? `Admin issued held invoice ${issued.invoiceNumber ?? issued.id} of the accepted offer`
          : `Issued held invoice ${issued.invoiceNumber ?? issued.id} of the accepted offer on its release date`,
      offerId: offer.id,
      invoiceId: issued.id,
      userId: offer.userId,
      context: {
        adminUserId: options.adminUserId,
        releasedBy: options.releasedBy,
        invoiceNumber: issued.invoiceNumber,
        notifyCustomer,
      },
    });
    this.billingNotificationPublisher.publishOfferInvoiceReleased(offer, issued, options.releasedBy);

    return issued;
  }

  /** Job entry point: releases a due draft; a draft issued or rescheduled meanwhile is skipped. */
  async releaseIfDue(invoiceId: string, now: Date = new Date()): Promise<boolean> {
    const invoice = await this.invoicesRepository.findById(invoiceId);

    if (
      !invoice ||
      invoice.status !== InvoiceStatus.DRAFT ||
      !invoice.offerId ||
      !invoice.scheduledIssueAt ||
      invoice.scheduledIssueAt.getTime() > now.getTime()
    ) {
      return false;
    }

    try {
      await this.release(invoiceId, { releasedBy: 'schedule' });
    } catch (error) {
      if (error instanceof BadRequestException) {
        this.logger.warn(`Held invoice ${invoiceId} was not released: ${error.message}`);

        return false;
      }

      throw error;
    }

    return true;
  }

  /**
   * Moves the release date of a held draft (`null`: hold until an admin issues it). A date in the past releases it on
   * the next scheduler run.
   */
  async reschedule(
    offerId: string,
    invoiceId: string,
    scheduledIssueAt: Date | null,
    adminUserId?: string,
  ): Promise<InvoiceEntity> {
    const { invoice, offer } = await this.loadHeld(invoiceId, offerId);

    if (!(await this.invoicesRepository.setHeldDraftScheduledIssueAt(invoice.id, scheduledIssueAt))) {
      throw new BadRequestException('The held invoice has been issued already');
    }

    const updated = await this.invoicesRepository.findByIdOrThrow(invoice.id);

    await this.auditLog.log({
      process: 'offer.invoice.rescheduled',
      level: 'info',
      message: scheduledIssueAt
        ? `Held invoice of the accepted offer scheduled for ${scheduledIssueAt.toISOString()}`
        : 'Held invoice of the accepted offer waits for an admin',
      offerId: offer.id,
      invoiceId: invoice.id,
      userId: offer.userId,
      context: {
        adminUserId,
        previousScheduledIssueAt: invoice.scheduledIssueAt?.toISOString() ?? null,
        scheduledIssueAt: scheduledIssueAt?.toISOString() ?? null,
      },
    });
    this.billingNotificationPublisher.publishOfferInvoiceHeld(offer, updated);

    return updated;
  }

  private async loadHeld(invoiceId: string, offerId?: string): Promise<{ invoice: InvoiceEntity; offer: OfferEntity }> {
    const invoice = await this.invoicesRepository.findById(invoiceId);

    if (!invoice || !invoice.offerId || (offerId && invoice.offerId !== offerId)) {
      throw new NotFoundException('Held invoice not found');
    }

    if (invoice.status !== InvoiceStatus.DRAFT) {
      throw new BadRequestException('The held invoice has been issued already');
    }

    const offer = await this.offersRepository.findByIdOrThrow(invoice.offerId);

    if (offer.status !== OfferStatus.ACCEPTED) {
      throw new BadRequestException('Only invoices of accepted offers can be released');
    }

    return { invoice, offer };
  }
}
