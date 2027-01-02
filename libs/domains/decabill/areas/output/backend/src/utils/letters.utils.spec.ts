import { PostalLetterStatus } from '@forepath/decabill/backend/util-contributor-host';

import { canMoveLetter, formatRecipientLines, toLetterEventType, toLetterKey } from './letters.utils';

const { SUBMITTED, ACTION_REQUIRED, SENT, DELIVERED, UNDELIVERABLE } = PostalLetterStatus;

describe('letters', () => {
  it('only move forward', () => {
    expect(canMoveLetter(SUBMITTED, SENT)).toBe(true);
    expect(canMoveLetter(ACTION_REQUIRED, SENT)).toBe(true);
    expect(canMoveLetter(SENT, ACTION_REQUIRED)).toBe(false);
    expect(canMoveLetter(DELIVERED, SENT)).toBe(false);
    expect(canMoveLetter(UNDELIVERABLE, DELIVERED)).toBe(false);
    expect(canMoveLetter(SENT, SENT)).toBe(false);
  });

  it('have an event for each state', () => {
    expect(Object.values(PostalLetterStatus).map(toLetterEventType)).not.toContain(null);
    expect(toLetterEventType('cancelled')).toBe('letter.canceled');
    expect(toLetterEventType('unknown')).toBeNull();
  });

  // Another key would post and charge a letter a second time
  it.each([
    ['invoice', '3b471d6dcf6e35eb1fd55f26c41d6d3d6e902038590ec26285a551d02205d2ce'],
    ['credit_note', '62c14c3ba71c99e62745bd7243af5e49c7ab6d74f8aa49bd67fafd9d81edac76'],
    ['offer', '8a36396f6659aaae5f4054432c9c248a6714f960dc77dc326535a0eba31a11bb'],
    ['dunning_notice', '9b398685e1c8b5c6ce61c5842b2a2aaf929762d11bbc1050fbf04c062792440a'],
    ['order_confirmation', '1910cfdd44a8e87ca95158759dab8cd79117590efa19dfef068fe7f0f3479f30'],
    ['signed_document', '8b4e6a3dff6323f2284d9073798cb6a90c0d4a2901f3d7a84d1b6149a1dfdda3'],
  ] as const)('keep the key of %s across versions', (documentType, key) => {
    const claimedAt = new Date('2026-11-25T09:00:00.123Z');

    expect(toLetterKey(documentType, '11111111-1111-4111-8111-111111111111', claimedAt)).toBe(key);
    expect(toLetterKey(documentType, '11111111-1111-4111-8111-111111111111', new Date(0))).not.toBe(key);
  });

  it('name the country only abroad', () => {
    const recipient = {
      nameLines: ['Acme & Co'],
      streetLines: ['Rue  2 '],
      postalCode: '75001',
      city: 'Paris',
      country: 'FR',
    };

    expect(formatRecipientLines(recipient, 'FR')).toEqual(['Acme & Co', 'Rue 2', '75001 Paris']);
    expect(formatRecipientLines(recipient, 'DE')).toEqual(['Acme & Co', 'Rue 2', '75001 Paris', 'FRANCE']);
    expect(formatRecipientLines({ ...recipient, nameLines: ['x'.repeat(100)] }, 'FR')[0]).toHaveLength(60);
  });
});
