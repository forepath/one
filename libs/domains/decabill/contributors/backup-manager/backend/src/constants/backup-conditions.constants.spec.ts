import { BACKUP_CONDITIONS } from './backup-conditions.constants';

it('conditions of Backups count plans in the tenant', () => {
  expect(BACKUP_CONDITIONS.map(({ name, severity, scope }) => [name, severity, scope])).toEqual([
    ['backups_failed', 'danger', 'backups:read'],
    ['backups_overdue', 'warning', 'backups:read'],
    ['backups_no_target', 'warning', 'backups:read'],
  ]);

  for (const { select } of BACKUP_CONDITIONS) expect(select).toContain('tenant_id = $1');
});
