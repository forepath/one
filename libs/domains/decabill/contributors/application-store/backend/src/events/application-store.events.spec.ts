import { checkEventData } from '@forepath/shared/backend/util-contributors';

import { APP_STORE_CONDITIONS } from '../constants/application-store-conditions.constants';

import { APP_STORE_EVENTS } from './application-store.events';

const byType = new Map(APP_STORE_EVENTS.map((entry) => [entry.type as string, entry]));

describe('events of the Application Store', () => {
  it('keep the names that webhooks are subscribed to', () => {
    expect([...byType.keys()]).toEqual([
      'app_installation.installed',
      'app_installation.updated',
      'app_installation.uninstalled',
      'app_installation.failed',
      'app_installation.taken_down',
      'app_repository.synced',
      'app_repository.sync_failed',
    ]);
    expect(APP_STORE_EVENTS.every(({ webhook, scope }) => webhook === true && scope === 'applications:read')).toBe(
      true,
    );
  });

  it('name the swarm of an application, and never its secrets', () => {
    const swarmId = '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a01';

    for (const type of ['installed', 'updated', 'uninstalled', 'failed', 'taken_down']) {
      const entry = byType.get(`app_installation.${type}`);
      const { data } = checkEventData(entry as never, { swarmId, name: 'docs', values: { PASSWORD: 'x' } });

      expect(entry?.notice?.params).toContain('swarmId');
      expect(data).toMatchObject({ swarmId, name: 'docs' });
      expect(data).not.toHaveProperty('values');
    }
  });

  it('counts applications that somebody has to look at, in the own tenant', () => {
    const [condition] = APP_STORE_CONDITIONS;

    expect(condition).toMatchObject({ name: 'app_installations_failing', scope: 'applications:read' });
    expect(condition?.select).toContain('i.tenant_id = $1');
  });
});
