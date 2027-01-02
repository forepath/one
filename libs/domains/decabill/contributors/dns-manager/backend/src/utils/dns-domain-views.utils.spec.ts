import { isDeletableBy, readOnlyReasonOf, removalAtOf, removalDate, subdomainView } from './dns-domain-views.utils';

const DAY = 24 * 60 * 60_000;
const ADDED = new Date('2026-12-01T00:00:00Z');
const after = (days: number): Date => new Date(ADDED.getTime() + days * DAY);
const zone = (overrides: object = {}) =>
  ({
    id: 'zone-1',
    name: 'example.org',
    createdBy: 'customer',
    createdAtProvider: true,
    status: 'pending',
    ownerUserId: 'user-1',
    createdAt: ADDED,
    expiryWarnedAt: after(23),
    ...overrides,
  }) as never;
const grant = (overrides: object = {}) =>
  ({ id: 'grant-1', subscriptionId: 'sub-1', access: 'write', label: 'acme', createdAt: ADDED, ...overrides }) as never;
const STATE = { available: true, allowDnsAccounts: false, defaultAccess: 'write' } as never;

describe('removalDate', () => {
  it('leaves the full time and at least a week after the announcement', () => {
    expect(removalDate(ADDED, after(23), 30)).toEqual(after(30));
    expect(removalDate(ADDED, after(40), 30)).toEqual(after(47));
  });
});

describe('removalAtOf', () => {
  it('is only set for unused domains of customers', () => {
    expect(removalAtOf(zone(), [], 30)).toBe(after(30).toISOString());
    expect(removalAtOf(zone(), [], 0)).toBeNull();
    expect(removalAtOf(zone(), [grant()], 30)).toBeNull();
    expect(removalAtOf(zone({ createdBy: 'admin' }), [], 30)).toBeNull();
    expect(removalAtOf(zone({ status: 'active' }), [], 30)).toBeNull();
    expect(removalAtOf(zone({ createdAtProvider: false }), [], 30)).toBeNull();
  });
});

describe('readOnlyReasonOf', () => {
  const suspended = new Map([['sub-1', [{ suspendedAt: ADDED }]]]) as never;

  it('names the strictest reason first', () => {
    expect(readOnlyReasonOf([grant({ access: 'read' })], suspended, STATE, null)).toBe('suspended');
    expect(readOnlyReasonOf([grant({ access: 'read' })], new Map(), STATE, null)).toBe('access');
    expect(readOnlyReasonOf([grant()], new Map(), STATE, { status: 'invalid' } as never)).toBe('account');
    expect(readOnlyReasonOf([], new Map(), STATE, { status: 'valid' } as never)).toBe('unavailable');
    expect(readOnlyReasonOf([], new Map(), STATE, null)).toBeNull();
  });
});

describe('isDeletableBy', () => {
  it('is only true for the customer who added the domain', () => {
    expect(isDeletableBy(zone(), 'user-1')).toBe(true);
    expect(isDeletableBy(zone(), 'user-2')).toBe(false);
    expect(isDeletableBy(zone({ createdBy: 'admin' }), 'user-1')).toBe(false);
  });
});

describe('subdomainView', () => {
  it('hides what else is in the shared zone', () => {
    expect(subdomainView(grant(), zone({ nameservers: ['ns1.example'] }), new Map())).toMatchObject({
      name: 'acme.example.org',
      parentZone: 'example.org',
      nameservers: [],
      writable: false,
      readOnlyReason: 'unavailable',
    });
  });
});
