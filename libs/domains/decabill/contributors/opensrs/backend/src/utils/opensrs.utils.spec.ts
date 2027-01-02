import { OPENSRS_TEST_OWNER as owner } from '../testing/opensrs.testing';

import { assoc, list, parseDate, text, toContactSet, toDsRecord, toNameserverList } from './opensrs.utils';

describe('opensrs.utils', () => {
  it('reads values of the wrong kind as empty', () => {
    expect([text(['a']), text(undefined), text('a')]).toEqual(['', '', 'a']);
    expect([list('a'), list(['a'])]).toEqual([[], ['a']]);
    expect([assoc(['a']), assoc({ a: 'b' })]).toEqual([{}, { a: 'b' }]);
  });

  it('reads dates in UTC', () => {
    expect(parseDate('2027-05-01 12:00:00')).toEqual(new Date('2027-05-01T12:00:00Z'));
    expect(parseDate('2027-05-01')).toEqual(new Date('2027-05-01'));
    expect([parseDate('soon'), parseDate(undefined)]).toEqual([null, null]);
  });

  it('converts nameservers and keys', () => {
    expect(toNameserverList(['a.example', 'b.example'])).toEqual([
      { name: 'a.example', sortorder: '1' },
      { name: 'b.example', sortorder: '2' },
    ]);
    expect(toDsRecord({ key_tag: '7', algorithm: '8', digest_type: '2', digest: 'ab' })).toEqual({
      keyTag: 7,
      algorithm: 8,
      digestType: 2,
      digest: 'AB',
    });
  });

  it('uses the owner for missing contacts and fills what the registries need', () => {
    const contacts = toContactSet({ owner, tech: { ...owner, organization: 'Acme', state: 'BE' } });

    expect(contacts['owner']).toMatchObject({ org_name: 'Ada O<&>', state: 'Berlin' });
    expect(contacts['admin']).toEqual(contacts['owner']);
    expect(contacts['billing']).toEqual(contacts['owner']);
    expect(contacts['tech']).toMatchObject({ org_name: 'Acme', state: 'BE' });
  });
});
