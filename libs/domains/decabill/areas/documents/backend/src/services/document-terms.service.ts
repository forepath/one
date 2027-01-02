import {
  DELIVERY_TERMS_PLACE_MAX_LENGTH,
  DELIVERY_TERMS_TEXT_MAX_LENGTH,
  type DeliveryTerms,
  DeliveryTermsCode,
  type DeliveryTermsInput,
  type DocumentTermsApi,
  type DocumentTermsLayer,
  isDeliveryTermsCode,
  PAYMENT_DUE_DAYS_FALLBACK,
  PAYMENT_DUE_DAYS_MAX,
  type ResolvedDocumentTerms,
  resolveDocumentTerms,
  sanitizeMultiLineTermsValue,
  sanitizeSingleLineTermsValue,
} from '@decabill/documents-api';
import { FALLBACK_OUTPUT_LANGUAGE, type OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { createSettingsScopedCache } from '@forepath/shared/backend/util-settings-overrides';
import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';

import { DOCUMENT_TEXTS } from '../constants/document-texts.constants';
import { DOCUMENTS_SETTINGS } from '../constants/documents.settings';

/**
 * Global default payment / delivery terms (`BILLING_DEFAULT_PAYMENT_DUE_DAYS`, `BILLING_DEFAULT_DELIVERY_TERMS_*`).
 * Service plans and individual documents (offers, manual invoices) override them; the resolved terms are frozen onto
 * each document when it is issued / archived. Console overrides apply per tenant (tenant context).
 */
@Injectable()
export class DocumentTermsService implements DocumentTermsApi, OnModuleInit {
  private readonly logger = new Logger(DocumentTermsService.name);
  private readonly defaults = createSettingsScopedCache<ResolvedDocumentTerms>(() => ({
    paymentDueDays: this.readPaymentDueDays(),
    deliveryTerms: this.readDeliveryTerms(DOCUMENTS_SETTINGS.values.deliveryTermsText),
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
      const localizedText =
        DOCUMENTS_SETTINGS.values[language === 'de' ? 'deliveryTermsTextDe' : 'deliveryTermsTextEn'];

      defaults = {
        paymentDueDays: this.defaults.get().paymentDueDays,
        deliveryTerms: this.readDeliveryTerms(localizedText || DOCUMENTS_SETTINGS.values.deliveryTermsText),
      };
      cache.set(language, defaults);
    }

    return defaults;
  }

  /** Like {@link resolve}, with the global default in the document's language (frozen on issue / archive). */
  resolveFor(language: OutputLanguage, ...layers: Array<DocumentTermsLayer | null | undefined>): ResolvedDocumentTerms {
    return resolveDocumentTerms(layers, this.getDefaultsFor(language));
  }

  /**
   * - no code: inherit
   * - Incoterms rule: optional named place, text dropped
   * - `CUSTOM`: text required, place dropped
   */
  normalizeDeliveryTerms(input: DeliveryTermsInput): DeliveryTerms | null {
    const code = input.deliveryTermsCode;

    if (code == null || code === '') {
      return null;
    }

    if (!isDeliveryTermsCode(code)) {
      throw new BadRequestException(`deliveryTermsCode must be one of ${Object.values(DeliveryTermsCode).join(', ')}`);
    }

    if (code === DeliveryTermsCode.CUSTOM) {
      const text = sanitizeMultiLineTermsValue(input.deliveryTermsText, DELIVERY_TERMS_TEXT_MAX_LENGTH);

      if (!text) {
        throw new BadRequestException('deliveryTermsText is required when deliveryTermsCode is CUSTOM');
      }

      return { code, place: null, text };
    }

    return {
      code,
      place: sanitizeSingleLineTermsValue(input.deliveryTermsPlace, DELIVERY_TERMS_PLACE_MAX_LENGTH),
      text: null,
    };
  }

  /** The DTOs check the limits as well. This is for callers inside of the application. */
  normalizePaymentDueDays(value: number | null | undefined): number | null {
    if (value == null) {
      return null;
    }

    if (!Number.isInteger(value) || value < 0 || value > PAYMENT_DUE_DAYS_MAX) {
      throw new BadRequestException(`paymentDueDays must be an integer between 0 and ${PAYMENT_DUE_DAYS_MAX}`);
    }

    return value;
  }

  /** For example `DAP – Delivered at Place, Berlin (Incoterms® 2020)`, or the text that was entered. */
  formatDeliveryTerms(
    terms: DeliveryTerms | null | undefined,
    language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
  ): string | undefined {
    if (!terms) {
      return undefined;
    }

    if (terms.code === DeliveryTermsCode.CUSTOM) {
      return terms.text ?? undefined;
    }

    return DOCUMENT_TEXTS.translate(language, 'terms.delivery.incoterms', {
      code: terms.code,
      name: DOCUMENT_TEXTS.translate(language, `terms.incoterms.${terms.code}`),
      place: terms.place ? `, ${terms.place}` : '',
    });
  }

  /** The period runs from the date of the invoice. */
  formatPaymentTerms(
    paymentDueDays: number | null | undefined,
    language: OutputLanguage = FALLBACK_OUTPUT_LANGUAGE,
  ): string | undefined {
    if (paymentDueDays == null) {
      return undefined;
    }

    if (paymentDueDays === 0) {
      return DOCUMENT_TEXTS.translate(language, 'terms.payment.immediate');
    }

    return DOCUMENT_TEXTS.translate(language, 'terms.payment.withinDays', { count: paymentDueDays });
  }

  private readPaymentDueDays(): number {
    const raw = DOCUMENTS_SETTINGS.values.paymentDueDays;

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
    const code = DOCUMENTS_SETTINGS.values.deliveryTermsCode?.toUpperCase();

    if (!code) {
      return null;
    }

    try {
      return this.normalizeDeliveryTerms({
        deliveryTermsCode: code,
        deliveryTermsPlace: DOCUMENTS_SETTINGS.values.deliveryTermsPlace,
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
