import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  overlayMtuOption,
  SWARM_PROBE_SCRIPT,
  SWARM_START_FORGOTTEN_SCRIPT,
  swarmInitScript,
  swarmJoinScript,
  swarmLeaveScript,
  swarmNetworksScript,
  swarmNodeRemoveScript,
  swarmNodeUpdateScript,
  swarmRecoverScript,
  swarmServiceLogsScript,
  swarmServiceScaleScript,
  SWARM_STACK_STOPPING_EXIT_CODE,
  SWARM_STACK_FOREIGN_EXIT_CODE,
  SWARM_STACK_PARTLY_FOREIGN_EXIT_CODE,
  swarmStackDeployInput,
  swarmStackDeployScript,
  swarmStackNameScript,
  swarmStackRemoveScript,
  swarmTokenScript,
} from './container-swarm-scripts.utils';

const SWARM = '11111111-1111-4111-8111-111111111111';
const NODE = 'nbl4cs7p7qqj1qsuy71vl6pmr';

describe('container-swarm-scripts.utils', () => {
  it('binds a new swarm to the Interconnect address and refuses hosts in a swarm', () => {
    const script = swarmInitScript({ swarmId: SWARM, address: '10.200.0.1', pool: '10.210.0.0/16', mtu: 1370 });

    expect(script).toContain(
      'docker swarm init --advertise-addr 10.200.0.1 --listen-addr 10.200.0.1:2377 --data-path-addr 10.200.0.1 --default-addr-pool 10.210.0.0/16 --default-addr-pool-mask-length 24',
    );
    expect(script.indexOf('exit 43')).toBeLessThan(script.indexOf('docker swarm init'));
    // No wildcard inside a set: nftables 1.0.2 (Ubuntu 22.04) refuses it.
    expect(script).not.toMatch(/\{[^{}\n]*"dic-\*"/);
    const rules = ['iifname "dic-*" accept', 'iifname "lo" accept', 'udp dport 4789 drop'].map((rule) =>
      script.indexOf(rule),
    );

    expect(rules[0]).toBeGreaterThan(0);
    expect([...rules].sort((a, b) => a - b)).toEqual(rules);
    expect(script).toContain('com.docker.network.driver.mtu=1370 docker_gwbridge');
  });

  it('joins with the token from stdin only', () => {
    const script = swarmJoinScript({ swarmId: SWARM, address: '10.200.0.2', managerAddress: '10.200.0.1', mtu: 1370 });

    expect(script.startsWith('IFS= read -r T\n')).toBe(true);
    expect(script).toContain('docker swarm join --token "$T"');
    expect(script).toContain(' 10.200.0.1:2377 ');
    expect(swarmTokenScript('manager')).toBe('docker swarm join-token -q manager');
  });

  it('adds the overhead Docker takes off again to the MTU option', () => {
    expect(overlayMtuOption(1370)).toBe(1420);
    expect(swarmNetworksScript(1370)).toContain('--ingress --opt com.docker.network.driver.mtu=1420 ingress');
  });

  it('only leaves the swarm Decabill created', () => {
    const script = swarmLeaveScript(SWARM);

    expect(script.indexOf(`[ "$M" = ${SWARM} ] || exit 0`)).toBeLessThan(script.indexOf('docker swarm leave'));
    expect(SWARM_PROBE_SCRIPT).not.toContain('docker swarm');
  });

  it('refuses values that do not belong into a command', () => {
    expect(() => swarmLeaveScript('x; rm -rf /')).toThrow();
    expect(() => swarmInitScript({ swarmId: SWARM, address: '$(id)', pool: '10.210.0.0/16', mtu: 1370 })).toThrow();
    expect(() => swarmInitScript({ swarmId: SWARM, address: '10.0.0.1', pool: 'x', mtu: 1370 })).toThrow();
    expect(() => swarmNodeRemoveScript('a b')).toThrow();
    expect(() => swarmStackDeployScript('A b', [])).toThrow();
    expect(() => swarmStackRemoveScript("x'y")).toThrow();
    expect(() => swarmServiceScaleScript(NODE, 1.5)).toThrow();
    expect(() => swarmServiceLogsScript(NODE, 100000)).toThrow();
  });

  it('changes role and availability in one step', () => {
    expect(swarmNodeUpdateScript(NODE, { role: 'worker', availability: 'drain' })).toBe(
      `docker node update --role worker --availability drain ${NODE} >/dev/null`,
    );
  });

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

  it('keeps volumes locked on a server that leaves', () => {
    const script = swarmLeaveScript(SWARM);

    // Once more after the program ended: it may have opened one meanwhile.
    expect(script.match(/rm -f \/var\/lib\/decabill\/volumes\/\*\/mount/g)).toHaveLength(2);
    expect(script).not.toMatch(/rm -rf \/var\/lib\/decabill\/volumes/);
  });
});
