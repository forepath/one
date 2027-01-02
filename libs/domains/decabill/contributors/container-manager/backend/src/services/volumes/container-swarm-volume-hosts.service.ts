import { Injectable } from '@nestjs/common';

import { SWARM_VOLUME_DELETING_EXIT_CODE, UNREACHABLE_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';
import { MAX_SWARM_VOLUME_SEARCHES, SWARM_VOLUME_STATUS_SCRIPT } from '../../constants/swarm-volume-scripts.constants';
import type {
  HostFailure,
  SwarmFoundData,
  SwarmVolumeContainer,
  SwarmVolumeInspection,
  SwarmVolumeStatus,
  VolumeDeletion,
  VolumeKept,
  VolumeRow,
} from '../../types/swarm-volumes.types';
import type { SwarmServer } from '../../types/swarms.types';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import {
  swarmVolumeCopyScript,
  swarmVolumeCopyStateScript,
  swarmVolumeSearchScript,
} from '../../utils/volumes/volume-copy-scripts.utils';
import {
  swarmVolumeDeleteScript,
  swarmVolumeDeletionScript,
  volumeKeptReason,
} from '../../utils/volumes/volume-deletion-scripts.utils';
import { failure, isShared, metaOf } from '../../utils/volumes/volume-hosts.utils';
import {
  parseFoundData,
  parseVolumeContainers,
  parseVolumeInspection,
  parseVolumeStatus,
} from '../../utils/volumes/volume-output.utils';
import {
  swarmVolumeAcceptScript,
  swarmVolumeContainersScript,
  swarmVolumeCreateScript,
  swarmVolumeDescribeScript,
  swarmVolumeHoldScript,
  swarmVolumeInspectScript,
  swarmVolumeRepairScript,
} from '../../utils/volumes/volume-scripts.utils';
import { ContainerSwarmServersService } from '../swarms/container-swarm-servers.service';

const CREATE_TIMEOUT_MS = 120_000;
const SEARCH_TIMEOUT_MS = 180_000;

/** Volumes on the servers of a swarm: every command, and what its result means. */
@Injectable()
export class ContainerSwarmVolumeHostsService {
  constructor(private readonly servers: ContainerSwarmServersService) {}

  /** Null: the server does not answer, or the program that watches the volumes does not run (and cannot be repaired). */
  async status(server: SwarmServer): Promise<Map<string, SwarmVolumeStatus> | 'unreachable' | 'no_guard'> {
    const result = await runOnServer(this.servers, server, SWARM_VOLUME_STATUS_SCRIPT);

    if (result.code === UNREACHABLE_EXIT_CODE) return 'unreachable';

    const status = parseVolumeStatus(result.stdout ?? '');

    if (status) return status;

    const repaired = await runOnServer(this.servers, server, swarmVolumeRepairScript(), {
      timeoutMs: CREATE_TIMEOUT_MS,
    });

    if (repaired.code === UNREACHABLE_EXIT_CODE) return 'unreachable';

    return parseVolumeStatus(repaired.stdout ?? '') ?? 'no_guard';
  }

  /** Creates the directory (never over data) and waits until the server lets it be used. The counter it has then. */
  async create(
    server: SwarmServer,
    row: VolumeRow,
    options: { startEmpty?: boolean; fresh?: boolean; count?: number } = {},
  ): Promise<HostFailure | number> {
    if (row.kind === 'plugin') return options.count ?? 0;

    return await this.counted(
      server,
      swarmVolumeCreateScript({
        meta: metaOf(row),
        kind: row.kind,
        path: row.path,
        shared: isShared(row),
        ...options,
      }),
      options.count ?? 0,
    );
  }

  async describe(server: SwarmServer, rows: readonly VolumeRow[]): Promise<HostFailure | null> {
    const volumes = rows
      .filter(({ kind }) => kind !== 'plugin')
      .map((row) => ({ meta: metaOf(row), kind: row.kind, shared: isShared(row) }));

    return volumes.length === 0 ? null : await this.outcome(server, swarmVolumeDescribeScript(volumes));
  }

  async hold(server: SwarmServer, row: VolumeRow): Promise<HostFailure | null> {
    return row.kind === 'plugin' ? null : await this.outcome(server, swarmVolumeHoldScript(row.id));
  }

  /** The new counter, or why the data cannot be used. */
  async accept(server: SwarmServer, row: VolumeRow, count: number): Promise<HostFailure | number> {
    if (row.kind === 'plugin') return count;

    return await this.counted(server, swarmVolumeAcceptScript(metaOf(row), count), count + 1);
  }

  /** Null: the server or its Docker does not answer. */
  async inspect(server: SwarmServer, id: string): Promise<SwarmVolumeInspection | null> {
    return parseVolumeInspection((await runOnServer(this.servers, server, swarmVolumeInspectScript(id))).stdout ?? '');
  }

  /** Whether the data of a volume can be deleted; `remove`: deletes it. When it was used last, or why it stays. */
  async delete(server: SwarmServer, id: string, remove: boolean): Promise<VolumeDeletion | VolumeKept> {
    const { code, stdout } = await runOnServer(this.servers, server, swarmVolumeDeleteScript(id, remove), {
      timeoutMs: CREATE_TIMEOUT_MS,
    });
    const output = (stdout ?? '').trim();

    if (code === SWARM_VOLUME_DELETING_EXIT_CODE) return { lastUsedAt: null, deleting: true };

    if (code !== 0) {
      return {
        kept: code === UNREACHABLE_EXIT_CODE ? 'unreachable' : volumeKeptReason(code),
        user: output.split('\n').pop() || null,
      };
    }

    return { lastUsedAt: Number(output) > 0 ? new Date(Number(output) * 1000) : null };
  }

  /** Looks after a large folder that is being deleted, and goes on with it when that was interrupted. */
  async deletion(server: SwarmServer, id: string): Promise<'done' | 'deleting' | 'failed' | 'unreachable'> {
    const { code } = await runOnServer(this.servers, server, swarmVolumeDeletionScript(id));

    if (code === SWARM_VOLUME_DELETING_EXIT_CODE) return 'deleting';

    return code === 0 ? 'done' : code === UNREACHABLE_EXIT_CODE ? 'unreachable' : 'failed';
  }

  /** Running containers that use the volumes; null: the server or its Docker does not answer. */
  async containers(server: SwarmServer, ids: readonly string[]): Promise<SwarmVolumeContainer[] | null> {
    const result = await runOnServer(this.servers, server, swarmVolumeContainersScript(ids));

    return result.code === 0 ? parseVolumeContainers(result.stdout ?? '') : null;
  }

  /** Data of earlier deployments, by position in `rows`; null: the server could not be looked at. */
  async search(
    server: SwarmServer,
    rows: readonly VolumeRow[],
    known: readonly string[],
  ): Promise<SwarmFoundData[] | null> {
    const found: SwarmFoundData[] = [];

    for (let start = 0; start < rows.length; start += MAX_SWARM_VOLUME_SEARCHES) {
      const script = swarmVolumeSearchScript(
        rows.slice(start, start + MAX_SWARM_VOLUME_SEARCHES).map((row) => ({
          name: row.earlierName,
          path: row.kind === 'volume' ? null : row.path,
          stack: row.stackName,
          volume: row.key,
          users: row.users.map(({ stack, service, target }) => ({ service: `${stack}_${service}`, target })),
        })),
        known,
      );
      const result = await runOnServer(this.servers, server, script, { timeoutMs: SEARCH_TIMEOUT_MS });

      if (result.code !== 0) return null;

      found.push(...parseFoundData(result.stdout ?? '').map((entry) => ({ ...entry, index: entry.index + start })));
    }

    return found;
  }

  async startCopy(server: SwarmServer, row: VolumeRow, source: string): Promise<HostFailure | null> {
    return await this.outcome(server, swarmVolumeCopyScript(row.id, source));
  }

  /** `running`, `done`, `failed`, `none` (interrupted) or `unreachable`. */
  async copyState(server: SwarmServer, row: VolumeRow, source: string): Promise<string> {
    const result = await runOnServer(this.servers, server, swarmVolumeCopyStateScript(row.id, source));

    return result.code === 0 ? (result.stdout ?? '').trim() : 'unreachable';
  }

  /** For scripts whose last line is the counter. */
  private async counted(server: SwarmServer, script: string, fallback: number): Promise<HostFailure | number> {
    const result = await runOnServer(this.servers, server, script, { timeoutMs: CREATE_TIMEOUT_MS });

    return result.code === 0 ? Number((result.stdout ?? '').trim().split('\n').pop()) || fallback : failure(result);
  }

  private async outcome(server: SwarmServer, script: string): Promise<HostFailure | null> {
    const result = await runOnServer(this.servers, server, script, { timeoutMs: CREATE_TIMEOUT_MS });

    return result.code === 0 ? null : failure(result);
  }
}
