import { Injectable } from '@nestjs/common';

import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { ContainerSwarmVolumesRepository } from '../../repositories/container-swarm-volumes.repository';
import type {
  HostFailure,
  SwarmVolumeCandidate,
  SwarmVolumeStatus,
  SwarmVolumesView,
} from '../../types/swarm-volumes.types';
import type { SwarmPass } from '../../types/swarms.types';
import { candidate, copyOf, highest, reachable } from '../../utils/volumes/volume-copies.utils';
import { joinedServers } from '../../utils/volumes/volume-hosts.utils';
import { brokenConstraint, rulesOf } from '../../utils/volumes/volume-placement.utils';

import { ContainerSwarmVolumeHostsService } from './container-swarm-volume-hosts.service';
import { ContainerSwarmVolumeStateService } from './container-swarm-volume-state.service';

/** Creates volumes on servers and finds earlier data there. */
@Injectable()
export class ContainerSwarmVolumePlacementService {
  constructor(
    private readonly volumeRows: ContainerSwarmVolumesRepository,
    private readonly volumeHosts: ContainerSwarmVolumeHostsService,
    private readonly volumeState: ContainerSwarmVolumeStateService,
  ) {}

  /** `itemIds`: the servers the customer was shown; what happened on others since is another question. */
  async accept(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: ContainerSwarmVolumeEntity,
    itemIds: readonly string[],
  ): Promise<boolean> {
    let open = false;
    let accepted = false;

    for (const copy of view.copies.filter(
      ({ volumeId, itemId, state }) => volumeId === row.id && state === 'outdated' && itemIds.includes(itemId),
    )) {
      // Left the swarm: what happens with its data is decided anew.
      if (!pass.nodes.some((node) => node.itemId === copy.itemId)) continue;

      const server = reachable(pass, view, copy.itemId);
      const result = server ? await this.volumeHosts.accept(server, row, highest(view, row, copy.itemId)) : null;

      if (typeof result !== 'number') {
        open = true;
        continue;
      }

      await this.volumeState.patchCopy(copy, { state: 'ready', count: result, held: false, seenAt: new Date() });
      await this.volumeState.happened(pass, row, 'volume.accepted', copy.itemId);
      accepted = true;
    }

    if (!open) await this.volumeState.patch(row, { decision: null });

    return accepted;
  }

  /** The data is gone for good, or belongs to nothing any more. */
  async startEmpty(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: ContainerSwarmVolumeEntity,
    itemIds: readonly string[],
  ): Promise<void> {
    let open = false;

    for (const copy of view.copies.filter(
      ({ volumeId, itemId, state }) => volumeId === row.id && state === 'missing' && itemIds.includes(itemId),
    )) {
      if (!pass.nodes.some((node) => node.itemId === copy.itemId)) continue;

      const server = reachable(pass, view, copy.itemId);
      // Higher than ever before: if the old data turns up again, it is recognised as older.
      const count = highest(view, row, copy.itemId) + 1;
      const result = server ? await this.volumeHosts.create(server, row, { startEmpty: true, count }) : null;

      if (typeof result !== 'number') {
        open = true;
        continue;
      }

      await this.volumeState.patchCopy(copy, {
        state: 'ready',
        count: Math.max(count, result),
        used: false,
        held: false,
        restoredAt: null,
        backupAt: null,
        seenAt: new Date(),
      });
      await this.volumeState.happened(pass, row, 'volume.started_empty', copy.itemId);
    }

    for (const itemId of new Set(row.candidates.map((entry) => entry.itemId))) {
      if (!itemIds.includes(itemId)) continue;

      const target = joinedServers(pass).find(({ node }) => node.itemId === itemId);

      if (!target || (await this.place(pass, view, row, target.node))) open = true;
    }

    if (open) return;

    await this.volumeState.patch(row, {
      decision: null,
      candidates: row.candidates.filter(({ itemId }) => !itemIds.includes(itemId)),
    });
  }

  /** Servers that joined after a global service was started. */
  async placeOnNewServers(pass: SwarmPass, view: SwarmVolumesView, row: ContainerSwarmVolumeEntity): Promise<void> {
    const found: SwarmVolumeCandidate[] = [];
    const rules = rulesOf(row.users);

    for (const { node, server } of joinedServers(pass)) {
      const copy = copyOf(view, row, node.itemId);

      if ((copy && copy.state !== 'creating') || node.availability !== 'active' || brokenConstraint(rules, node)) {
        continue;
      }

      const data =
        row.kind === 'volume'
          ? await this.volumeHosts.search(
              server,
              [row],
              view.rows.map(({ id }) => id),
            )
          : [];

      if (data === null) continue;

      if (data.length > 0) found.push(...data.map((entry) => candidate(node, server, entry)));
      else await this.place(pass, view, row, node);
    }

    if (found.length > 0 || row.candidates.length > 0) await this.volumeState.patch(row, { candidates: found });
  }

  /** Creates the directory on a server. The row of the directory exists first, so an interrupted attempt is repeated. */
  async place(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: ContainerSwarmVolumeEntity,
    node: ContainerSwarmNodeEntity,
    options: { startEmpty?: boolean; fresh?: boolean } = {},
  ): Promise<HostFailure | null> {
    const server = pass.servers.get(node.itemId);

    if (!server) return { reason: null, unreachable: true, error: 'The server could not be reached' };

    let copy = copyOf(view, row, node.itemId);

    if (!copy) {
      copy = await this.volumeRows.createCopy({ volumeId: row.id, itemId: node.itemId });
      view.copies.push(copy);
    }

    const known = highest(view, row, node.itemId);
    const count = await this.volumeHosts.create(server, row, {
      ...options,
      ...(known > 0 ? { count: known + 1 } : {}),
    });

    if (typeof count !== 'number') return count;

    await this.volumeState.patchCopy(copy, {
      state: 'ready',
      count: Math.max(known, count),
      held: false,
      seenAt: new Date(),
    });

    // Confirmed by the server a moment ago.
    if (!(view.status.get(node.itemId) instanceof Map)) view.status.set(node.itemId, new Map());

    (view.status.get(node.itemId) as Map<string, SwarmVolumeStatus>).set(row.id, {
      state: 'ready',
      count: copy.count,
      used: copy.used,
      held: false,
      restored: null,
    });
    await this.volumeState.happened(pass, row, 'volume.created', node.itemId);

    return null;
  }

  /**
   * The customer went on without servers that could not be searched. Those that are back before the first start are
   * searched after all: data on them is another question.
   */
  async foundSince(pass: SwarmPass, view: SwarmVolumesView, row: ContainerSwarmVolumeEntity): Promise<boolean> {
    const { decision } = row;

    if (row.placedAt || (decision?.action !== 'start_empty' && decision?.action !== 'take_over')) return false;

    const found: SwarmVolumeCandidate[] = [];
    const searched = new Set<string>();

    for (const { node, server } of joinedServers(pass)) {
      if (!decision.unchecked?.includes(node.itemId)) continue;

      const data = await this.volumeHosts.search(
        server,
        [row],
        view.rows.map(({ id }) => id),
      );

      if (!data) continue;

      searched.add(node.itemId);
      found.push(...data.map((entry) => candidate(node, server, entry)));
    }

    if (searched.size === 0) return false;

    const candidates = [...row.candidates.filter(({ itemId }) => !searched.has(itemId)), ...found];

    if (found.length > 0) {
      await this.volumeState.patch(row, { state: 'question', reason: 'found_data', candidates, decision: null });
      await this.volumeState.happened(pass, row, 'volume.question', found[0]?.itemId ?? null, 'found_data');

      return true;
    }

    const unchecked = decision.unchecked?.filter((itemId) => !searched.has(itemId));

    await this.volumeState.patch(row, { candidates, decision: { ...decision, unchecked } });

    return false;
  }
}
