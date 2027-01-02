import { MAX_SWARM_STACK_VOLUMES } from '@decabill/container-manager-api';
import { Injectable } from '@nestjs/common';

import {
  MAX_SWARM_IMAGE_VOLUMES,
  MAX_SWARM_VOLUME_KEY_LENGTH,
  MAX_SWARM_VOLUMES,
} from '../../constants/container-swarm-volumes.constants';
import { UNCHECKED_SOURCE } from '../../constants/swarm-volume-reasons.constants';
import type { ContainerSwarmStackEntity } from '../../entities/container-swarm-stack.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { ContainerSwarmVolumesRepository } from '../../repositories/container-swarm-volumes.repository';
import type { ComposeStorage } from '../../types/compose-storage.types';
import type { StackVolume, SwarmImageFacts, SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { SwarmPass } from '../../types/swarms.types';
import { cleanPath } from '../../utils/compose/compose-paths.utils';
import { storageProblemText } from '../../utils/compose/compose-storage.utils';
import { foundData, uncheckedServers } from '../../utils/volumes/found-data.utils';
import { keptVolumes } from '../../utils/volumes/kept-volumes.utils';
import { PreparationHaltError } from '../../utils/volumes/preparation-halt-error.utils';
import { find, keptQuestion, uncheckedText } from '../../utils/volumes/stack-preparation.utils';
import { imageVolumes, stackVolumes } from '../../utils/volumes/stack-volumes.utils';
import { candidate } from '../../utils/volumes/volume-copies.utils';
import { isJoined, joinedServers, serverLabel } from '../../utils/volumes/volume-hosts.utils';
import { volumeWaitText } from '../../utils/volumes/volume-placement.utils';
import { ContainerSwarmVolumeHostsService } from '../volumes/container-swarm-volume-hosts.service';
import { ContainerSwarmVolumePlacementService } from '../volumes/container-swarm-volume-placement.service';
import { ContainerSwarmVolumeStateService } from '../volumes/container-swarm-volume-state.service';

/** The records of the volumes a stack needs, and the data that may belong to them. */
@Injectable()
export class ContainerSwarmStackRowsService {
  constructor(
    private readonly volumeRows: ContainerSwarmVolumesRepository,
    private readonly volumeHosts: ContainerSwarmVolumeHostsService,
    private readonly volumeState: ContainerSwarmVolumeStateService,
    private readonly volumePlacement: ContainerSwarmVolumePlacementService,
  ) {}

  /** Volumes of the stack; those nobody saved yet (a stack from before) are created. */
  async rowsOf(
    pass: SwarmPass,
    view: SwarmVolumesView,
    stack: ContainerSwarmStackEntity,
    storage: ComposeStorage,
    imagesKnown: boolean,
  ): Promise<ContainerSwarmVolumeEntity[]> {
    const rows: ContainerSwarmVolumeEntity[] = [];
    const all = stackVolumes(stack.name, storage, imageVolumes(stack.name, storage, view.rows));
    const used = new Set(all.flatMap((wanted) => find(view, wanted) ?? []));

    for (const wanted of all) {
      if (wanted.mixed) {
        throw new PreparationHaltError({
          error: `The volume ${wanted.key} is used by a global service and by another one`,
        });
      }

      const kept = keptVolumes(view.rows, used, stack.name, wanted);
      const row =
        find(view, wanted) ?? (await this.createRow(pass, view, wanted, keptQuestion(pass, view, wanted, kept)));

      // What was offered may have been taken by another volume.
      if (row.state === 'question' && row.reason === 'kept_data') {
        const { candidates = [] } = keptQuestion(pass, view, wanted, kept);

        if (kept.length === 0) {
          await this.volumeState.patch(row, { state: 'planned', reason: null, candidates });
        } else if (JSON.stringify(candidates) !== JSON.stringify(row.candidates)) {
          await this.volumeState.patch(row, { candidates });
        }
      }

      if (row.perServer !== wanted.perServer || row.kind !== wanted.kind) {
        throw new PreparationHaltError({
          error: `The volume ${wanted.key.slice(0, 100)} holds data already: its type or kind of service cannot change. A volume with a new name starts without this data: create a backup first and restore it there`,
        });
      }

      // Written when the stack was saved; services of the file may have changed since for volumes of the images.
      if (imagesKnown || !row.users.some((user) => user.stack === stack.name)) {
        const users = [...row.users.filter((user) => user.stack !== stack.name), ...wanted.users];

        if (JSON.stringify(users) !== JSON.stringify(row.users)) await this.volumeState.patch(row, { users });
      }

      rows.push(row);
    }

    return rows;
  }

  /** Volumes that wait for the customer or for a server stop the deploy; the running services are not touched. */
  assertSettled(pass: SwarmPass, rows: readonly ContainerSwarmVolumeEntity[]): void {
    for (const row of rows) {
      const { key, state, reason, decision } = row;
      const name = key.slice(0, 100);

      if (decision && !(decision.action === 'start_empty' && !row.placedAt)) {
        throw new PreparationHaltError({ blocked: `The volume ${name} is being prepared` });
      }

      const unchecked = uncheckedServers(row.candidates);
      // Looked for again below, now that the servers may answer.
      const searched =
        reason === 'server_unchecked' ||
        (reason === 'found_data' &&
          joinedServers(pass).some(({ node }) => unchecked.some(({ itemId }) => itemId === node.itemId)));

      if (state === 'question' && !searched && !decision) {
        throw new PreparationHaltError({
          blocked:
            reason === 'kept_data'
              ? `The volume ${name} is new, but data of an earlier volume was kept: it needs a decision`
              : `The volume ${name} needs a decision${uncheckedText(unchecked)}`,
        });
      }

      if (state === 'failed' && !row.placedAt && foundData(row.candidates).length > 0 && !decision) {
        throw new PreparationHaltError({
          blocked: `${
            reason === 'copy_in_use'
              ? `The earlier data of the volume ${name} is still in use: stop the old service first (scale it to 0), then take the data over again`
              : `The volume ${name} could not be taken over and needs a decision`
          }${uncheckedText(unchecked)}`,
        });
      }

      const waiting = volumeWaitText(row);

      if (waiting) throw new PreparationHaltError({ blocked: waiting });
    }
  }

  /** Every volume of an image that the file does not mention gets a volume with a name. */
  async imageRows(
    pass: SwarmPass,
    view: SwarmVolumesView,
    stack: ContainerSwarmStackEntity,
    storage: ComposeStorage,
    images: ReadonlyMap<string, SwarmImageFacts>,
  ): Promise<ContainerSwarmVolumeEntity[]> {
    const open: ContainerSwarmVolumeEntity[] = [];

    for (const service of storage.services) {
      const declared = [...new Set((images.get(service.service)?.volumes ?? []).map(cleanPath))].filter(
        (target) => !service.targets.includes(target),
      );
      const known = imageVolumes(stack.name, storage, view.rows).get(service.service) ?? [];

      if (declared.length > MAX_SWARM_IMAGE_VOLUMES) {
        throw new PreparationHaltError({
          error: `The image of the service ${service.service} declares ${declared.length} volumes, at most ${MAX_SWARM_IMAGE_VOLUMES} are possible`,
        });
      }

      if ((declared.length > 0 || known.length > 0) && !service.mode.startsWith('global') && service.replicas > 1) {
        const problem = { code: 'replicas' as const, service: service.service, value: String(service.replicas) };

        throw new PreparationHaltError({
          error: `${storageProblemText(problem)} (volume of the image: ${declared[0] ?? known[0]?.target})`,
        });
      }

      for (const target of declared.filter((entry) => !known.some((volume) => volume.target === entry))) {
        const key = `${service.service}:${target}`;

        if (key.length > MAX_SWARM_VOLUME_KEY_LENGTH) {
          throw new PreparationHaltError({
            error: `The path of a volume of the image is too long for the service ${service.service}: ${target.slice(0, 100)}`,
          });
        }

        const siblings = view.rows.filter(({ users }) =>
          users.some((user) => user.stack === stack.name && user.service === service.service),
        );
        const global = service.mode.startsWith('global');
        // A new image that keeps its data somewhere else would start without it.
        const reason = siblings.some(({ placedAt }) => placedAt)
          ? ('new_image_volume' as const)
          : global && siblings.length === 0
            ? ('per_server' as const)
            : null;
        const existing = view.rows.find((row) => row.stackName === stack.name && row.key === key);
        const user = { stack: stack.name, service: service.service, target, constraints: service.constraints };

        if (existing) {
          await this.volumeState.patch(existing, { users: [user], fromImage: true });
        } else {
          const wanted: StackVolume = {
            stackName: stack.name,
            key,
            kind: 'volume',
            path: null,
            earlierName: null,
            fromImage: true,
            perServer: global,
            mixed: false,
            users: [user],
            mountKeys: [key],
          };
          const all = stackVolumes(stack.name, storage, imageVolumes(stack.name, storage, view.rows));
          const used = new Set(all.flatMap((volume) => find(view, volume) ?? []));
          // The service or the stack was renamed: its data is in a volume with the old name.
          const kept = keptQuestion(pass, view, wanted, keptVolumes(view.rows, used, stack.name, wanted));
          const row = await this.createRow(
            pass,
            view,
            wanted,
            kept.reason ? kept : reason ? { state: 'question', reason } : {},
          );

          if (row.state === 'question') open.push(row);
        }
      }
    }

    if (open[0]) {
      await this.offerContainerData(
        pass,
        view,
        open.filter(({ reason }) => reason === 'new_image_volume'),
      );

      throw new PreparationHaltError({
        blocked:
          open[0].reason === 'kept_data'
            ? `The volume ${open[0].key.slice(0, 200)} of the image is new, but data of an earlier volume was kept: it needs a decision`
            : `The image declares the new volume ${open[0].key.slice(0, 200)}, which needs a decision`,
      });
    }

    const rows = await this.rowsOf(pass, view, stack, storage, true);

    this.assertSettled(pass, rows);

    return rows;
  }

  /** Before the first start: data an earlier deployment left on any server of the swarm. The customer decides. */
  async searchData(
    pass: SwarmPass,
    view: SwarmVolumesView,
    rows: readonly ContainerSwarmVolumeEntity[],
  ): Promise<void> {
    for (const row of rows) {
      if (await this.volumePlacement.foundSince(pass, view, row)) {
        throw new PreparationHaltError({
          blocked: `Data of an earlier deployment was found for the volume ${row.key} on a server that did not answer before: it needs a decision`,
        });
      }
    }

    const wanted = rows.filter(({ placedAt, decision, kind }) => !placedAt && !decision && kind !== 'plugin');

    if (wanted.length === 0) return;

    const { found, unchecked } = await this.searchServers(pass, view, wanted);
    const open: Array<{ key: string; found: boolean }> = [];

    for (const [row, all] of found) {
      const isPath = row.kind !== 'volume';
      // Paths of the customer are used where they are; the question is only whether it is the right server.
      const candidates = isPath && (row.perServer || all.some(({ itemId }) => itemId === row.itemId)) ? [] : all;
      const reason = candidates.length > 0 ? 'found_data' : unchecked.length > 0 ? 'server_unchecked' : null;

      if (reason) {
        open.push({ key: row.key, found: candidates.length > 0 });
      } else if (row.state !== 'question' && !row.reason) {
        continue;
      }

      const asked = await this.volumeState.askCustomer(
        row,
        reason
          ? { state: 'question', reason, candidates: [...candidates, ...unchecked] }
          : { state: 'planned', reason: null, candidates: [] },
      );

      // Answered during the search: the next pass does what was decided.
      if (!asked) throw new PreparationHaltError({ blocked: `The volume ${row.key} is being prepared` });
    }

    const first = open.find((entry) => entry.found) ?? open[0];

    if (!first) return;

    throw new PreparationHaltError({
      blocked: first.found
        ? `Data of an earlier deployment was found for the volume ${first.key}: it needs a decision${uncheckedText(unchecked)}`
        : `Not every server answers, and one may hold data of the volume ${first.key}${uncheckedText(unchecked)}`,
    });
  }

  private async createRow(
    pass: SwarmPass,
    view: SwarmVolumesView,
    wanted: StackVolume,
    extra: Partial<Pick<ContainerSwarmVolumeEntity, 'state' | 'reason' | 'candidates'>> = {},
  ): Promise<ContainerSwarmVolumeEntity> {
    if (
      view.rows.length >= MAX_SWARM_VOLUMES ||
      view.rows.filter((row) => row.users.length > 0).length >= MAX_SWARM_STACK_VOLUMES
    ) {
      throw new PreparationHaltError({
        error: `A swarm can have at most ${MAX_SWARM_STACK_VOLUMES} volumes with local data in use, and ${MAX_SWARM_VOLUMES} with the kept ones`,
      });
    }

    const { key, kind, path, stackName, earlierName, fromImage, perServer, users } = wanted;
    const row = await this.volumeRows.create({
      swarmId: pass.swarm.id,
      stackName,
      key,
      kind,
      path,
      earlierName,
      fromImage,
      perServer,
      users,
      itemId: null,
      serverName: null,
      ...extra,
    });

    view.rows.push(row);

    return row;
  }

  /** The container that runs now may have data at this path, in a volume without a name. */
  private async offerContainerData(
    pass: SwarmPass,
    view: SwarmVolumesView,
    rows: readonly ContainerSwarmVolumeEntity[],
  ): Promise<void> {
    if (rows.length === 0) return;

    const { found, unchecked } = await this.searchServers(pass, view, rows);

    for (const [row, candidates] of found) {
      if (candidates.length + unchecked.length > 0) {
        await this.volumeState.patch(row, { candidates: [...candidates, ...unchecked] });
      }
    }
  }

  /** Looks on every server of the swarm. `unchecked`: those that do not answer, as candidates. */
  private async searchServers(
    pass: SwarmPass,
    view: SwarmVolumesView,
    wanted: readonly ContainerSwarmVolumeEntity[],
  ): Promise<{
    found: Map<ContainerSwarmVolumeEntity, ContainerSwarmVolumeEntity['candidates']>;
    unchecked: ContainerSwarmVolumeEntity['candidates'];
  }> {
    const found = new Map<ContainerSwarmVolumeEntity, ContainerSwarmVolumeEntity['candidates']>(
      wanted.map((row) => [row, []]),
    );
    const joined = pass.nodes.filter(({ dockerNodeId }) => dockerNodeId);
    const known = view.rows.map(({ id }) => id);
    const unchecked: ContainerSwarmVolumeEntity['candidates'] = [];

    await Promise.all(
      joined.map(async (node) => {
        const server = pass.servers.get(node.itemId);
        const data = server && isJoined(node) ? await this.volumeHosts.search(server, wanted, known) : null;

        if (!data) {
          unchecked.push({
            itemId: node.itemId,
            serverName: serverLabel(server),
            source: UNCHECKED_SOURCE,
            bytes: null,
          });
        }

        for (const entry of data ?? []) {
          const row = wanted[entry.index];

          if (row) found.get(row)?.push(candidate(node, server, entry));
        }
      }),
    );

    return { found, unchecked: unchecked.sort((a, b) => a.itemId.localeCompare(b.itemId)) };
  }
}
