import { Injectable } from '@nestjs/common';

import {
  SWARM_NOTICE_VOLUME_MISSING,
  SWARM_NOTICE_VOLUME_OUTDATED,
  SWARM_NOTICE_VOLUME_WAITING,
  type SwarmVolumeReason,
  type SwarmVolumeState,
} from '../../constants/container-swarm-volumes.constants';
import { VOLUME_NOTICES } from '../../constants/swarm-volume-reasons.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmVolumeCopyEntity } from '../../entities/container-swarm-volume-copy.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { SwarmPass } from '../../types/swarms.types';
import { serverLabel } from '../../utils/volumes/volume-hosts.utils';
import { ContainerSwarmEventsService } from '../swarms/container-swarm-events.service';

import { ContainerSwarmVolumeStateService } from './container-swarm-volume-state.service';

interface Situation {
  state: SwarmVolumeState;
  reason: SwarmVolumeReason | null;
}

/** The most important state of a volume with several directories. */
const BY_WEIGHT: readonly SwarmVolumeState[] = ['missing', 'outdated', 'failed', 'waiting', 'ready'];

/** State and notices of the local data of a swarm. */
@Injectable()
export class ContainerSwarmVolumeReportService {
  constructor(
    private readonly events: ContainerSwarmEventsService,
    private readonly volumeState: ContainerSwarmVolumeStateService,
  ) {}

  /** One state and one notice per volume, however often Swarm tries. */
  async report(pass: SwarmPass, view: SwarmVolumesView): Promise<void> {
    const raised = new Map<
      string,
      { node: ContainerSwarmNodeEntity; code: string; rows: ContainerSwarmVolumeEntity[]; fresh: boolean }
    >();

    for (const row of view.rows.filter(
      ({ placedAt, state, decision }) =>
        placedAt &&
        decision?.action !== 'delete' &&
        // Without a decision nobody goes on with it.
        !(decision && (state === 'copying' || state === 'moving')),
    )) {
      const before = row.state;
      const { state, reason, itemId } = this.situation(pass, view, row);

      if (state !== before || reason !== row.reason) {
        await this.volumeState.patch(row, { state, reason });

        if (state !== before) await this.changed(pass, row, before);
      }

      const code = VOLUME_NOTICES[state as keyof typeof VOLUME_NOTICES];

      if (!code || row.users.length === 0 || reason === 'server_drained' || reason === 'restoring') continue;

      // The server may have left: then a manager stands for the swarm.
      const node = pass.nodes.find((entry) => entry.itemId === itemId) ?? pass.manager.node;
      const key = `${node.itemId}:${code}`;
      const entry = raised.get(key) ?? { node, code, rows: [], fresh: false };

      entry.rows.push(row);
      entry.fresh ||= state !== before;
      raised.set(key, entry);
    }

    for (const { node, code, rows, fresh } of raised.values()) if (fresh) this.notify(pass, node, code, rows);

    for (const node of pass.nodes) {
      for (const code of Object.values(VOLUME_NOTICES)) {
        if (!raised.has(`${node.itemId}:${code}`))
          this.events.resolve({ subscriptionId: node.subscriptionId, itemId: node.itemId }, code);
      }
    }
  }

  private situation(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: ContainerSwarmVolumeEntity,
  ): Situation & { itemId: string | null } {
    if (row.candidates.length > 0 && !row.decision) {
      return { state: 'question', reason: 'found_data', itemId: row.itemId };
    }

    const copies = view.copies.filter(
      ({ volumeId, itemId, state }) =>
        volumeId === row.id &&
        !['retired', 'creating', 'deleting'].includes(state) &&
        (row.perServer || itemId === row.itemId),
    );
    const situations = copies
      .filter(({ itemId }) => !row.perServer || pass.nodes.some((node) => node.itemId === itemId))
      .map((copy) => ({ ...this.copySituation(pass, view, row, copy), itemId: copy.itemId }));
    const worst = BY_WEIGHT.flatMap((state) => situations.find((entry) => entry.state === state) ?? [])[0];

    return worst ?? { state: 'waiting', reason: 'server_left', itemId: row.itemId };
  }

  private copySituation(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: ContainerSwarmVolumeEntity,
    copy: ContainerSwarmVolumeCopyEntity,
  ): Situation {
    const node = pass.nodes.find(({ itemId }) => itemId === copy.itemId);
    const status = view.status.get(copy.itemId);
    const seen = status instanceof Map ? status.get(copy.volumeId) : undefined;

    if (copy.state === 'missing') {
      return { state: 'missing', reason: seen?.state === 'empty' ? 'folder_empty' : 'folder_missing' };
    }

    if (copy.state === 'outdated') return { state: 'outdated', reason: 'older_data' };

    if (!node?.dockerNodeId || node.state === 'leaving') return { state: 'waiting', reason: 'server_left' };

    if (node.state !== 'ready') return { state: 'waiting', reason: 'server_down' };

    if (node.availability === 'drain') return { state: 'waiting', reason: 'server_drained' };

    if (row.kind === 'plugin') return { state: 'ready', reason: null };

    if (status === 'no_guard') return { state: 'failed', reason: 'guard_missing' };

    if (seen?.state === 'restoring') return { state: 'waiting', reason: 'restoring' };

    if (seen?.state === 'name_taken') return { state: 'failed', reason: 'name_taken' };

    // In the swarm, but Decabill cannot look: nothing new is known.
    if (!seen && row.state !== 'waiting' && row.state !== 'planned') return { state: row.state, reason: row.reason };

    return { state: 'ready', reason: null };
  }

  private async changed(pass: SwarmPass, row: ContainerSwarmVolumeEntity, before: SwarmVolumeState): Promise<void> {
    if (row.state === 'ready' && ['planned', 'copying', 'moving'].includes(before)) return;

    const problem = row.state === 'ready' || row.reason === 'server_drained' ? null : (row.reason ?? row.state);

    await this.volumeState.happened(pass, row, `volume.${row.state}`, row.itemId, problem);
  }

  private notify(
    pass: SwarmPass,
    node: ContainerSwarmNodeEntity,
    code: string,
    rows: ContainerSwarmVolumeEntity[],
  ): void {
    const { swarm } = pass;
    const server = rows.find(({ itemId }) => itemId === node.itemId)?.serverName ?? rows[0]?.serverName;
    const name = server ?? serverLabel(pass.servers.get(node.itemId));
    const services = [...new Set(rows.flatMap(({ users }) => users.map((user) => `${user.stack}_${user.service}`)))];
    const list = services.slice(0, 5).join(', ') + (services.length > 5 ? ', ...' : '');
    const one = services.length === 1;
    const params = {
      swarmId: swarm.id,
      swarm: swarm.name,
      server: name,
      services: list,
      volumes: rows
        .map(({ key }) => key.slice(0, 100))
        .slice(0, 5)
        .join(', '),
    };
    const texts: Record<string, { en: string; de: string }> = {
      [SWARM_NOTICE_VOLUME_WAITING]: {
        en: `${list} ${one ? 'waits' : 'wait'} for the server ${name}: ${one ? 'its' : 'their'} data is there.`,
        de: `${list} ${one ? 'wartet' : 'warten'} auf den Server ${name}: dort liegen die Daten.`,
      },
      [SWARM_NOTICE_VOLUME_MISSING]: {
        en: `${list} ${one ? 'is' : 'are'} stopped: the data on the server ${name} is missing.`,
        de: `${list} ${one ? 'ist' : 'sind'} gestoppt: die Daten auf dem Server ${name} fehlen.`,
      },
      [SWARM_NOTICE_VOLUME_OUTDATED]: {
        en: `${list} ${one ? 'is' : 'are'} stopped: the data on the server ${name} is older than before.`,
        de: `${list} ${one ? 'ist' : 'sind'} gestoppt: die Daten auf dem Server ${name} sind älter als zuvor.`,
      },
    };

    this.events.notify(
      { subscriptionId: node.subscriptionId, itemId: node.itemId },
      code,
      code === SWARM_NOTICE_VOLUME_WAITING ? 'warning' : 'danger',
      params,
      texts[code] as { en: string; de: string },
    );
  }
}
