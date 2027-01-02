import { domainManagerNotices } from './domain-manager.notices';

describe('domainManagerNotices', () => {
  const create = (isStaff: boolean) =>
    domainManagerNotices({ isStaff: () => isStaff, serviceLink: jest.fn() } as never).events ?? {};

  it('cover every event of the backend', () => {
    expect(Object.keys(create(false)).sort()).toEqual([
      'domain.activated',
      'domain.ended',
      'domain.expired',
      'domain.expiring',
      'domain.failed',
      'domain.renewal_failed',
      'domain.renewed',
      'domain.transfer_out',
      'domain.verification_required',
    ]);
  });

  it('name the domain, and why an order was refused', () => {
    const message = (type: string, params: object): unknown => {
      const text = create(false)[type].message;

      return typeof text === 'function' ? text({ params } as never, {} as never) : text;
    };

    expect(message('domain.renewed', { name: 'a.com', expiresAt: '2027-12-30T12:00:00.000Z' })).toBe(
      'The domain a.com is renewed until Dec 30, 2027.',
    );
    expect(message('domain.failed', { name: 'a.com', errorCode: 'not_available' })).toContain(
      'The domain a.com could not be ordered. ',
    );
  });

  it('lead staff to all domains and customers to their own', () => {
    const link = (isStaff: boolean, params: object): unknown =>
      create(isStaff)['domain.activated'].link?.({ params } as never);

    expect(link(true, {})).toEqual({ commands: ['/administration/extensions', 'registered-domains'] });
    expect(link(false, { domainId: 'd1' })).toEqual({ commands: ['/addons', 'registered-domains', 'd1'] });
  });
});
