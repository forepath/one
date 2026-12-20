import type { OutputLanguage } from '@forepath/shared/backend';
import { createSettingsScopedCache } from '@forepath/shared/backend/util-settings-overrides';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

import { localizedSettingKey } from '../constants/billing-settings.catalog';
import { PAYMENT_DUE_DAYS_FALLBACK, PAYMENT_DUE_DAYS_MAX } from '../constants/document-terms.constants';
import type { DocumentTermsLayer, ResolvedDocumentTerms } from '../utils/document-terms.utils';
import { normalizeDeliveryTermsInput, resolveDocumentTerms } from '../utils/document-terms.utils';

const DEFAULT_DELIVERY_TERMS_TEXT_KEY = 'BILLING_DEFAULT_DELIVERY_TERMS_TEXT';

/**
 * Global default payment / delivery terms (`BILLING_DEFAULT_PAYMENT_DUE_DAYS`, `BILLING_DEFAULT_DELIVERY_TERMS_*`).
 * Service plans and individual documents (offers, manual invoices) override them; the resolved terms are frozen onto
 * each document when it is issued / archived. Console overrides apply per tenant (tenant context).
 */
@Injectable()
export class BillingDocumentTermsConfigService implements OnModuleInit {
  private readonly logger = new Logger(BillingDocumentTermsConfigService.name);
  private readonly defaults = createSettingsScopedCache<ResolvedDocumentTerms>(() => ({
    paymentDueDays: this.readPaymentDueDays(),
    deliveryTerms: this.readDeliveryTerms(process.env[DEFAULT_DELIVERY_TERMS_TEXT_KEY]),
  }));
  /** Default terms per document language (the custom delivery terms text has per-language variants). */
  private readonly localizedDefaults = createSettingsScopedCache<Map<OutputLanguage, ResolvedDocumentTerms>>(
    () => new Map(),
  );

  /** Re-reads the configuration (also used by tests after changing the environment). */
  onModuleInit(): void {
    this.defaults.clear();
    this.localizedDefaults.clear();
    this.defaults.get();
  }

  getDefaults(): ResolvedDocumentTerms {
    return this.defaults.get();
  }

  /** First layer that sets a value wins (per facet); the global default fills the rest. */
  resolve(...layers: Array<DocumentTermsLayer | null | undefined>): ResolvedDocumentTerms {
    return resolveDocumentTerms(layers, this.defaults.get());
  }

  /**
   * Default terms of a document in `language`: the custom delivery terms text is its `_<LANG>` variant
   * (`BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE`), else the plain text.
   */
  getDefaultsFor(language: OutputLanguage): ResolvedDocumentTerms {
    const cache = this.localizedDefaults.get();
    let defaults = cache.get(language);

    if (!defaults) {
      const localizedText = process.env[localizedSettingKey(DEFAULT_DELIVERY_TERMS_TEXT_KEY, language)]?.trim();

      defaults = {
        paymentDueDays: this.defaults.get().paymentDueDays,
        deliveryTerms: this.readDeliveryTerms(localizedText || process.env[DEFAULT_DELIVERY_TERMS_TEXT_KEY]),
      };
      cache.set(language, defaults);
    }

    return defaults;
  }

  /** Like {@link resolve}, with the global default in the document's language (frozen on issue / archive). */
  resolveFor(language: OutputLanguage, ...layers: Array<DocumentTermsLayer | null | undefined>): ResolvedDocumentTerms {
    return resolveDocumentTerms(layers, this.getDefaultsFor(language));
  }

  private readPaymentDueDays(): number {
    const raw = process.env.BILLING_DEFAULT_PAYMENT_DUE_DAYS?.trim();

    if (!raw) {
      return PAYMENT_DUE_DAYS_FALLBACK;
    }

    const parsed = Number(raw);

    if (!/^\d+$/.test(raw) || parsed > PAYMENT_DUE_DAYS_MAX) {
      this.logger.warn(
        `BILLING_DEFAULT_PAYMENT_DUE_DAYS must be an integer between 0 and ${PAYMENT_DUE_DAYS_MAX}; using ${PAYMENT_DUE_DAYS_FALLBACK}.`,
      );

      return PAYMENT_DUE_DAYS_FALLBACK;
    }

    return parsed;
  }

  private readDeliveryTerms(text: string | undefined): ResolvedDocumentTerms['deliveryTerms'] {
    const code = process.env.BILLING_DEFAULT_DELIVERY_TERMS_CODE?.trim().toUpperCase();

    if (!code) {
      return null;
    }

    try {
      return normalizeDeliveryTermsInput({
        deliveryTermsCode: code,
        deliveryTermsPlace: process.env.BILLING_DEFAULT_DELIVERY_TERMS_PLACE,
        deliveryTermsText: text,
      });
    } catch (error) {
      this.logger.warn(
        `Ignoring default delivery terms (BILLING_DEFAULT_DELIVERY_TERMS_*): ${(error as Error).message}`,
      );

      return null;
    }
  }
}
