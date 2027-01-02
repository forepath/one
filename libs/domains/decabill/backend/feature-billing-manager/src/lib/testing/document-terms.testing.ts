import {
  type DeliveryTerms,
  DeliveryTermsCode,
  type DeliveryTermsInput,
  type DocumentTermsApi,
  type DocumentTermsLayer,
  isDeliveryTermsCode,
  type ResolvedDocumentTerms,
  resolveDocumentTerms,
  sanitizeMultiLineTermsValue,
  sanitizeSingleLineTermsValue,
} from '@decabill/documents-api';
import { BadRequestException } from '@nestjs/common';

const RULES: Partial<Record<DeliveryTermsCode, Record<'en' | 'de', string>>> = {
  DAP: { en: 'Delivered at Place', de: 'Geliefert benannter Ort' },
  EXW: { en: 'Ex Works', de: 'Ab Werk' },
};

/** Stands in for the terms of the documents area. Without other defaults: 14 days, no terms of delivery. */
export class DocumentTermsStub implements DocumentTermsApi {
  defaults: ResolvedDocumentTerms = { paymentDueDays: 14, deliveryTerms: null };
  germanDefaults?: ResolvedDocumentTerms;

  reset(): void {
    this.defaults = { paymentDueDays: 14, deliveryTerms: null };
    this.germanDefaults = undefined;
  }

  getDefaults(): ResolvedDocumentTerms {
    return this.defaults;
  }

  getDefaultsFor(language: 'en' | 'de'): ResolvedDocumentTerms {
    return language === 'de' ? (this.germanDefaults ?? this.defaults) : this.defaults;
  }

  resolve(...layers: (DocumentTermsLayer | null | undefined)[]): ResolvedDocumentTerms {
    return resolveDocumentTerms(layers, this.defaults);
  }

  resolveFor(language: 'en' | 'de', ...layers: (DocumentTermsLayer | null | undefined)[]): ResolvedDocumentTerms {
    return resolveDocumentTerms(layers, this.getDefaultsFor(language));
  }

  normalizeDeliveryTerms(input: DeliveryTermsInput): DeliveryTerms | null {
    const code = input.deliveryTermsCode;

    if (!code) {
      return null;
    }

    if (!isDeliveryTermsCode(code)) {
      throw new BadRequestException('unknown deliveryTermsCode');
    }

    if (code !== DeliveryTermsCode.CUSTOM) {
      return { code, place: sanitizeSingleLineTermsValue(input.deliveryTermsPlace, 255), text: null };
    }

    const text = sanitizeMultiLineTermsValue(input.deliveryTermsText, 1000);

    if (!text) {
      throw new BadRequestException('deliveryTermsText is required');
    }

    return { code, place: null, text };
  }

  normalizePaymentDueDays(value: number | null | undefined): number | null {
    return value ?? null;
  }

  formatPaymentTerms(days: number | null | undefined, language: 'en' | 'de' = 'en'): string | undefined {
    if (days == null) {
      return undefined;
    }

    if (days === 0) {
      return language === 'de' ? 'Zahlbar sofort ohne Abzug.' : 'Payable immediately without deduction.';
    }

    return language === 'de'
      ? `Zahlbar innerhalb von ${days} Tagen ab Rechnungsdatum ohne Abzug.`
      : `Payable within ${days} days of the invoice date without deduction.`;
  }

  formatDeliveryTerms(terms: DeliveryTerms | null | undefined, language: 'en' | 'de' = 'en'): string | undefined {
    if (!terms || terms.code === DeliveryTermsCode.CUSTOM) {
      return terms?.text ?? undefined;
    }

    const place = terms.place ? `, ${terms.place}` : '';

    return `${terms.code} – ${RULES[terms.code]?.[language] ?? terms.code}${place} (Incoterms® 2020)`;
  }
}
