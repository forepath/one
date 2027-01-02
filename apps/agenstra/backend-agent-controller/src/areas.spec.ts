import * as controller from '@forepath/agenstra/backend/feature-agent-controller';
import { getMetadataArgsStorage } from 'typeorm';

import { AREAS } from './areas';
import { CONTRIBUTORS } from './contributors';
import { createRegistrations } from './registrations';
import { typeormConfig } from './typeorm.config';

describe('AREAS', () => {
  const set = controller.checkControllerRegistrations([...CONTRIBUTORS, ...AREAS]);

  it('fit together with the contributors', () => {
    expect(set.leftOut).toEqual([]);
    expect(AREAS.map(({ key, kind }) => `${kind} ${key}`)).toEqual([
      'area settings',
      'area notifications',
      'area notification-delivery',
      'area search-index',
      'area workspaces',
      'area provisioning',
      'area statistics',
      'area search',
    ]);
  });

  it('run in the application after the contributors, and the packages come last', () => {
    expect(createRegistrations().registrations.map(({ key }) => key)).toEqual(
      [...CONTRIBUTORS, ...AREAS, { key: 'packages' }].map(({ key }) => key),
    );
  });

  it('bring their tables along', () => {
    const tables = getMetadataArgsStorage().tables.filter(({ target }) =>
      AREAS.some(({ entities = [] }) => (entities as unknown[]).includes(target)),
    );

    expect(typeormConfig.entities).toEqual(expect.arrayContaining(AREAS.flatMap(({ entities = [] }) => entities)));
    expect(tables.map(({ name }) => name).sort()).toEqual([
      'client_isolation_snapshots',
      'controller_settings_overrides',
      'email_deliveries',
      'in_app_notification_recipients',
      'in_app_notifications',
      'provisioning_references',
      'webhook_deliveries',
      'webhook_endpoints',
    ]);
  });

  it('leave no table of the feature library out (missing ones fail at runtime with "No metadata")', () => {
    const registered = new Set(typeormConfig.entities as unknown[]);
    const exported = new Set<unknown>(Object.values(controller));
    const missing = getMetadataArgsStorage().tables.filter(
      ({ target }) => exported.has(target) && !registered.has(target),
    );

    expect(missing.map(({ target }) => (target as { name: string }).name)).toEqual([]);
    expect(registered.size).toBe((typeormConfig.entities as unknown[]).length);
  });

  it('do not use the name of a job twice', () => {
    const names = [...controller.CONTROLLER_JOBS, ...set.queueJobs].map(({ name }) => name);

    expect(new Set(names).size).toBe(names.length);
  });
});
