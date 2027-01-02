import { resolveNs } from 'node:dns/promises';

import type { RiDomain } from '../types/resellerinterface.types';

import {
  accepted,
  asList,
  currentNameservers,
  isTrue,
  parseDate,
  tldOf,
  toDsRecords,
  toForm,
  toStatus,
} from './resellerinterface.utils';

jest.mock('node:dns/promises', () => ({ resolveNs: jest.fn() }));

describe('resellerinterface.utils', () => {
  it.each([
    [2006, '', 'not_sent', 'rate_limited'],
    [2100, '', 'refused', 'credentials_rejected'],
    [2105, 'IP not allowed', 'refused', 'ip_not_allowed'],
    [2401, '', 'refused', 'insufficient_balance'],
    [2002, '', 'refused', 'not_found'],
    [2001, '', 'refused', 'unavailable'],
    [2210, '', 'refused', 'locked'],
    [2000, 'authcode', 'refused', 'invalid_auth_code'],
    [2000, 'postcode', 'refused', 'invalid_contact'],
    [2000, 'x', 'refused', 'rejected'],
  ])('maps the code %d with "%s"', (state, stateParam, outcome, code) => {
    expect(() => accepted({ state, stateParam })).toThrow(expect.objectContaining({ outcome, code }));
  });

  it('passes accepted answers on', () => {
    expect(accepted({ state: 1000, list: [] })).toEqual({ state: 1000, list: [] });
  });

  it.each([
    [{ state: 'OPEN', subState: 'TRANSFER' }, 'pending_transfer_in'],
    [{ state: 'PREORDER' }, 'pending_registration'],
    [{ state: 'PENDING', subState: 'TRANSFER' }, 'pending_transfer_in'],
    [{ state: 'PENDING', subState: 'REG' }, 'pending_registration'],
    [{ state: 'PENDING', subState: 'UPDATE' }, 'active'],
    [{ state: 'FAILED' }, 'failed'],
    [{ state: 'INACTIVE' }, 'transferred_away'],
    [{ state: 'ACTIVE' }, 'active'],
  ])('reads the state %j', (domain, status) => {
    expect(toStatus(domain as RiDomain, null)).toBe(status);
  });

  it('calls active domains after their last day expired', () => {
    expect(toStatus({ state: 'ACTIVE' } as RiDomain, new Date('2001-01-01'))).toBe('expired');
  });

  it('reads dates in UTC', () => {
    expect(parseDate('02.09.2019')).toEqual(new Date('2019-09-02'));
    expect(parseDate('2019-09-02 12:00:00')).toEqual(new Date('2019-09-02T12:00:00Z'));
    expect([parseDate(''), parseDate(null), parseDate('0000-00-00')]).toEqual([null, null, null]);
  });

  it('writes forms like PHP', () => {
    expect(
      Object.fromEntries(toForm({ search: { tldExact: 'de', x: undefined }, domain: ['a.de'], ok: true, no: false })),
    ).toEqual({ 'search[tldExact]': 'de', 'domain[0]': 'a.de', ok: '1', no: '0' });
  });

  it('reads lists, yes and endings', () => {
    expect([asList(['a']), asList({ x: 'a' }), asList(null)]).toEqual([['a'], ['a'], []]);
    expect([true, 1, '1', 'true', 0, 'no'].map(isTrue)).toEqual([true, true, true, true, false, false]);
    expect(tldOf('example.co.uk')).toBe('co.uk');
  });

  it('reads keys of the given states, and of keys only those that sign keys', () => {
    const dnssec = {
      LIVE: [{ type: 'DS', dsTag: '1', dsAlgorithm: '13', dsHash: '2', key: 'ab' }, { type: 'NONE' }],
      PENDING: [
        { type: 'DNSKEY', dnskeyFlag: 256, dnskeyAlgorithm: 8, key: 'a2V5' },
        { type: 'DNSKEY', dnskeyFlag: 257, dnskeyAlgorithm: 8, key: 'a2V5' },
      ],
    };

    expect(toDsRecords('example.de', { dnssec }, ['LIVE'])).toEqual([
      { keyTag: 1, algorithm: 13, digestType: 2, digest: 'AB' },
    ]);
    expect(toDsRecords('example.de', { dnssec }, ['LIVE', 'PENDING'])).toHaveLength(2);
    expect(toDsRecords('example.de', {}, ['LIVE'])).toEqual([]);
  });

  it('never goes on without nameservers that exist but cannot be read', async () => {
    const resolve = jest.mocked(resolveNs);

    resolve.mockResolvedValueOnce(['NS2.example.net', 'ns1.example.net']);
    await expect(currentNameservers('example.de')).resolves.toEqual(['ns1.example.net', 'ns2.example.net']);
    resolve.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'ENOTFOUND' }));
    await expect(currentNameservers('example.de')).resolves.toEqual([]);
    resolve.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'ETIMEOUT' }));
    await expect(currentNameservers('example.de')).rejects.toMatchObject({ outcome: 'not_sent' });
  });
});
