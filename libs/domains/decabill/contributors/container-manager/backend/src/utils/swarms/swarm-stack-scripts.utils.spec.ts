import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  SWARM_STACK_FOREIGN_EXIT_CODE,
  SWARM_STACK_PARTLY_FOREIGN_EXIT_CODE,
  SWARM_STACK_STOPPING_EXIT_CODE,
} from '../../constants/swarm-exit-codes.constants';

import {
  swarmStackDeployInput,
  swarmStackDeployScript,
  swarmStackNameScript,
  swarmStackRemoveScript,
} from './swarm-stack-scripts.utils';

const SWARM = '11111111-1111-4111-8111-111111111111';

describe('swarm-stack-scripts.utils', () => {
  it('sends the stack file and variables on stdin', () => {
    const input = swarmStackDeployInput({ composeYaml: 'services: {}\n', env: [['A', 'x y\n']] });

    expect(input.split('\n')).toEqual([
      Buffer.from('services: {}\n').toString('base64'),
      `A ${Buffer.from('x y\n').toString('base64')}`,
      '',
      '',
    ]);
    expect(swarmStackDeployScript('shop', [{ service: 'web', volumeIds: [] }])).toContain(
      'docker stack deploy --detach=true --prune --with-registry-auth -c "$_dcb_file" \'shop\'',
    );
  });

  it('stops a renamed service with local data before the stack is deployed', () => {
    const script = swarmStackDeployScript('shop', [
      { service: 'web', volumeIds: [] },
      { service: 'db', volumeIds: [SWARM] },
    ]);
    const kept = Buffer.from(`shop_web\nshop_db ${SWARM}`).toString('base64');

    expect(script).toContain(kept);
    expect(script.indexOf('does not stop')).toBeGreaterThan(-1);
    expect(script.indexOf('docker service rm')).toBeGreaterThan(script.indexOf('does not stop'));
    expect(script.indexOf('_dcb_docker stack deploy')).toBeGreaterThan(script.indexOf('docker service rm'));
  });

  describe('the deploy at work', () => {
    let root: string;
    const deploy = (
      services: Parameters<typeof swarmStackDeployScript>[1],
      docker: string,
      env: Array<[string, string]>,
    ) => {
      writeFileSync(join(root, 'docker'), `#!/bin/sh\n${docker}\n`, { mode: 0o755 });

      return spawnSync('sh', ['-c', swarmStackDeployScript('shop', services)], {
        input: swarmStackDeployInput({ composeYaml: 'services: {}\n', env }),
        encoding: 'utf8',
        env: { ...process.env, PATH: `${root}:${process.env['PATH']}`, LOG: join(root, 'log') },
      });
    };
    const log = () => readFileSync(join(root, 'log'), 'utf8').trim().split('\n');

    beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), 'dcb-deploy-'));
    });

    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('gives every variable to Docker as it was written, whatever it is called', () => {
      const names = ['V', 'K', 'F', 'S', 'N', 'C', 'i', 'T', 'E'];
      const show = names.map((name) => `${name}=$${name}`).join(' ');

      expect(
        deploy(
          [{ service: 'web', volumeIds: [] }],
          `case "$1 $2" in 'stack deploy') echo "${show}" > "$LOG" ;; esac`,
          names.map((name) => [name, `value ${name}`]),
        ).status,
      ).toBe(0);
      expect(log()).toEqual([names.map((name) => `${name}=value ${name}`).join(' ')]);
    });

    it('stops every service that loses a volume before anything starts, and removes only those that are gone', () => {
      const other = SWARM.replace(/^./, 'f');
      const mounts = (id: string) => `[{"device":"/var/lib/decabill/volumes/${id}/mount"}]`;
      const docker = `case "$1 $2 $*" in
        'service ls '*) echo keeps; echo loses; echo gone; echo plain ;;
        'service inspect '*Mounts*keeps) echo '${mounts(SWARM)}' ;;
        'service inspect '*Mounts*loses) echo '${mounts(other)}' ;;
        'service inspect '*Mounts*gone) echo '${mounts(SWARM)}' ;;
        'service inspect '*Mounts*plain) echo null ;;
        'service inspect '*) for last; do :; done; echo "shop_$last" ;;
        'service ps '*) echo 'Shutdown 1 second ago' ;;
        'service update '*|'service rm '*|'stack deploy '*) echo "$1 $2 $(for last; do :; done; echo "$last")" >> "$LOG" ;;
      esac`;

      expect(
        deploy(
          [
            { service: 'keeps', volumeIds: [SWARM] },
            { service: 'loses', volumeIds: [] },
            { service: 'new', volumeIds: [other] },
          ],
          docker,
          [],
        ),
      ).toMatchObject({ status: 0, stderr: '' });
      expect(log()).toEqual(['service update loses', 'service update gone', 'service rm gone', 'stack deploy shop']);
    });

    it('starts services that gave up again, and leaves the others alone', () => {
      const docker = `case "$1 $2 $*" in
        'service ls '*) echo gaveup; echo runs; echo off; echo endless ;;
        'service inspect '*' gaveup '*Mounts*) echo '2 1 [{"device":"/var/lib/decabill/volumes/${SWARM}/mount"}]' ;;
        'service inspect '*' runs '*Mounts*) echo '2 1 [{"device":"/var/lib/decabill/volumes/${SWARM}/mount"}]' ;;
        'service inspect '*' off '*Mounts*) echo '2 0 [{"device":"/var/lib/decabill/volumes/${SWARM}/mount"}]' ;;
        'service inspect '*' endless '*Mounts*) echo ' 1 [{"device":"/var/lib/decabill/volumes/${SWARM}/mount"}]' ;;
        'service inspect '*Mounts*) echo null ;;
        'service inspect '*) echo "shop_$3" ;;
        'service ps '*' runs '*) echo Shutdown; echo Running ;;
        'service ps '*) echo Shutdown ;;
        'service update '*|'stack deploy '*) echo "$1 $2 $(for last; do :; done; echo "$last")" >> "$LOG" ;;
      esac`;

      expect(deploy([], docker, [])).toMatchObject({ status: 0, stderr: '' });
      expect(log()).toEqual(['stack deploy shop', 'service update shop_gaveup']);
    });

    it('finds stacks that were deployed by hand, and removes only what belongs to the add-on', () => {
      const removed = join(root, 'removed');
      const run = (script: string, docker: string) => {
        rmSync(removed, { force: true });
        writeFileSync(join(root, 'docker'), `#!/bin/sh\n${docker}\n`, { mode: 0o755 });

        const { status, stdout } = spawnSync('sh', ['-c', script], {
          env: { ...process.env, PATH: `${root}:${process.env['PATH']}` },
          encoding: 'utf8',
        });

        return [status, stdout.trim(), existsSync(removed)];
      };
      const names = (stacks: string, services: string) =>
        run(
          swarmStackNameScript('shop'),
          `case "$1 $*" in 'stack '*) printf '${stacks}' ;; *'label=com.docker.stack.namespace=shop') printf '${services}' ;; *) exit 1 ;; esac`,
        );

      expect(names('shop\\nblog\\n', '')).toEqual([0, 'taken', false]);
      expect(names('', 'abc\\n')).toEqual([0, 'taken', false]);
      // Services of shop_test begin with shop_ as well.
      expect(names('shop2\\nshop_test\\n', '')).toEqual([0, 'free', false]);
      expect(run(swarmStackNameScript('shop'), 'exit 1')[0]).toBe(1);

      const remove = (labels: string) =>
        run(
          swarmStackRemoveScript('shop', { module: 'application-store', ref: 'inst-1' }),
          `case "$1 $2" in 'service ls') echo a; echo b ;; 'service inspect') printf '${labels}' ;; 'stack ls') echo shop ;; 'stack rm') touch '${removed}' ;; esac`,
        );

      expect(remove('application-store/inst-1\\napplication-store/inst-1\\n')).toEqual([0, '', true]);
      expect(remove('application-store/inst-1\\n/\\n')).toEqual([SWARM_STACK_PARTLY_FOREIGN_EXIT_CODE, '', false]);
      expect(remove('application-store/inst-2\\n')).toEqual([SWARM_STACK_FOREIGN_EXIT_CODE, '', false]);
    });

    it('waits for the containers of a removed stack, but not for those on a server that is down', () => {
      const remove = (tasks: string) => {
        writeFileSync(
          join(root, 'docker'),
          `#!/bin/sh\ncase "$1 $2" in 'node ls') echo 'n1 Ready'; echo 'n2 Down' ;; 'stack ps') printf '${tasks}' ;; esac\n`,
          { mode: 0o755 },
        );

        return spawnSync('sh', ['-c', swarmStackRemoveScript('shop')], {
          env: { ...process.env, PATH: `${root}:${process.env['PATH']}` },
        }).status;
      };

      expect(remove('n1 Running 2 minutes ago\\n')).toBe(SWARM_STACK_STOPPING_EXIT_CODE);
      expect(remove('n1 Shutdown 1 second ago\\nn2 Running 2 minutes ago\\n')).toBe(0);
      expect(remove('')).toBe(0);
    });
  });
});
