import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SWARM_START_FORGOTTEN_SCRIPT } from '../../constants/swarm-scripts.constants';

describe('swarm-guard-scripts.utils', () => {
  describe('the deploy at work', () => {
    let root: string;

    beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), 'dcb-deploy-'));
    });

    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('starts services Swarm forgot while their server was away, and no others', () => {
      const started = (tasks: string, created: string) => {
        const file = join(root, 'started');

        rmSync(file, { force: true });
        writeFileSync(
          join(root, 'docker'),
          `#!/bin/sh
case "$1 $2" in
  'node ls') echo 'n1 Ready'; echo 'n2 Down'; echo 'n3 Ready' ;;
  'service ls') echo s1 ;;
  'service ps') printf '${tasks}' ;;
  'service inspect') echo '2027-01-01 14:51:58.886 +0000 UTC' ;;
  'inspect --type') printf '${created}' ;;
  'service update') echo "$*" >> '${file}'; exit 1 ;;
esac
`,
          { mode: 0o755 },
        );

        const { status, stderr } = spawnSync('sh', ['-c', SWARM_START_FORGOTTEN_SCRIPT], {
          env: { ...process.env, PATH: `${root}:${process.env['PATH']}` },
          encoding: 'utf8',
        });

        // One that cannot be updated does not stop the script.
        expect([status, stderr]).toEqual([0, '']);

        return existsSync(file) ? readFileSync(file, 'utf8').trim() : null;
      };
      const before = '2027-01-01 14:51:54.5 +0000 UTC\\n';
      const after = '2027-01-01 14:52:04.1 +0000 UTC\\n';
      const waits = 's1.1|t1||Running|Pending 5 minutes ago\\n';
      const start = 'service update --detach --force s1';

      expect(started(waits, before)).toBe(start);
      // The container on the server that is down counts as running until it answers again.
      expect(started(`${waits}s1.1|t0|n2|Shutdown|Running 9 minutes ago\\n`, before)).toBe(start);
      // Started before, and there is still no server for it: not again with every look.
      expect(started(waits, after)).toBeNull();
      expect(started(waits + waits, before + after)).toBeNull();
      // One of its containers runs: an update would stop it.
      expect(started(`${waits}s1.2|t2|n1|Running|Running 9 minutes ago\\n`, before)).toBeNull();
      expect(started('', before)).toBeNull();
      expect(started(`${waits}s1.1|t0|n3|Shutdown|Running 9 minutes ago\\n`, before)).toBeNull();
      expect(started('s1.1|t1|n1|Running|Preparing 9 seconds ago\\n', before)).toBeNull();
      expect(started('s1.1|t1||Shutdown|Pending 9 minutes ago\\n', before)).toBeNull();
    });
  });
});
