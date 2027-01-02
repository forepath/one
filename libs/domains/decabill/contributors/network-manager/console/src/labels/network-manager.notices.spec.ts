import { networkManagerNotices } from './network-manager.notices';

describe('networkManagerNotices', () => {
  const context = { isStaff: () => false, serviceLink: jest.fn((_, tab) => ({ commands: ['/service', tab] })) };
  const notices = networkManagerNotices(context);
  const message = (presenter: { message: unknown } | undefined, params: object): unknown =>
    typeof presenter?.message === 'function' ? presenter.message({ params } as never, {} as never) : presenter?.message;

  it('cover every event and code of the backend', () => {
    expect(Object.keys(notices.events ?? {})).toEqual([
      'network_change.applied',
      'network_change.rolled_back',
      'firewall_rule.created',
      'firewall_rule.deleted',
    ]);
    expect(Object.keys(notices.codes ?? {})).toEqual([
      'network_manager.ips_inactive',
      'network_manager.ips_setup_failed',
      'network_manager.preset_failed',
      'network_manager.ips_inactive.resolved',
      'network_manager.ips_setup_failed.resolved',
      'network_manager.preset_failed.resolved',
    ]);
  });

  it('name the firewall and the preset', () => {
    expect(message(notices.events?.['firewall_rule.created'], { backend: 'ufw' })).toBe(
      'A firewall rule was added (ufw).',
    );
    expect(message(notices.codes?.['network_manager.preset_failed'], { preset: 'Web' })).toBe(
      'The preset Web could not be applied to this server. The rollout stopped here.',
    );
    expect(message(notices.codes?.['network_manager.ips_inactive.resolved'], {})).toBe(
      'Attacks on this server are detected again.',
    );
  });

  it('open the tab of the service', () => {
    for (const presenter of [...Object.values(notices.events ?? {}), ...Object.values(notices.codes ?? {})]) {
      expect(presenter.link?.({ params: {} } as never)).toEqual({ commands: ['/service', 'network-manager'] });
    }
  });
});
