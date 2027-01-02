import type { BackupDetail } from '../types/backup-manager.types';

import { parentFolder, restoreScopes } from './backup-restore.utils';

const CONTENTS = { entireServer: true, paths: [], excludes: [], projects: [], volumes: [], applications: [] };

describe('restores', () => {
  it('offers only what the backup contains', () => {
    const backup = { contents: CONTENTS, projects: [], volumes: ['v'], dumps: [] } as unknown as BackupDetail;

    expect(restoreScopes(backup)).toEqual(['server', 'files', 'volumes']);
    expect(restoreScopes({ ...backup, contents: { ...CONTENTS, entireServer: false }, volumes: [] })).toEqual([
      'files',
    ]);
    expect([parentFolder('/etc/nginx'), parentFolder('/etc'), parentFolder('/')]).toEqual(['/etc', '/', '/']);
  });
});
