/** Swarm services over servers, Docker and tables that only exist in memory. */
import { randomUUID } from 'node:crypto';

import { PortClaimsService } from '../../../../contributor-host/port-claims.service';
import type { ContainerSwarmChangeEntity } from '../../entities/container-swarm-change.entity';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmStackEntity } from '../../entities/container-swarm-stack.entity';
import type { ContainerSwarmVolumeCopyEntity } from '../../entities/container-swarm-volume-copy.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmEventsService, type SwarmActor } from '../../services/container-swarm-events.service';
import { ContainerSwarmReconcilerService } from '../../services/container-swarm-reconciler.service';
import { ContainerSwarmRecoveryService } from '../../services/container-swarm-recovery.service';
import { ContainerSwarmStackPreparationService } from '../../services/container-swarm-stack-preparation.service';
import { ContainerSwarmStorageService } from '../../services/container-swarm-storage.service';
import { ContainerSwarmVolumeHostsService } from '../../services/container-swarm-volume-hosts.service';
import { ContainerSwarmVolumesService } from '../../services/container-swarm-volumes.service';
import { ContainerSwarmWorkloadsService } from '../../services/container-swarm-workloads.service';
import { ContainerSwarmsService } from '../../services/container-swarms.service';
import {
  SWARM_DEMOTED_SCRIPT,
  SWARM_HOST_STATUS_SCRIPT,
  SWARM_RECOVER_NOT_STARTED_EXIT_CODE,
  SWARM_RECOVER_WORKING_EXIT_CODE,
  SWARM_ROTATE_TOKENS_SCRIPT,
  SWARM_SERVICE_NAMES_SCRIPT,
  SWARM_SERVICES_SCRIPT,
  SWARM_STACK_CONFIG_SCRIPT,
  SWARM_START_FORGOTTEN_SCRIPT,
  SWARM_STATE_SCRIPT,
  SWARM_TAKEN_BACK_EXIT_CODE,
} from '../container-swarm-scripts.utils';
import { parseSwarmProbe } from '../container-swarm-state.utils';
import { SWARM_VOLUME_STATUS_SCRIPT } from '../container-swarm-volume-scripts.utils';

import { InlineComposeFilesService } from './compose-files';

export const USER = 'user-1';
export const NETWORK = randomUUID();
const TOKEN = 'SWMTKN-1-secret';

export const actor: SwarmActor = { userId: USER, actorUserId: USER };
export const COMPOSE = 'services:\n  web:\n    image: nginx # keep\n    ports:\n      - "8080:80"\n';

export interface Host {
  id: string;
  subscriptionId: string;
  address: string;
  up: boolean;
  missing: string[];
  ending: boolean;
  member: boolean;
  docker: { state: string; nodeId: string | null; marker: string | null; nftables?: boolean };
  /** Directories of volumes by id. */
  volumes: Map<string, HostVolume>;
  /** What the search for earlier data finds: `<source> <bytes> <users>`. */
  earlier: string[];
  /** Exit code of the next attempt to create a volume. */
  createError?: number;
  /** Exit code of a look at a folder that is being deleted. */
  deletion?: number;
  /** The service ended and its server was deleted. */
  deleted?: boolean;
  /** Answers Decabill, but does not reach the other servers. */
  cut?: boolean;
  /** State of the copy of earlier data. */
  copy?: string;
}

export interface HostVolume {
  data: 'filled' | 'empty' | 'none';
  count: number;
  used: boolean;
  held: boolean;
  /** Docker has another volume with its name. */
  taken?: boolean;
  /** Running containers (of a service Docker does not know any more). */
  users: number;
  /** Note of a restore: `<time> <time of the backup>`. */
  restored?: string;
  /** Exit code when it is to be deleted: check, then the deletion itself. */
  keep?: [number, number];
  /** Seconds since 1970. */
  lastUsed?: number;
}

export interface DockerNode {
  id: string;
  host: Host;
  role: string;
  availability: string;
  tasks: number;
  labels: Set<string>;
  /** Docker counts its vote; only managers have one, and a demoted one may keep it. */
  voter: boolean;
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

  assign(host: Host, role: 'manager' | 'worker') {
    return { subscriptionId: host.subscriptionId, itemId: host.id, role };
  }

  server(host: Host) {
    return {
      item: { id: host.id, hostname: `host-${host.address}` },
      subscription: { id: host.subscriptionId, userId: USER, number: `SUB-${host.address}` },
      name: `host-${host.address}`,
      missing: host.missing,
      ending: host.ending,
      endsAt: null,
    };
  }

  run(host: Host, script: string, input?: string): { code: number; stdout: string; stderr: string } {
    this.scripts.push(script);

    if (!host.up) throw new Error('ECONNREFUSED');

    const ok = (stdout = '') => ({ code: 0, stdout, stderr: '' });
    const fail = (stderr: string, code = 1) => ({ code, stdout: '', stderr });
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

    const volume = this.onVolumes(host, script);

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

  /** The volume scripts, without the shell: text on stdout, or an exit code. */
  private onVolumes(host: Host, script: string): string | number | null {
    const id = /V=\/var\/lib\/decabill\/volumes\/([0-9a-f-]{36})/.exec(script)?.[1] ?? '';
    const volume = host.volumes.get(id);
    const index = this.hosts.indexOf(host);

    if (script === SWARM_VOLUME_STATUS_SCRIPT) {
      return [
        '@@guard',
        'ok',
        '@@volumes',
        ...[...host.volumes].map(([key, entry]) => {
          const state = entry.held
            ? 'outdated'
            : entry.taken
              ? 'name_taken'
              : entry.data === 'none'
                ? 'missing'
                : entry.data === 'empty' && entry.used
                  ? 'empty'
                  : 'ready';

          return `${key} ${state} ${entry.count} ${entry.used ? 'used' : 'new'} ${entry.held ? 'held' : 'free'} ${entry.restored ?? ''}`;
        }),
      ].join('\n');
    }

    if (script.includes('/.deleted-') && !script.includes('.State.Status}} {{with')) {
      return host.deletion || '';
    }

    if (script.includes('.State.Status}} {{with')) {
      const remove = script.includes('mv "$V" "$T"');
      const code = volume?.keep?.[remove ? 1 : 0] ?? 0;

      // The folder has another name already, only its content is still there.
      if (remove && code === 71) host.volumes.delete(id);

      if (code) return code;

      if (!remove) return String(volume?.lastUsed ?? 0);

      this.log.push(`delete ${index}`);
      host.volumes.delete(id);

      return '';
    }

    // The first two bring the program of the server along, which contains parts of the others.
    if (script.endsWith('cat "$V/count"')) {
      if (!volume || volume.data === 'none') return 69;

      if (volume.data === 'empty') return 68;

      this.log.push(`accept ${index}`);
      volume.held = false;
      volume.count = Math.max(volume.count + 1, Number(/-ge (\d+) \]; then N=/.exec(script)?.[1]));

      return String(volume.count);
    }

    if (script.includes("docker volume inspect -f '{{.Driver}} ")) {
      if (host.createError) return host.createError;

      const wanted = Number(/-ge (\d+) \]; then N=/.exec(script)?.[1] ?? 0);
      const known = volume?.count ?? 0;
      const count = wanted === 0 ? known : known >= wanted ? known + 1 : wanted;

      this.log.push(`create ${index}`);
      host.volumes.set(
        id,
        volume && !script.includes('data.$(date')
          ? { ...volume, count, held: false, data: volume.data === 'none' ? 'empty' : volume.data, used: false }
          : {
              data: host.copy === 'done' && !script.includes('data.$(date') ? 'filled' : 'empty',
              count,
              used: false,
              held: false,
              users: 0,
            },
      );

      return String(count);
    }

    if (script.includes('docker pull')) {
      const images = [...script.matchAll(/docker image inspect -f '\{\{json \.Config\}\}' (\S+)/g)].map(
        (match) => match[1],
      );

      return images
        .map((image, position) => {
          const volumes = this.images[image as string];

          return `${position} - ${volumes === null ? 'null' : JSON.stringify({ Volumes: Object.fromEntries((volumes ?? []).map((path) => [path, {}])) })}`;
        })
        .join('\n');
    }

    if (script.includes('filled() {')) return host.earlier.map((entry) => `0 ${entry}`).join('\n');

    if (script.includes('copy.source')) {
      this.log.push(`copy ${index}`);
      host.copy = 'running';

      return '';
    }

    if (script.includes('echo "$C"')) {
      const copy = host.copy ?? 'none';

      if (copy === 'failed') host.copy = undefined;

      return copy;
    }

    if (script.includes(`"$S" "$N" "$U"`)) {
      return `${volume?.data ?? 'none'} ${volume?.count ?? 0} ${volume?.users ?? 0} ${volume?.restored ?? ''}`;
    }

    if (script.includes('com.docker.swarm.service.id')) {
      return [...host.volumes]
        .filter(([key, entry]) => script.includes(key) && entry.users > 0)
        .map(([key]) => `${key} gone /old_db.1`)
        .join('\n');
    }

    if (script.includes('/hold" ]')) {
      this.log.push(`hold ${index}`);

      if (volume) volume.held = true;

      return '';
    }

    return script.includes('if [ -f "$V/meta.json" ]; then') ? '' : null;
  }

  probe(host: Host) {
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

function table<T extends { id: string }>(rows: Map<string, T>, defaults: () => Partial<T>) {
  return {
    create: async (params: Partial<T>) => {
      const row = {
        id: randomUUID(),
        createdAt: new Date(),
        updatedAt: new Date(),
        ...defaults(),
        ...params,
      } as unknown as T;

      rows.set(row.id, row);

      return { ...row };
    },
    delete: async (id: string) => void rows.delete(id),
    find: (filter: (row: T) => boolean) => [...rows.values()].filter(filter).map((row) => ({ ...row })),
    set: (id: string, patch: Partial<T>) => {
      const row = rows.get(id);

      if (row) Object.assign(row, { updatedAt: new Date() }, patch);
    },
  };
}

export function setup(world: World) {
  const swarmTable = table(
    world.swarmRows,
    () =>
      ({
        state: 'planned',
        clusterId: null,
        networksReady: false,
        addressPool: null,
        mtu: null,
        rotateTokens: false,
        dissolveForce: false,
        publishedPorts: [],
        error: null,
        startedAt: null,
        lastCheckedAt: null,
      }) as never,
  );
  const nodeTable = table(
    world.nodeRows,
    () =>
      ({
        availability: 'active',
        state: 'planned',
        reason: null,
        error: null,
        dockerNodeId: null,
        address: null,
        actualRole: null,
        leader: false,
        taskCount: 0,
        forceRemove: false,
        leavingSince: null,
        joinedAt: null,
      }) as never,
  );
  const stackTable = table(
    world.stackRows,
    () =>
      ({
        state: 'pending',
        revision: 1,
        error: null,
        lastDeployedAt: null,
        claimed: false,
        publishedPorts: [],
        waitingSince: null,
        stoppedServices: [],
      }) as never,
  );
  const volumeTable = table(
    world.volumeRows,
    () =>
      ({
        state: 'planned',
        reason: null,
        candidates: [],
        decision: null,
        placedAt: null,
        fromImage: false,
      }) as never,
  );
  const copyTable = table(
    world.copyRows,
    () =>
      ({
        state: 'creating',
        count: 0,
        used: false,
        held: false,
        restoredAt: null,
        backupAt: null,
        seenAt: null,
      }) as never,
  );
  let lock: Promise<void> = Promise.resolve();
  const volumes = {
    create: volumeTable.create,
    delete: volumeTable.delete,
    findBySwarmId: async (id: string) => volumeTable.find((row) => row.swarmId === id),
    findByIdAndSwarmId: async (id: string) => volumeTable.find((row) => row.id === id)[0] ?? null,
    patch: async (id: string, patch: object) => volumeTable.set(id, patch),
    patchUndecided: async (id: string, patch: object, seen?: ContainerSwarmVolumeEntity) => {
      const row = world.volumeRows.get(id);
      const question = (entry: ContainerSwarmVolumeEntity) =>
        JSON.stringify([entry.state, entry.reason, entry.candidates]);

      if (!row || row.decision || (seen && question(seen) !== question(row))) return false;

      volumeTable.set(id, patch);

      return true;
    },
    findCopies: async (ids: string[]) => copyTable.find((row) => ids.includes(row.volumeId)),
    createCopy: copyTable.create,
    patchCopy: async (id: string, patch: object) => copyTable.set(id, patch),
    deleteCopy: copyTable.delete,
    patchKept: async (id: string, patch: object) => {
      if (world.volumeRows.get(id)?.decision?.action === 'delete') return false;

      volumeTable.set(id, patch);

      return true;
    },
    claimDeletion: async (id: string, unused: boolean) => {
      const row = world.volumeRows.get(id);
      const { action } = row?.decision ?? {};
      const unborn = unused && !row?.placedAt;

      if (!row || (action && action !== 'delete' && !unborn) || (unused && row.users.length > 0)) return false;

      volumeTable.set(id, { decision: { action: 'delete' } });

      return true;
    },
    transaction: async (_swarmId: string, work: (repositories: object) => Promise<unknown>) => {
      const earlier = lock;
      let release = () => undefined as void;

      lock = new Promise((resolve) => (release = resolve));
      await earlier;

      const before = [world.volumeRows, world.stackRows].map((rows) => [...rows].map(([id, row]) => [id, { ...row }]));

      try {
        return await work({ volumes, stacks });
      } catch (error: unknown) {
        [world.volumeRows, world.stackRows].forEach((rows, index) => {
          rows.clear();

          for (const [id, row] of before[index] ?? []) rows.set(id as string, row as never);
        });

        throw error;
      } finally {
        release();
      }
    },
  };
  const swarms = {
    create: swarmTable.create,
    delete: async (id: string) => {
      await swarmTable.delete(id);

      for (const row of [...world.nodeRows.values()]) if (row.swarmId === id) world.nodeRows.delete(row.id);
    },
    findById: async (id: string) => swarmTable.find((row) => row.id === id)[0] ?? null,
    findByIdAndUserId: async (id: string, userId: string) =>
      swarmTable.find((row) => row.id === id && row.userId === userId)[0] ?? null,
    findByIds: async (ids: string[]) => swarmTable.find((row) => ids.includes(row.id)),
    findByUserId: async (userId: string) => swarmTable.find((row) => row.userId === userId),
    findByUserIdAndName: async (userId: string, name: string) =>
      swarmTable.find((row) => row.userId === userId && row.name === name)[0] ?? null,
    findAllIds: async () => [...world.swarmRows.keys()],
    exists: async () => world.swarmRows.size > 0,
    patch: async (id: string, patch: Partial<ContainerSwarmEntity>) => {
      if (patch.state && patch.state !== 'dissolving' && world.swarmRows.get(id)?.state === 'dissolving') return;

      swarmTable.set(id, patch);
    },
    lease: async (id: string) => world.swarmRows.has(id),
    release: async () => undefined,
  };
  const nodes = {
    create: nodeTable.create,
    delete: nodeTable.delete,
    findBySwarmIds: async (ids: string[]) => nodeTable.find((row) => ids.includes(row.swarmId)),
    findByIdAndSwarmId: async (id: string) => nodeTable.find((row) => row.id === id)[0] ?? null,
    findByItemIds: async (ids: string[]) => nodeTable.find((row) => ids.includes(row.itemId)),
    findBySubscriptionId: async (id: string) => nodeTable.find((row) => row.subscriptionId === id),
    patch: async (id: string, patch: Partial<ContainerSwarmNodeEntity>) => {
      if (patch.state && patch.state !== 'leaving' && world.nodeRows.get(id)?.state === 'leaving') return;

      nodeTable.set(id, patch);
    },
  };
  const stacks = {
    create: stackTable.create,
    delete: stackTable.delete,
    findBySwarmId: async (id: string) => stackTable.find((row) => row.swarmId === id),
    findByIdAndSwarmId: async (id: string) => stackTable.find((row) => row.id === id)[0] ?? null,
    findOwned: async (ids: string[], module: string) =>
      stackTable.find((row) => ids.includes(row.swarmId) && row.ownerModule === module),
    countBySwarmIds: async () => new Map(),
    requeue: async (stack: ContainerSwarmStackEntity, files: object = {}) => {
      Object.assign(stack, files, { state: 'pending', error: null, waitingSince: null, revision: stack.revision + 1 });
      stackTable.set(stack.id, stack);
    },
    markRemoving: async (stack: ContainerSwarmStackEntity) =>
      stackTable.set(stack.id, {
        state: 'removing',
        error: null,
        waitingSince: null,
        revision: stack.revision + 1,
      } as never),
    requeueAll: async () => {
      for (const id of world.stackRows.keys()) stackTable.set(id, { state: 'pending', claimed: false } as never);
    },
    setState: async (stack: ContainerSwarmStackEntity, state: string, extra: object = {}) =>
      stackTable.set(stack.id, { state, waitingSince: null, ...extra } as never),
    claim: async (stack: ContainerSwarmStackEntity) => {
      stack.claimed = true;
      stackTable.set(stack.id, { claimed: true } as never);
    },
    setStopped: async (id: string, stoppedServices: string[]) => stackTable.set(id, { stoppedServices } as never),
  };
  const changes = {
    create: async (change: ContainerSwarmChangeEntity) => void world.changeRows.push(change),
    findRecent: async () => [],
    deleteOlderThan: async () => undefined,
  };
  const servers = {
    find: async (_subscriptionId: string, itemId: string) => {
      const host = world.hosts.find((entry) => entry.id === itemId);

      return host && !host.deleted ? world.server(host) : null;
    },
    findAll: async (list: Array<{ itemId: string }>) =>
      new Map(
        world.hosts
          .filter((host) => !host.deleted && list.some((node) => node.itemId === host.id))
          .map((host) => [host.id, world.server(host)]),
      ),
    findByUser: async () => world.hosts.filter((host) => !host.deleted).map((host) => world.server(host)),
    findDeleted: async (_userId: string, ids: string[]) =>
      new Set(world.hosts.filter((host) => host.deleted && ids.includes(host.id)).map((host) => host.id)),
    run: async (server: { item: { id: string } }, script: string, options: { input?: string } = {}) =>
      world.run(world.hosts.find((host) => host.id === server.item.id) as Host, script, options.input),
    probe: async (server: { item: { id: string } }) =>
      world.probe(world.hosts.find((host) => host.id === server.item.id) as Host),
    isBack: () => undefined,
  };
  const interconnect = {
    listNetworks: async () => [{ id: NETWORK, userId: USER, name: 'office', ipv4Cidr: '10.200.0.0/24' }],
    findNetworks: async (ids: string[]) =>
      ids.includes(NETWORK) ? [{ id: NETWORK, userId: USER, name: 'office', ipv4Cidr: '10.200.0.0/24' }] : [],
    serverMembers: async () =>
      world.hosts
        .filter((host) => host.member)
        .map((host) => ({
          memberId: host.id,
          networkId: NETWORK,
          itemId: host.id,
          address: host.address,
          status: 'active',
        })),
    canAddMembers: async () => true,
    ensureMember: jest.fn(async (_network: string, target: { itemId: string }) => {
      (world.hosts.find((host) => host.id === target.itemId) as Host).member = true;
    }),
    effectiveMtu: async () => 1420,
    reservedCidrs: async () => ['10.200.0.0/16'],
    setUse: async (use: { ref: string; memberIds: string[] }) => {
      world.uses.set(use.ref, { memberIds: use.memberIds });
    },
    membersWithPolicy: async (members: Array<{ memberId: string }>) =>
      new Set(members.map((member) => member.memberId).filter((id) => !world.withoutPolicy.has(id))),
    removeUse: async (_module: string, ref: string) => void world.uses.delete(ref),
  };
  const sink = {
    forModule: (_module: string, { itemId }: { itemId?: string } = {}) => {
      const name = ({ code }: { code: string }) => code.split('.')[1] as string;

      return Object.assign(
        (notice: { code: string }) => {
          world.notices.push(name(notice));
          world.openNotices.add(`${itemId} ${name(notice)}`);
        },
        {
          resolve: (notice: { code: string }) => {
            world.resolved.push(name(notice));
            world.openNotices.delete(`${itemId} ${name(notice)}`);
          },
        },
      );
    },
  };
  const audit = { log: jest.fn(async (entry: unknown) => void world.published.push(entry)) };
  const publisher = { publish: jest.fn((...args: unknown[]) => void world.published.push(args)) };
  const offering = { findAvailableModuleKeys: jest.fn(async (_user: string, keys: string[]) => keys.slice(0, 1)) };
  const events = new ContainerSwarmEventsService(changes as never, audit as never, publisher as never, sink as never);
  const files = new InlineComposeFilesService();
  const hosts = new ContainerSwarmVolumeHostsService(servers as never);
  const volumesService = new ContainerSwarmVolumesService(volumes as never, hosts, servers as never, events);
  const preparation = new ContainerSwarmStackPreparationService(
    volumes as never,
    volumesService,
    hosts,
    servers as never,
    files,
  );
  const storage = new ContainerSwarmStorageService(volumes as never, nodes as never, servers as never, hosts);
  const recovery = new ContainerSwarmRecoveryService(
    swarms as never,
    nodes as never,
    stacks as never,
    servers as never,
    events,
  );
  const reconciler = new ContainerSwarmReconcilerService(
    swarms as never,
    nodes as never,
    stacks as never,
    changes as never,
    servers as never,
    interconnect as never,
    events,
    volumesService,
    preparation,
    recovery,
  );
  const service = new ContainerSwarmsService(
    swarms as never,
    nodes as never,
    stacks as never,
    changes as never,
    servers as never,
    interconnect as never,
    reconciler,
    events,
    offering as never,
    storage,
    { get: (key: string) => (key === 'application-store' ? { displayName: 'Applications' } : undefined) } as never,
    recovery,
  );
  const portClaims = new PortClaimsService();
  const workloads = new ContainerSwarmWorkloadsService(
    service,
    nodes as never,
    stacks as never,
    reconciler,
    events,
    files,
    storage,
    portClaims,
  );

  return {
    storage,
    reconciler,
    service,
    workloads,
    portClaims,
    interconnect,
    offering,
    files,
    swarms,
    nodes,
    stacks,
    servers,
  };
}
