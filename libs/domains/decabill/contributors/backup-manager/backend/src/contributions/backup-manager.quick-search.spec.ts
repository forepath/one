import { BACKUP_QUICK_SEARCH } from './backup-manager.quick-search';

it('quick search of Backups finds plans and targets on their pages, with the permission of their lists', () => {
  expect(new Set(BACKUP_QUICK_SEARCH.map(({ type, page }) => `${type} ${page}`))).toEqual(
    new Set(['backup-manager.plan backups', 'backup-manager.target backup-targets']),
  );
  expect(new Set(BACKUP_QUICK_SEARCH.flatMap(({ scopes }) => scopes))).toEqual(
    new Set(['backups:read', 'backups:admin']),
  );
});
