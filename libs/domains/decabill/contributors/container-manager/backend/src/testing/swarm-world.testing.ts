/** Servers with Docker that only exist in memory, for the specs of swarms. */
import { randomUUID } from 'node:crypto';

import {
  SWARM_RECOVER_WORKING_EXIT_CODE,
  SWARM_RECOVER_NOT_STARTED_EXIT_CODE,
  SWARM_TAKEN_BACK_EXIT_CODE,
} from '../constants/swarm-exit-codes.constants';
import {
  SWARM_START_FORGOTTEN_SCRIPT,
  SWARM_STATE_SCRIPT,
  SWARM_HOST_STATUS_SCRIPT,
  SWARM_DEMOTED_SCRIPT,
  SWARM_ROTATE_TOKENS_SCRIPT,
  SWARM_STACK_CONFIG_SCRIPT,
  SWARM_SERVICE_NAMES_SCRIPT,
  SWARM_SERVICES_SCRIPT,
} from '../constants/swarm-scripts.constants';
import type { ContainerSwarmChangeEntity } from '../entities/container-swarm-change.entity';
import type { ContainerSwarmNodeEntity } from '../entities/container-swarm-node.entity';
import type { ContainerSwarmStackEntity } from '../entities/container-swarm-stack.entity';
import type { ContainerSwarmVolumeCopyEntity } from '../entities/container-swarm-volume-copy.entity';
import type { ContainerSwarmVolumeEntity } from '../entities/container-swarm-volume.entity';
import type { ContainerSwarmEntity } from '../entities/container-swarm.entity';
import { parseSwarmProbe } from '../utils/swarms/swarm-probe.utils';

import { USER } from './swarm-fixtures.testing';
import type { DockerNode, Host } from './swarm-hosts.testing';
import { runVolumeScript } from './swarm-volumes.testing';

const TOKEN = 'SWMTKN-1-secret';

interface Reply {
  code: number;
  stdout: string;
  stderr: string;
}

interface WorldServer {
  item: { id: string; hostname: string };
  subscription: { id: string; userId: string; number: string };
  name: string;
  missing: Host['missing'];
  ending: boolean;
  endsAt: null;
}

/** Servers with Docker, as far as the scripts of the swarm services need them; database tables are maps. */
export class World {
  hosts: Host[] = [];
  cluster: DockerNode[] = [];
  deployed: string[] = [];
  log: string[] = [];
  /** Every script that was run. */
  scripts: string[] = [];
  /** Servers that have not taken over the traffic policy yet. */
  withoutPolicy = new Set<string>();
  stackError: string | null = null;
  /** Stacks somebody deployed in the swarm by hand. */
  foreignStacks: string[] = [];
  /** Exit code of a demoted server that is asked whether it has stopped being a manager. */
  demoted: number | null = null;
  /** How often a manager was started again on its own. */
  recovered = 0;
  /** Exit codes of the next tries to do so. */
  recoveryCodes: number[] = [];
  /** Right after that, Docker counts the other servers as lost (only with `slowWorkers`). */
  reconnecting = false;
  slowWorkers = false;
  /** Containers of removed stacks still stop. */
  stopping = false;
  /** The stack has services of somebody else as well. */
  partlyForeign = false;
  /** Services Docker has with a volume that is to be deleted. */
  volumeServices: string[] = [];
  /** Services Swarm no longer starts. */
  stopped: string[] = [];
  /** Services Swarm forgot to start. */
  forgotten: string[] = [];
  swarmRows = new Map<string, ContainerSwarmEntity>();
  nodeRows = new Map<string, ContainerSwarmNodeEntity>();
  stackRows = new Map<string, ContainerSwarmStackEntity>();
  volumeRows = new Map<string, ContainerSwarmVolumeEntity>();
  copyRows = new Map<string, ContainerSwarmVolumeCopyEntity>();
  /** Volumes of images by reference; `null`: the image cannot be read. */
  images: Record<string, string[] | null> = {};
  /** What Docker says about a service. */
  serviceSpec: unknown = { Name: 'web', TaskTemplate: { ContainerSpec: {} } };
  changeRows: ContainerSwarmChangeEntity[] = [];
  uses = new Map<string, { memberIds: string[] }>();
  notices: string[] = [];
  resolved: string[] = [];
  /** Servers that answer although Docker shows them as down. */
  shownDown = new Set<Host>();
  /** Notices that are still open, with the server they were reported for. */
  openNotices = new Set<string>();
  published: unknown[] = [];
  private sequence = 0;

  host(name: string, extra: Partial<Host> = {}): Host {
    const index = this.hosts.length + 1;
    const host: Host = {
      id: randomUUID(),
      subscriptionId: randomUUID(),
      address: `10.200.0.${index}`,
      up: true,
      missing: [],
      ending: false,
      member: true,
      docker: { state: 'inactive', nodeId: null, marker: null },
      volumes: new Map(),
      earlier: [],
      ...extra,
    };

    void name;
    this.hosts.push(host);

    return host;
  }

  assign(
    host: Host,
    role: 'manager' | 'worker',
  ): { subscriptionId: string; itemId: string; role: 'manager' | 'worker' } {
    return { subscriptionId: host.subscriptionId, itemId: host.id, role };
  }

  server(host: Host): WorldServer {
    return {
      item: { id: host.id, hostname: `host-${host.address}` },
      subscription: { id: host.subscriptionId, userId: USER, number: `SUB-${host.address}` },
      name: `host-${host.address}`,
      missing: host.missing,
      ending: host.ending,
      endsAt: null,
    };
  }

  run(host: Host, script: string, input?: string): Reply {
    this.scripts.push(script);

    if (!host.up) throw new Error('ECONNREFUSED');

    const ok = (stdout = ''): Reply => ({ code: 0, stdout, stderr: '' });
    const fail = (stderr: string, code = 1): Reply => ({ code, stdout: '', stderr });
    const own = this.cluster.find((node) => node.host === host);
    const managers = this.cluster.filter((node) => node.voter);
    const reached = managers.filter((node) => node.host.up && (node === own || (!node.host.cut && !host.cut)));
    const majority = reached.length > managers.length / 2;
    const manages = !!own?.voter && majority;
    const nodeId = /\b(node\d{17,26}x)\b/.exec(script)?.[1];
    const node = this.cluster.find((entry) => entry.id === nodeId);

    if (script === SWARM_HOST_STATUS_SCRIPT) {
      return ok(
        [
          '@@swarm',
          JSON.stringify({
            LocalNodeState: host.docker.state,
            NodeID: host.docker.nodeId ?? '',
            ControlAvailable: !!own?.voter && own.role === 'manager',
            RemoteManagers: managers.map(({ id }) => ({ NodeID: id })),
          }),
          '@@marker',
          host.docker.marker ? `${host.docker.marker} ${host.docker.nodeId}` : '',
          '@@leader',
          ...(manages ? ['yes'] : []),
        ].join('\n'),
      );
    }

    if (script === SWARM_DEMOTED_SCRIPT) {
      const code = this.demoted ?? 0;

      if (code === 255) throw new Error('ECONNREFUSED');

      return code ? fail('', code) : ok();
    }

    if (script === 'docker info >/dev/null 2>&1') return ok();

    if (script.includes(`exit ${SWARM_RECOVER_NOT_STARTED_EXIT_CODE}`)) {
      return manages ? fail('', SWARM_RECOVER_WORKING_EXIT_CODE) : fail('', SWARM_RECOVER_NOT_STARTED_EXIT_CODE);
    }

    if (script.includes('--force-new-cluster')) {
      const code = this.recoveryCodes.shift();

      if (code) return fail('', code);

      if (manages) return fail('The managers have a majority again', SWARM_RECOVER_WORKING_EXIT_CODE);

      this.recovered += 1;
      this.reconnecting = this.slowWorkers;
      this.log.push('recover');

      for (const node of this.cluster) node.voter = node === own;

      return ok('recovered');
    }

    if (script.includes('grep -cx ready')) {
      this.log.push('reconnect');
      this.reconnecting = false;

      return ok();
    }

    if (script.includes('{{with .ManagerStatus}}{{.Reachability}}')) {
      if (own?.voter && !host.cut) return fail('', SWARM_TAKEN_BACK_EXIT_CODE);

      if (!script.includes('swarm leave')) return ok();
    }

    if (script.includes('docker swarm init')) {
      this.log.push('init');

      return ok(`cluster-1 ${this.enter(host, 'manager', script).id}`);
    }

    if (script.includes('docker swarm join --token')) {
      const [token, role] = (input ?? '').trim().split('/');

      this.log.push('join');

      if (token !== TOKEN) return fail('invalid join token');

      return ok(this.enter(host, role as string, script).id);
    }

    if (script.includes('swarm leave --force')) {
      if (host.docker.marker && script.includes(host.docker.marker)) {
        host.docker = { state: 'inactive', nodeId: null, marker: null };
        this.log.push('leave');
      }

      return ok();
    }

    const volume = runVolumeScript(this, host, script);

    if (volume !== null) return typeof volume === 'number' ? fail('', volume) : ok(volume);

    if (!manages) return fail('Error response from daemon: The swarm does not have a leader');

    if (script === SWARM_STATE_SCRIPT) return ok(this.state());

    if (script === SWARM_START_FORGOTTEN_SCRIPT) {
      this.log.push(`start ${this.forgotten.splice(0).join(' ')}`);

      return ok();
    }

    if (script === SWARM_SERVICES_SCRIPT) return ok('@@services\n@@tasks\n@@nodes\n');

    if (script === SWARM_ROTATE_TOKENS_SCRIPT) {
      this.log.push('rotate');

      return ok();
    }

    if (script.startsWith('docker swarm join-token')) return ok(`${TOKEN}/${script.split(' ').pop()}\n`);

    if (script === SWARM_STACK_CONFIG_SCRIPT) {
      return ok(Buffer.from((input ?? '').split('\n')[0] as string, 'base64').toString());
    }

    if (script.startsWith('docker service inspect --format')) return ok(JSON.stringify(this.serviceSpec));

    if (script.startsWith('docker node update --label') && node) {
      for (const [, kind, id] of script.matchAll(/--label-(add|rm) io\.decabill\.volume\.([0-9a-f-]{36})/g)) {
        if (kind === 'add') node.labels.add(id as string);
        else node.labels.delete(id as string);

        this.log.push(`pin ${kind} ${this.hosts.indexOf(node.host)}`);
      }

      return ok();
    }

    if (script.includes('docker node update --role worker') && script.includes('{{.Spec.Role}}')) {
      if (node) {
        node.role = 'worker';
        node.voter = false;
        this.log.push('--role worker');
      }

      return ok();
    }

    if (script.startsWith('docker node update') && node) {
      node.role = /--role (\w+)/.exec(script)?.[1] ?? node.role;

      if (node.role === 'manager' && node.host.up) node.voter = true;

      node.availability = /--availability (\w+)/.exec(script)?.[1] ?? node.availability;
      this.log.push(script.replace(/^docker node update | node\d+x.*$/g, ''));

      if (node.availability === 'drain') node.tasks = 0;

      return ok();
    }

    if (script.includes('docker node rm')) {
      this.cluster = this.cluster.filter((entry) => entry.id !== nodeId);
      this.log.push('rm');

      return ok();
    }

    if (/(docker|_dcb_through) stack deploy/.test(script)) {
      this.log.push('deploy');

      if (this.stackError) return fail(this.stackError, 3);

      this.deployed.push(Buffer.from((input ?? '').split('\n')[0] as string, 'base64').toString());

      return ok();
    }

    if (script.includes('docker stack ls') && !script.includes('docker stack rm')) {
      return ok(this.foreignStacks.some((name) => script.includes(`'${name}'`)) ? 'taken' : 'free');
    }

    if (script === SWARM_SERVICE_NAMES_SCRIPT) return ok();

    if (script.includes('{{.Spec.Name}} {{json')) return ok(this.volumeServices.join('\n'));

    if (script.startsWith('docker node inspect')) {
      return ok(
        this.cluster
          .filter((entry) => script.includes(entry.id) && entry.host.up)
          .map(({ id }) => id)
          .join('\n'),
      );
    }

    if (script.includes('docker stack rm') && this.stopping) return fail('', 44);

    if (script.includes('docker stack rm') && this.partlyForeign) return fail('services that do not belong to it', 49);

    this.log.push(
      script.includes('docker stack rm') ? 'stack rm' : script.includes('network create') ? 'networks' : script,
    );

    return ok();
  }

  probe(host: Host): ReturnType<typeof parseSwarmProbe> | null {
    if (!host.up) return null;

    return parseSwarmProbe(
      [
        '@@info',
        JSON.stringify({
          Swarm: { LocalNodeState: host.docker.state, NodeID: host.docker.nodeId },
          FirewallBackend: { Driver: host.docker.nftables ? 'nftables' : 'iptables' },
        }),
        '@@marker',
        host.docker.marker ? `${host.docker.marker} ${host.docker.nodeId}` : '',
        '@@routes',
        '10.200.0.0/24',
      ].join('\n'),
    );
  }

  private enter(host: Host, role: string, script: string): DockerNode {
    this.sequence += 1;
    const node = {
      id: `node${String(this.sequence).padStart(20, '0')}x`,
      host,
      role,
      availability: 'active',
      tasks: 0,
      labels: new Set<string>(),
      voter: role === 'manager',
    };

    host.docker = {
      state: 'active',
      nodeId: node.id,
      marker: /printf '%s\\n' ([0-9a-f-]{36})/.exec(script)?.[1] ?? null,
    };
    this.cluster.push(node);

    return node;
  }

  private state(): string {
    return [
      '@@nodes',
      ...this.cluster.map((node) =>
        JSON.stringify({
          ID: node.id,
          Description: { Hostname: `host-${node.host.address}` },
          Status: {
            State:
              node.host.up &&
              !this.shownDown.has(node.host) &&
              !node.host.cut &&
              node.host.docker.nodeId === node.id &&
              !(this.reconnecting && !node.voter)
                ? 'ready'
                : 'down',
            Addr: node.host.address,
          },
          Spec: {
            Role: node.role,
            Availability: node.availability,
            Labels: Object.fromEntries([...node.labels].map((id) => [`io.decabill.volume.${id}`, '1'])),
          },
          ...(node.voter ? { ManagerStatus: { Reachability: node.host.up ? 'reachable' : 'unreachable' } } : {}),
        }),
      ),
      '@@tasks',
      ...this.cluster.map((node) => `${node.id} ${node.tasks}`),
      '@@ports',
      '@@stacks',
      '@@stopped',
      ...this.stopped,
      '@@forgotten',
      ...this.forgotten,
    ].join('\n');
  }
}
