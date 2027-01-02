import { dnsManagerNotices } from './dns-manager.notices';

describe('dnsManagerNotices', () => {
  const create = (isStaff: boolean) =>
    dnsManagerNotices({ isStaff: () => isStaff, serviceLink: jest.fn() } as never).events ?? {};

  it('cover every event of the backend', () => {
    expect(Object.keys(create(false)).sort()).toEqual([
      'dns_zone.activated',
      'dns_zone.expired',
      'dns_zone.expiring',
      'dns_zone.records_left',
    ]);
  });

  it('lead staff to all zones and customers to their own', () => {
    const link = (isStaff: boolean, params: object): unknown =>
      create(isStaff)['dns_zone.activated'].link?.({ params } as never);

    expect(link(true, {})).toEqual({ commands: ['/administration', 'dns-zones'] });
    expect(link(false, { zoneId: 'z1' })).toEqual({ commands: ['/addons', 'domains', 'z1'] });
  });
});
