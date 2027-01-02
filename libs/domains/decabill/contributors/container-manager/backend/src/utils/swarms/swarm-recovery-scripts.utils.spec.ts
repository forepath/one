import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { swarmRecoverScript } from './swarm-recovery-scripts.utils';

const SWARM = '11111111-1111-4111-8111-111111111111';
const NODE = 'nbl4cs7p7qqj1qsuy71vl6pmr';

describe('swarm-recovery-scripts.utils', () => {
  describe('the recovery at work', () => {
    let root: string;
    let output: string;
    const note = () =>
      existsSync(join(root, 'recovery')) ? readFileSync(join(root, 'recovery'), 'utf8').trim() : null;
    /** `leader`: a shell condition for `docker node ls`; `votes`: managers Docker counts. */
    const recover = (
      docker: { leader: string; votes?: number; init?: string; info?: string; restart?: string },
      start = true,
    ) => {
      const script = `case "$1 $2 $*" in
        'info '*) ${docker.info ?? `echo 'true ${NODE}'`} ;;
        'node ls '*) ${docker.leader} ;;
        'node inspect '*) ${Array.from({ length: docker.votes ?? 1 }, () => 'echo x').join('; ')} ;;
        'swarm init '*) echo init >> "$LOG"; ${docker.init ?? 'true'} ;;
        'ps '*) printf 'web \\ntask abc\\njob \\n' ;;
        'inspect '*) case "$*" in *job) echo false ;; *) echo true ;; esac ;;
        'start '*) echo "$1 $2" >> "$LOG" ;;
      esac`;
      const systemctl = `case "$1" in
        show) cat '${join(root, 'boots')}' ;;
        restart) echo "restart" >> "$LOG"; ${docker.restart ?? `echo 2 > '${join(root, 'boots')}'`} ;;
      esac`;

      writeFileSync(join(root, 'docker'), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
      writeFileSync(join(root, 'systemctl'), `#!/bin/sh\n${systemctl}\n`, { mode: 0o755 });

      const { status, stdout } = spawnSync(
        'sh',
        [
          '-c',
          swarmRecoverScript({ swarmId: SWARM, nodeId: NODE, address: '10.0.0.1', run: 7, start })
            .replaceAll('/etc/decabill/swarm', root)
            .replace(/\+ \d+\)\)/g, '+ 0))')
            .replaceAll('sleep 5', 'true'),
        ],
        { encoding: 'utf8', env: { ...process.env, PATH: `${root}:${process.env['PATH']}`, LOG: join(root, 'log') } },
      );

      output = stdout;

      return status;
    };
    const inits = () =>
      existsSync(join(root, 'log')) ? readFileSync(join(root, 'log'), 'utf8').trim().split('\n') : [];
    const started = () => `[ -s "$LOG" ]`;

    beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), 'dcb-recover-'));
      writeFileSync(join(root, 'id'), `${SWARM} ${NODE}\n`);
      writeFileSync(join(root, 'boots'), '1\n');
    });

    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('starts the swarm once and waits for its leader, however often it is repeated', () => {
      expect(recover({ leader: 'false' })).toBe(54);
      expect(note()).toBe('7 started');
      expect(recover({ leader: 'false' })).toBe(54);
      expect(recover({ leader: 'false' }, false)).toBe(54);
      expect(inits()).toEqual(['init']);
      expect(recover({ leader: 'true', votes: 3 }, false)).toBe(0);
    });

    it('starts nothing when the others can decide, or when they already do', () => {
      expect(recover({ leader: 'false' }, false)).toBe(55);
      expect(recover({ leader: 'true', votes: 3 })).toBe(50);
      expect(inits()).toEqual([]);
      expect(note()).toBeNull();
    });

    it('tells a failed start from one Docker finished after all', () => {
      expect(recover({ leader: 'false', init: 'exit 1' })).toBe(1);
      expect(note()).toBeNull();
      rmSync(join(root, 'log'));
      expect(recover({ leader: started(), init: 'exit 1' })).toBe(0);
    });

    it('restarts Docker once, and brings back single containers that would stay off', () => {
      expect(recover({ leader: started() })).toBe(0);
      expect(inits()).toEqual(['init', 'restart', 'start job']);
      expect(note()).toBe('7 restarted');
      expect(recover({ leader: 'true', votes: 3 })).toBe(0);
      // No leader for a moment: nothing is started a second time.
      expect(recover({ leader: 'false' })).toBe(54);
      expect(inits()).toHaveLength(3);
    });

    it('goes on after an interruption: no second restart, and the containers of before', () => {
      // Docker is back, but has no leader yet.
      expect(recover({ leader: `${started()} && grep -q 1 '${join(root, 'boots')}'` })).toBe(54);
      expect(note()).toBe('7 started');
      expect(recover({ leader: 'true' })).toBe(0);
      expect(inits()).toEqual(['init', 'restart', 'start job']);
      expect(existsSync(join(root, 'recovery-containers'))).toBe(false);
    });

    it('recovers the swarm even when Docker cannot be restarted', () => {
      expect(recover({ leader: started(), restart: 'exit 1' })).toBe(0);
      expect(output).toBe('docker-not-restarted\nrecovered\n');
      expect(note()).toBe('7 restarted');
    });

    it('does not know the state while Docker itself does not answer', () => {
      expect(recover({ leader: 'false', info: 'exit 1' })).toBe(54);
    });
  });
});
