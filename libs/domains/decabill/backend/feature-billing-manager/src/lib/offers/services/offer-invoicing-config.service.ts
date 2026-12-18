import { createSettingsScopedCache } from '@forepath/shared/backend/util-settings-overrides';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

import {
  isOfferInvoicingMode,
  OFFER_INVOICE_DELAY_DAYS_FALLBACK,
  OFFER_INVOICE_DELAY_DAYS_MAX,
  OFFER_INVOICE_DELAY_DAYS_MIN,
  OFFER_INVOICING_MODE_FALLBACK,
  type OfferInvoicingMode,
} from '../constants/offer-invoicing.constants';

export interface ResolvedOfferInvoicing {
  mode: OfferInvoicingMode;
  delayDays: number;
}

/**
 * Global default of when accepted offers are invoiced (`BILLING_OFFER_INVOICING_MODE`,
 * `BILLING_OFFER_INVOICE_DELAY_DAYS`). Draft offers override it; the resolved values are frozen onto the offer when
 * it is archived. Console overrides apply per tenant (tenant context).
 */
@Injectable()
export class OfferInvoicingConfigService implements OnModuleInit {
  private readonly logger = new Logger(OfferInvoicingConfigService.name);
  private readonly defaults = createSettingsScopedCache<ResolvedOfferInvoicing>(() => ({
    mode: this.readMode(),
    delayDays: this.readDelayDays(),
  }));

  onModuleInit(): void {
    this.defaults.clear();
    this.defaults.get();
  }

  getDefaults(): ResolvedOfferInvoicing {
    return this.defaults.get();
  }

  /** Stored offer values first (per facet), the global default for the rest. */
  resolve(offer: { invoicingMode?: string | null; invoiceDelayDays?: number | null }): ResolvedOfferInvoicing {
    const defaults = this.defaults.get();

    return {
      mode: isOfferInvoicingMode(offer.invoicingMode) ? offer.invoicingMode : defaults.mode,
      delayDays: isValidDelayDays(offer.invoiceDelayDays) ? offer.invoiceDelayDays : defaults.delayDays,
    };
  }

  private readMode(): OfferInvoicingMode {
    const raw = process.env.BILLING_OFFER_INVOICING_MODE?.trim().toLowerCase();

    if (!raw) {
      return OFFER_INVOICING_MODE_FALLBACK;
    }

    if (!isOfferInvoicingMode(raw)) {
      this.logger.warn(
        `BILLING_OFFER_INVOICING_MODE must be immediate, delayed or manual; using ${OFFER_INVOICING_MODE_FALLBACK}.`,
      );

      return OFFER_INVOICING_MODE_FALLBACK;
    }

    return raw;
  }

  private readDelayDays(): number {
    const raw = process.env.BILLING_OFFER_INVOICE_DELAY_DAYS?.trim();

    if (!raw) {
      return OFFER_INVOICE_DELAY_DAYS_FALLBACK;
    }

    const parsed = Number(raw);

    if (!/^\d+$/.test(raw) || !isValidDelayDays(parsed)) {
      this.logger.warn(
        `BILLING_OFFER_INVOICE_DELAY_DAYS must be an integer between ${OFFER_INVOICE_DELAY_DAYS_MIN} and ${OFFER_INVOICE_DELAY_DAYS_MAX}; using ${OFFER_INVOICE_DELAY_DAYS_FALLBACK}.`,
      );

      return OFFER_INVOICE_DELAY_DAYS_FALLBACK;
    }

    return parsed;
  }
}

export function isValidDelayDays(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= OFFER_INVOICE_DELAY_DAYS_MIN &&
    value <= OFFER_INVOICE_DELAY_DAYS_MAX
  );
}
