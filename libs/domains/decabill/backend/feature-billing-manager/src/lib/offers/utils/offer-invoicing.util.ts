import type { InvoiceEntity } from '../../entities/invoice.entity';
import type { EffectiveOfferInvoicingResponseDto, HeldOfferInvoiceResponseDto } from '../dto/offer.dto';
import type { OfferEntity } from '../entities/offer.entity';
import type { OfferInvoicingConfigService } from '../services/offer-invoicing-config.service';

/** Draft-offer overrides from the admin editor (null = global default). */
export function buildOfferDraftInvoicing(dto: {
  invoicingMode?: OfferEntity['invoicingMode'];
  invoiceDelayDays?: number | null;
}): Pick<OfferEntity, 'invoicingMode' | 'invoiceDelayDays'> {
  return {
    invoicingMode: dto.invoicingMode ?? null,
    invoiceDelayDays: dto.invoiceDelayDays ?? null,
  };
}

/** Stored + effective invoicing for the admin offer detail. */
export function mapAdminOfferInvoicing(
  offer: Pick<OfferEntity, 'invoicingMode' | 'invoiceDelayDays'>,
  config: OfferInvoicingConfigService,
): {
  invoicingMode: OfferEntity['invoicingMode'] | null;
  invoiceDelayDays: number | null;
  effectiveInvoicing: EffectiveOfferInvoicingResponseDto;
} {
  return {
    invoicingMode: offer.invoicingMode ?? null,
    invoiceDelayDays: offer.invoiceDelayDays ?? null,
    effectiveInvoicing: config.resolve(offer),
  };
}

export function mapHeldOfferInvoice(invoice: InvoiceEntity): HeldOfferInvoiceResponseDto {
  return {
    invoiceId: invoice.id,
    currency: invoice.currency,
    totalGross: Number(invoice.totalGross),
    scheduledIssueAt: invoice.scheduledIssueAt?.toISOString() ?? null,
    createdAt: invoice.createdAt.toISOString(),
  };
}
