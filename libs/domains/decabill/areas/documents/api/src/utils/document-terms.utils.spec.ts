import { DeliveryTermsCode } from '../constants/document-terms.constants';

import {
  deliveryTermsFromColumns,
  documentTermsLayerFromFields,
  hasDeliveryTermsInput,
  mapDocumentTermsToResponse,
  mapEffectiveDocumentTermsToResponse,
  resolveDocumentTerms,
  sanitizeMultiLineTermsValue,
  sanitizeSingleLineTermsValue,
  toDocumentTermsColumns,
} from './document-terms.utils';

describe('document-terms.utils', () => {
  describe('sanitizers', () => {
    it('strips control characters that are invalid in XML 1.0', () => {
      expect(sanitizeMultiLineTermsValue('a\u0000b\u0007c\u001Bd\u007Fe\u0085f\tg\nh', 100)).toBe('abcdef g\nh');
      expect(sanitizeSingleLineTermsValue('a\u0000b\nc\u0009d', 100)).toBe('a b c d');
    });

    it('collapses runs of blank lines and truncates to the limit', () => {
      expect(sanitizeMultiLineTermsValue('a\n\n\n\nb', 100)).toBe('a\n\nb');
      expect(sanitizeSingleLineTermsValue('x'.repeat(300), 255)).toHaveLength(255);
    });

    it('drops lone surrogates and U+FFFE / U+FFFF but keeps valid astral characters', () => {
      const dirty = 'a\uD800b\uDC00c\uFFFEd\uFFFFe 😀';

      expect(sanitizeMultiLineTermsValue(dirty, 100)).toBe('abcde 😀');
      expect(sanitizeSingleLineTermsValue(dirty, 100)).toBe('abcde 😀');
    });

    it('never splits a surrogate pair when truncating', () => {
      expect(sanitizeSingleLineTermsValue(`${'x'.repeat(254)}😀`, 255)).toBe('x'.repeat(254));
      expect(sanitizeMultiLineTermsValue(`${'x'.repeat(999)}😀`, 1000)).toBe('x'.repeat(999));
    });

    it('returns null when only invalid code units remain', () => {
      expect(sanitizeMultiLineTermsValue('\uD800\uFFFF', 100)).toBeNull();
      expect(sanitizeSingleLineTermsValue('\uDC00', 100)).toBeNull();
    });
  });

  it('detects touched delivery fields for partial updates', () => {
    expect(hasDeliveryTermsInput({})).toBe(false);
    expect(hasDeliveryTermsInput({ deliveryTermsPlace: 'Berlin' })).toBe(true);
    expect(hasDeliveryTermsInput({ deliveryTermsCode: null })).toBe(true);
  });

  describe('deliveryTermsFromColumns', () => {
    it('cleans rows that were stored before input was cleaned', () => {
      expect(
        deliveryTermsFromColumns({
          deliveryTermsCode: DeliveryTermsCode.CUSTOM,
          deliveryTermsText: 'Legacy\uDC00 text',
        }),
      ).toEqual({ code: DeliveryTermsCode.CUSTOM, place: null, text: 'Legacy text' });
    });

    it('ignores unknown codes and empty custom text from storage', () => {
      expect(deliveryTermsFromColumns({ deliveryTermsCode: 'XYZ' })).toBeNull();
      expect(
        deliveryTermsFromColumns({ deliveryTermsCode: DeliveryTermsCode.CUSTOM, deliveryTermsText: '' }),
      ).toBeNull();
      expect(deliveryTermsFromColumns(null)).toBeNull();
    });
  });

  describe('resolveDocumentTerms', () => {
    const fallback = { paymentDueDays: 14, deliveryTerms: null };
    const plan = documentTermsLayerFromFields({
      paymentDueDays: 30,
      deliveryTermsCode: DeliveryTermsCode.DAP,
      deliveryTermsPlace: 'Berlin',
    });

    it('resolves payment and delivery independently, first layer wins', () => {
      const resolved = resolveDocumentTerms(
        [{ paymentDueDays: null, deliveryTerms: { code: DeliveryTermsCode.EXW, place: null, text: null } }, plan],
        fallback,
      );

      expect(resolved).toEqual({
        paymentDueDays: 30,
        deliveryTerms: { code: DeliveryTermsCode.EXW, place: null, text: null },
      });
    });

    it('falls back to the global default and keeps 0 days', () => {
      expect(resolveDocumentTerms([undefined, null, {}], fallback)).toEqual(fallback);
      expect(resolveDocumentTerms([{ paymentDueDays: 0 }, plan], fallback).paymentDueDays).toBe(0);
    });

    it('maps resolved terms to columns', () => {
      expect(toDocumentTermsColumns(resolveDocumentTerms([plan], fallback))).toEqual({
        paymentDueDays: 30,
        deliveryTermsCode: DeliveryTermsCode.DAP,
        deliveryTermsPlace: 'Berlin',
        deliveryTermsText: null,
      });
    });
  });

  it('answers with the stored and with the effective terms', () => {
    expect(mapDocumentTermsToResponse({ paymentDueDays: 7, deliveryTermsCode: 'XYZ' })).toEqual({
      paymentDueDays: 7,
      deliveryTermsCode: null,
      deliveryTermsPlace: null,
      deliveryTermsText: null,
    });
    expect(mapDocumentTermsToResponse(null).paymentDueDays).toBeNull();
    expect(mapEffectiveDocumentTermsToResponse({ paymentDueDays: 0, deliveryTerms: null }).paymentDueDays).toBe(0);
  });
});
