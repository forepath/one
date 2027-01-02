import { listServiceRelations } from '@forepath/decabill/backend/util-contributor-host';
import { getMetadataArgsStorage } from 'typeorm';

import backups from './backup-manager.contributor';
import { BACKUP_PAGES } from './constants/backup-pages.constants';

describe('Backups', () => {
  it('works alone, and with Containers and the Application Store on the same service', () => {
    expect(listServiceRelations(backups)).toEqual({
      optionalModules: [{ moduleKey: 'container-manager' }, { moduleKey: 'application-store' }],
    });
  });

  it('has two pages for customers and for administrators', () => {
    expect(BACKUP_PAGES.map(({ area, id, order }) => [`${area}:${id}`, order])).toEqual([
      ['customer:backups', 95],
      ['customer:backup-targets', 96],
      ['admin:backups', 95],
      ['admin:backup-targets', 96],
    ]);
  });

  it('runs one job', () => {
    expect(backups.jobs?.map(({ key }) => key)).toEqual(['backup-runner']);
  });

  it('knows all its tables, each with the tenant', () => {
    const entities = backups.entities as unknown[];
    const storage = getMetadataArgsStorage();

    expect(
      storage.tables
        .filter(({ target }) => entities.includes(target))
        .map(({ name }) => name)
        .sort(),
    ).toEqual([
      'billing_backup_plans',
      'billing_backup_restores',
      'billing_backup_runs',
      'billing_backup_sets',
      'billing_backup_targets',
    ]);
    expect(
      storage.columns.filter(({ target, options }) => entities.includes(target) && options.name === 'tenant_id'),
    ).toHaveLength(5);
  });
});
