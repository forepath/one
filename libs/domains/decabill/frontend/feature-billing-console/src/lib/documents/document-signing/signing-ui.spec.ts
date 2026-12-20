import type { DocumentSigningField } from '@forepath/decabill/frontend/data-access-billing-console';

import {
  browserTimeZone,
  documentFieldTypeLabel,
  documentPartyStatusTone,
  documentStatusLabel,
  documentStatusTone,
  isSigningFieldMissing,
  signingFieldPayload,
  type SigningFieldValues,
} from './signing-ui';

function field(key: string, type: DocumentSigningField['type'], required = true): DocumentSigningField {
  return { key, type, roleKey: 'customer', required, areas: [], value: null, own: true };
}

const empty: SigningFieldValues = { text: {}, checked: {}, signatureImage: null, initialsImage: null, location: '' };

describe('signing-ui', () => {
  it('labels and tones statuses', () => {
    expect(documentStatusLabel('in_progress')).toBe('Awaiting signatures');
    expect(documentStatusTone('completed')).toBe('success');
    expect(documentStatusTone('declined')).toBe('danger');
    expect(documentPartyStatusTone('invited')).toBe('primary');
    expect(documentFieldTypeLabel('location')).toBe('Place');
  });

  it('finds missing required fields', () => {
    expect(isSigningFieldMissing(field('s', 'signature'), empty)).toBe(true);
    expect(isSigningFieldMissing(field('s', 'signature'), { ...empty, signatureImage: 'data:x' })).toBe(false);
    expect(isSigningFieldMissing(field('i', 'initials'), empty)).toBe(true);
    expect(isSigningFieldMissing(field('c', 'checkbox'), { ...empty, checked: { c: true } })).toBe(false);
    expect(isSigningFieldMissing(field('t', 'text'), { ...empty, text: { t: '  ' } })).toBe(true);
    expect(isSigningFieldMissing(field('l', 'location'), { ...empty, location: 'Berlin' })).toBe(false);
    expect(isSigningFieldMissing(field('n', 'name'), empty)).toBe(false);
    expect(isSigningFieldMissing(field('d', 'date'), empty)).toBe(false);
    expect(isSigningFieldMissing(field('t', 'text', false), empty)).toBe(false);
  });

  it('builds the field payload (images and dates are not fields of the request)', () => {
    const payload = signingFieldPayload(
      [field('s', 'signature'), field('t', 'text'), field('c', 'checkbox'), field('n', 'name'), field('d', 'date')],
      { ...empty, text: { t: ' hello ', n: 'Jane' }, checked: {} },
    );

    expect(payload).toEqual({ t: 'hello', c: false, n: 'Jane' });
  });

  it('reads the browser time zone', () => {
    expect(browserTimeZone()).toEqual(expect.any(String));
  });
});
