import { backupInput } from '../../testing/backup-script-inputs.testing';

import { escapeResticPattern } from './backup-restic-patterns.utils';
import { buildBackupRunScript } from './backup-run-script.utils';

describe('patterns of restic', () => {
  it('quotes names and paths', () => {
    expect(buildBackupRunScript(backupInput)).toContain(`'/srv/it'\\''s; rm -rf /'`);
    expect(escapeResticPattern('/srv/[x]*?\\')).toBe('/srv/\\[x\\]\\*\\?\\\\');
    expect(escapeResticPattern('/srv/$HOME ')).toBe('/srv/$$HOME[ ]');
  });
});
