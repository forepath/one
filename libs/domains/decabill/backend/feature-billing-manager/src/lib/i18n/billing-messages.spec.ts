import { findMessageCatalogMismatches } from '@forepath/shared/backend';

import { BILLING_MESSAGE_AREAS, BILLING_MESSAGES } from './billing-messages';

describe('billing message catalogs', () => {
  it.each(Object.entries(BILLING_MESSAGE_AREAS))(
    '%s has the same keys and parameters in every language',
    (_area, catalogs) => {
      expect(findMessageCatalogMismatches(catalogs)).toEqual([]);
    },
  );

  it.each(Object.entries(BILLING_MESSAGE_AREAS))('%s prefixes every key with its area', (area, catalogs) => {
    expect(Object.keys(catalogs.en).filter((key) => !key.startsWith(`${area}.`))).toEqual([]);
  });

  it('merges all areas with the identity messages', () => {
    expect(BILLING_MESSAGES.translate('de', 'common.yes')).toBe('Ja');
    expect(BILLING_MESSAGES.translate('de', 'email.layout.vatIdLabel')).toBe('USt-IdNr.:');
  });
});
