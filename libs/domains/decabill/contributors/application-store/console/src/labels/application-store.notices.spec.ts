import type { DecabillNotificationContext } from '@forepath/decabill/frontend/util-contributor-host';
import type { ServerNotificationEvent } from '@forepath/shared/frontend/util-contributor-ui';

import { applicationStoreNotices } from './application-store.notices';

describe('applicationStoreNotices', () => {
  it('lead to the swarm and name it', () => {
    let staff = false;
    const { codes: presenters = {} } = applicationStoreNotices({
      isStaff: () => staff,
      serviceLink: () => ({ commands: ['/subscriptions', 'sub-1', 'services', 'item-1'] }),
    } as unknown as DecabillNotificationContext);
    const event = (type: string, params: Record<string, string>) =>
      ({ id: 'e', type, severity: 'info', occurredAt: '', params, source: 'platform' }) as ServerNotificationEvent;
    const message = (type: string, params: Record<string, string>) => {
      const value = presenters[type].message;

      return typeof value === 'function' ? value(event(type, params), {} as never) : value;
    };
    const onServer = { subscriptionId: 'sub-1', itemId: 'item-1' };
    const types = ['installed', 'updated', 'uninstalled', 'failed', 'taken_down'].map(
      (name) => `app_installation.${name}`,
    );

    for (const type of types) {
      staff = false;
      expect(presenters[type].link?.(event(type, { swarmId: 'swarm-1' }))).toEqual({
        commands: ['/addons', 'swarms', 'swarm-1'],
        queryParams: { tab: 'applications' },
      });
      expect(message(type, { swarmId: 'swarm-1' })).not.toContain('service');
      expect(presenters[type].link?.(event(type, onServer))?.commands).toContain('services');
      staff = true;
      expect(presenters[type].link?.(event(type, { swarmId: 'swarm-1' }))?.commands.join('/')).toContain(
        'administration',
      );
    }

    expect(message('app_installation.failed', { swarmId: 'swarm-1' })).toContain('swarm');
    expect(message('app_installation.uninstalled', { swarmId: 'swarm-1' })).toContain('swarm');
    expect(message('app_installation.failed', onServer)).not.toContain('swarm');
  });

  it('leads staff to the repositories', () => {
    const { codes = {} } = applicationStoreNotices({ isStaff: () => true } as DecabillNotificationContext);

    for (const type of ['app_repository.synced', 'app_repository.sync_failed']) {
      expect(codes[type].link?.({} as ServerNotificationEvent)).toEqual({
        commands: ['/administration', 'extensions', 'template-repositories'],
      });
    }
  });
});
