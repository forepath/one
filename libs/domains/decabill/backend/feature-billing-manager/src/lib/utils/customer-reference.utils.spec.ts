import { CustomerReferenceKind } from '../constants/customer-reference.constants';

import {
  customerReferenceDisplayRows,
  customerReferenceEntries,
  customerReferenceGroupKey,
  customerReferencesFromPayload,
  EMPTY_CUSTOMER_REFERENCES,
  hasCustomerReferences,
  mergeCustomerReferences,
  normalizeCustomerReference,
  normalizeCustomerReferenceDate,
  pickCustomerReferences,
  toCustomerReferencesPayload,
} from './customer-reference.utils';

describe('customer-reference.utils', () => {
  describe('normalizeCustomerReference', () => {
    it('trims, collapses whitespace and strips control characters', () => {
      expect(normalizeCustomerReference('  PO\t4711 \n 2026 ')).toBe('PO 4711 2026');
      expect(normalizeCustomerReference('A\u0000B C')).toBe('A B C');
    });

    it('returns null for empty or non-string values', () => {
      expect(normalizeCustomerReference('   ')).toBeNull();
      expect(normalizeCustomerReference(undefined)).toBeNull();
      expect(normalizeCustomerReference(42)).toBeNull();
    });

    it('caps the value at 64 characters', () => {
      expect(normalizeCustomerReference('x'.repeat(80))).toHaveLength(64);
    });
  });

  describe('normalizeCustomerReferenceDate', () => {
    it('accepts calendar dates, timestamps and Date objects', () => {
      expect(normalizeCustomerReferenceDate('2026-12-16')).toBe('2026-12-16');
      expect(normalizeCustomerReferenceDate('2026-12-16T10:00:00Z')).toBe('2026-12-16');
      expect(normalizeCustomerReferenceDate(new Date('2026-01-02T00:00:00Z'))).toBe('2026-01-02');
    });

    it('rejects invalid dates', () => {
      expect(normalizeCustomerReferenceDate('2026-02-30')).toBeNull();
      expect(normalizeCustomerReferenceDate('16.12.2026')).toBeNull();
      expect(normalizeCustomerReferenceDate('')).toBeNull();
    });
  });

  it('drops the order date without an order reference', () => {
    expect(pickCustomerReferences({ customerOrderDate: '2026-12-16', customerContractReference: 'C-1' })).toEqual({
      ...EMPTY_CUSTOMER_REFERENCES,
      customerContractReference: 'C-1',
    });
  });

  it('merges layers field by field, the order date travelling with its order reference', () => {
    const merged = mergeCustomerReferences(
      { customerContractReference: 'C-NEW' },
      { customerOrderReference: 'PO-1', customerOrderDate: '2026-12-01', customerContractReference: 'C-OLD' },
      { customerOrderReference: 'STANDING', buyerReference: '04011000-1234512345-06' },
    );

    expect(merged).toEqual({
      customerOrderReference: 'PO-1',
      customerOrderDate: '2026-12-01',
      customerContractReference: 'C-NEW',
      customerProjectReference: null,
      buyerReference: '04011000-1234512345-06',
    });
  });

  it('uses the standing order reference without the order date of another layer', () => {
    const merged = mergeCustomerReferences({ customerOrderDate: '2026-12-01' }, { customerOrderReference: 'STANDING' });

    expect(merged.customerOrderReference).toBe('STANDING');
    expect(merged.customerOrderDate).toBeNull();
  });

  it('builds case-insensitive group keys that separate different reference sets', () => {
    expect(customerReferenceGroupKey({ customerOrderReference: 'po-1' })).toBe(
      customerReferenceGroupKey({ customerOrderReference: 'PO-1' }),
    );
    expect(customerReferenceGroupKey({ customerOrderReference: 'PO-1' })).not.toBe(
      customerReferenceGroupKey({ customerOrderReference: 'PO-2' }),
    );
    expect(customerReferenceGroupKey(null)).toBe(customerReferenceGroupKey({}));
  });

  it('maps between API payload and snapshot columns', () => {
    const snapshot = customerReferencesFromPayload({
      orderReference: ' PO-9 ',
      orderDate: '2026-11-30',
      projectReference: '',
    });

    expect(snapshot).toEqual({
      ...EMPTY_CUSTOMER_REFERENCES,
      customerOrderReference: 'PO-9',
      customerOrderDate: '2026-11-30',
    });
    expect(toCustomerReferencesPayload(snapshot)).toEqual({
      orderReference: 'PO-9',
      orderDate: '2026-11-30',
      contractReference: null,
      projectReference: null,
      buyerReference: null,
    });
    expect(toCustomerReferencesPayload({})).toBeNull();
    expect(hasCustomerReferences({ buyerReference: 'X' })).toBe(true);
  });

  it('lists registry entries per kind', () => {
    expect(
      customerReferenceEntries({
        customerOrderReference: 'PO-1',
        customerOrderDate: '2026-12-01',
        customerProjectReference: 'P-7',
      }),
    ).toEqual([
      { kind: CustomerReferenceKind.ORDER, value: 'PO-1', issuedOn: '2026-12-01' },
      { kind: CustomerReferenceKind.PROJECT, value: 'P-7', issuedOn: null },
    ]);
  });

  it('builds printable rows with the profile buyer reference as fallback', () => {
    expect(
      customerReferenceDisplayRows(
        { customerOrderReference: 'PO-1', customerOrderDate: '2026-12-01', customerContractReference: 'C-1' },
        { profileBuyerReference: 'LEITWEG' },
      ),
    ).toEqual([
      { label: 'Your reference', value: 'PO-1' },
      { label: 'Your order of', value: '2026-12-01' },
      { label: 'Contract', value: 'C-1' },
      { label: 'Buyer reference', value: 'LEITWEG' },
    ]);
    expect(customerReferenceDisplayRows({ buyerReference: 'DOC' }, { profileBuyerReference: 'PROFILE' })).toEqual([
      { label: 'Buyer reference', value: 'DOC' },
    ]);
    expect(customerReferenceDisplayRows(null)).toEqual([]);
  });
});
