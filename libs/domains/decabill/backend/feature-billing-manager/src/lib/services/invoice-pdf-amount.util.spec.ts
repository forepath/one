import {
  documentEnumLabel,
  documentLanguageOf,
  formatAmount,
  formatDate,
  formatDocumentAmount,
  formatDocumentDate,
  formatServicePeriod,
  toAmount,
} from './invoice-pdf-amount.util';

describe('invoice-pdf-amount.util', () => {
  describe('toAmount', () => {
    it('coerces decimal strings from the database', () => {
      expect(toAmount('100.0000')).toBe(100);
    });

    it('returns 0 for invalid values', () => {
      expect(toAmount(null)).toBe(0);
      expect(toAmount('invalid')).toBe(0);
    });
  });

  describe('formatAmount', () => {
    it('formats numbers with two decimal places', () => {
      expect(formatAmount(119)).toBe('119.00');
      expect(formatAmount('19.5')).toBe('19.50');
    });
  });

  describe('formatDate', () => {
    it('formats Date instances as ISO date', () => {
      expect(formatDate(new Date('2026-06-01T12:00:00.000Z'))).toBe('2026-06-01');
    });

    it('returns undefined for empty values', () => {
      expect(formatDate(undefined)).toBeUndefined();
    });
  });

  describe('document language', () => {
    it('reads the frozen language of a record; legacy records are English', () => {
      expect(documentLanguageOf({ language: 'de' })).toBe('de');
      expect(documentLanguageOf({ language: null })).toBe('en');
      expect(documentLanguageOf(undefined)).toBe('en');
    });

    it('formats amounts and dates in the document language', () => {
      expect(formatDocumentAmount('1234.5', 'de')).toBe('1.234,50');
      expect(formatDocumentAmount(1234.5, 'en')).toBe('1,234.50');
      expect(formatDocumentDate(new Date('2026-12-19T12:00:00Z'), 'de')).toBe('19.12.2026');
      expect(formatDocumentDate('2026-12-19', 'en')).toBe('19 Dec 2026');
      expect(formatDocumentDate(null, 'de')).toBeUndefined();
    });

    it('labels service periods and enum values in the document language', () => {
      const day = new Date('2026-12-01T00:00:00Z');

      expect(formatServicePeriod({ periodStart: day, periodEnd: day }, 'de')).toEqual({
        label: 'Leistungsdatum',
        value: '01.12.2026',
      });
      expect(documentEnumLabel('de', 'invoice.status', 'paid')).toBe('Bezahlt');
      expect(documentEnumLabel('de', 'invoice.status', 'unknown_status')).toBe('unknown status');
    });
  });
});
