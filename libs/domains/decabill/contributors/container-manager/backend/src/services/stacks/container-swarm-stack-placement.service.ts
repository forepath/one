import { Injectable } from '@nestjs/common';

import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { SwarmPass } from '../../types/swarms.types';
import { PreparationHaltError } from '../../utils/volumes/preparation-halt-error.utils';
import { joinedServers, serverLabel } from '../../utils/volumes/volume-hosts.utils';
import {
  brokenConstraint,
  defaultServer,
  rulesOf,
  volumeGroups,
  volumeLoad,
} from '../../utils/volumes/volume-placement.utils';
import { ContainerSwarmVolumeHostsService } from '../volumes/container-swarm-volume-hosts.service';
import { ContainerSwarmVolumePlacementService } from '../volumes/container-swarm-volume-placement.service';
import { ContainerSwarmVolumeStateService } from '../volumes/container-swarm-volume-state.service';

/** Pins the volumes of a stack to servers and creates them there. */
@Injectable()
export class ContainerSwarmStackPlacementService {
  constructor(
    private readonly volumeHosts: ContainerSwarmVolumeHostsService,
    private readonly volumeState: ContainerSwarmVolumeStateService,
    private readonly volumePlacement: ContainerSwarmVolumePlacementService,
  ) {}

  /** Volumes without data get a server that fits; volumes of one service end up on the same one. */
  async settlePins(
    pass: SwarmPass,
    view: SwarmVolumesView,
    rows: readonly ContainerSwarmVolumeEntity[],
  ): Promise<void> {
    for (const group of volumeGroups(view.rows.filter(({ perServer }) => !perServer))) {
      if (!group.some((row) => rows.includes(row))) continue;

      const rules = rulesOf(group.flatMap(({ users }) => users));
      const fixed = [...new Set(group.filter(({ placedAt }) => placedAt).map(({ itemId }) => itemId))];
      const chosen = group.find(({ itemId }) => pass.nodes.some((node) => node.itemId === itemId))?.itemId ?? null;

      if (fixed.length > 1) {
        const names = group.filter(({ placedAt }) => placedAt).map(({ key, serverName }) => `${key} (${serverName})`);

        throw new PreparationHaltError({
          error: `Volumes of one service have their data on different servers: ${names.join(', ').slice(0, 500)}`,
        });
      }

      const itemId = fixed[0] ?? chosen ?? defaultServer(pass.nodes, rules, volumeLoad(view.rows));

      if (!itemId) {
        throw new PreparationHaltError({
          error: `No server of the swarm fits the placement rules of the services with the volume ${group[0]?.key}`,
        });
      }

      const node = pass.nodes.find((entry) => entry.itemId === itemId);
      const broken = node ? brokenConstraint(rules, node) : null;
      const serverName = serverLabel(pass.servers.get(itemId));

      if (broken) {
        throw new PreparationHaltError({
          error: `The volume ${group[0]?.key} is on the server ${serverName}, which the placement rule "${broken}" excludes`,
        });
      }

      for (const row of group.filter((entry) => !entry.placedAt && entry.itemId !== itemId)) {
        await this.volumeState.patch(row, { itemId, serverName });
      }
    }
  }

  /** Directories and locks first; only then a volume counts as placed and its server gets the label. */
  async place(pass: SwarmPass, view: SwarmVolumesView, rows: readonly ContainerSwarmVolumeEntity[]): Promise<void> {
    for (const row of rows.filter(({ placedAt }) => !placedAt)) {
      const rules = rulesOf(row.users);
      const targets = row.perServer
        ? joinedServers(pass)
            .map(({ node }) => node)
            .filter((node) => node.availability === 'active' && brokenConstraint(rules, node) === null)
        : pass.nodes.filter(({ itemId }) => itemId === row.itemId);

      if (targets.length === 0)
        throw new PreparationHaltError({ blocked: `No server is ready for the volume ${row.key}` });

      for (const node of targets) await this.placeOn(pass, view, row, node);

      await this.volumeState.patch(row, {
        placedAt: new Date(),
        state: 'ready',
        reason: null,
        decision: null,
        candidates: [],
      });
    }

    for (const { node, server } of joinedServers(pass)) {
      const here = rows.filter((row) =>
        view.copies.some((copy) => copy.volumeId === row.id && copy.itemId === node.itemId && copy.state === 'ready'),
      );

      if (here.length > 0) await this.volumeHosts.describe(server, here);
    }
  }

  private async placeOn(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: ContainerSwarmVolumeEntity,
    node: ContainerSwarmNodeEntity,
  ): Promise<void> {
    // A copy that was not used after all does not count as empty.
    const fresh = row.kind === 'volume' && row.decision?.action === 'start_empty';
    const failure = await this.volumePlacement.place(pass, view, row, node, { fresh });

    if (!failure) return;

    const name = serverLabel(pass.servers.get(node.itemId));

    if (failure.unreachable) throw new PreparationHaltError({ blocked: `The server ${name} does not answer` });

    await this.volumeState.patch(row, { state: 'failed', reason: failure.reason });

    throw new PreparationHaltError({
      blocked:
        failure.reason === 'path_missing'
          ? `The path ${row.path} does not exist on the server ${name}`
          : `The volume ${row.key} could not be created on the server ${name}: ${failure.reason ?? failure.error}`,
    });
  }
}
