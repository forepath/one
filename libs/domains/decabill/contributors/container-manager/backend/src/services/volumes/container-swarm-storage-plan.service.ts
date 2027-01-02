import { SWARM_VOLUME_QUESTION_CODE } from '@decabill/container-manager-api';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import {
  SWARM_VOLUME_CHANGED_CODE,
  SWARM_VOLUME_PINNED_CODE,
  SWARM_VOLUME_PLACEMENT_CODE,
  SWARM_VOLUME_REPLICAS_CODE,
} from '../../constants/container-swarm-volumes.constants';
import type { SwarmStackVolumeChoiceDto, SwarmStackVolumeDto } from '../../dto/container-swarm-volume.dto';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../../repositories/container-swarm-nodes.repository';
import { ContainerSwarmVolumesRepository } from '../../repositories/container-swarm-volumes.repository';
import type {
  PlannedVolume,
  StackStorageInput,
  StackStoragePlan,
  StackVolume,
  SwarmStorageStacks,
  SwarmStorageVolumes,
  SwarmVolumePatch,
} from '../../types/swarm-volumes.types';
import { storageProblemText } from '../../utils/compose/compose-storage.utils';
import { foundData } from '../../utils/volumes/found-data.utils';
import { canContinue, keptVolumes, mayHaveData } from '../../utils/volumes/kept-volumes.utils';
import { imageVolumes, stackVolumes } from '../../utils/volumes/stack-volumes.utils';
import { assertVolumeLimit, basisOf, isSame, notReady, searchedAgain } from '../../utils/volumes/volume-answers.utils';
import { serverLabel } from '../../utils/volumes/volume-hosts.utils';
import {
  brokenConstraint,
  defaultServer,
  rulesOf,
  volumeGroups,
  volumeLoad,
} from '../../utils/volumes/volume-placement.utils';
import { ContainerSwarmServersService } from '../swarms/container-swarm-servers.service';

/** The local data that the file of a stack needs, and where it goes. */
@Injectable()
export class ContainerSwarmStoragePlanService {
  constructor(
    private readonly volumeRows: ContainerSwarmVolumesRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly servers: ContainerSwarmServersService,
  ) {}

  /** Refuses what can never work; open questions are part of the plan. */
  async plan(swarm: ContainerSwarmEntity, { stack, storage, choices }: StackStorageInput): Promise<StackStoragePlan> {
    const problem = storage.problems[0];

    if (problem) {
      throw problem.code === 'replicas'
        ? new ConflictException({ message: storageProblemText(problem), code: SWARM_VOLUME_REPLICAS_CODE })
        : new BadRequestException(storageProblemText(problem));
    }

    const rows = await this.volumeRows.listBySwarmId(swarm.id);
    const images = imageVolumes(stack, storage, rows);

    for (const { service, mode, replicas } of storage.services) {
      if (images.has(service) && !mode.startsWith('global') && replicas > 1) {
        throw new ConflictException({
          message: storageProblemText({ code: 'replicas', service, value: String(replicas) }),
          code: SWARM_VOLUME_REPLICAS_CODE,
        });
      }
    }

    const wanted = stackVolumes(stack, storage, images);
    const unknown = choices.find(({ key }) => !wanted.some((volume) => volume.key === key));

    if (unknown) throw new BadRequestException(`The stack has no volume ${unknown.key.slice(0, 100)} with local data`);

    const known = new Map(wanted.map((volume) => [volume, rows.find((row) => isSame(row, volume)) ?? null]));
    const used = new Set([...known.values()].filter((row): row is ContainerSwarmVolumeEntity => !!row));

    assertVolumeLimit(rows, stack, wanted.length, [...known.values()].filter((row) => !row).length);

    const adopted = new Set<ContainerSwarmVolumeEntity>();
    const volumes = wanted.map((volume): PlannedVolume => {
      const choice = choices.find(({ key }) => key === volume.key);
      const existing = known.get(volume) ?? null;

      this.assertUnchanged(volume, existing);

      const adoptable = existing ? [] : keptVolumes(rows, used, stack, volume);
      const chosen = choice?.volumeId
        ? adoptable.find((row) => row.id === choice.volumeId && canContinue(row, stack, volume))
        : null;

      if (choice?.volumeId && (!chosen || adopted.has(chosen))) {
        throw new BadRequestException(`The volume ${volume.key} cannot continue with that data`);
      }

      if (chosen) adopted.add(chosen);

      return {
        wanted: volume,
        row: existing ?? chosen ?? null,
        itemId: null,
        serverName: null,
        servers: [],
        question:
          adoptable.length > 0 && !chosen && !choice?.startEmpty
            ? 'renamed'
            : volume.perServer && !existing && !chosen && !choice?.perServer
              ? 'per_server'
              : null,
        adoptable: chosen ? [] : adoptable,
      };
    });

    await this.pin(swarm, stack, volumes, rows, choices);

    return {
      stack,
      basis: basisOf(rows),
      volumes,
      released: rows.filter(
        (row) => row.users.some((user) => user.stack === stack) && !volumes.some((volume) => volume.row?.id === row.id),
      ),
    };
  }

  /** Volumes as they would be saved, for a look before. */
  preview(plan: StackStoragePlan): SwarmStackVolumeDto[] {
    return plan.volumes.map(({ wanted, row, itemId, serverName, servers, question, adoptable }) => ({
      key: wanted.key,
      kind: wanted.kind,
      path: wanted.path,
      fromImage: wanted.fromImage,
      perServer: wanted.perServer,
      services: [...new Set(wanted.users.map(({ service }) => service))],
      isNew: !row,
      fixed: !!row?.placedAt,
      itemId,
      serverName,
      servers,
      question,
      kept: adoptable.map((entry) => ({
        volumeId: entry.id,
        stack: entry.stackName || null,
        key: entry.key,
        serverName: entry.serverName,
        usable: canContinue(entry, plan.stack, wanted),
      })),
    }));
  }

  assertAnswered(plan: StackStoragePlan): void {
    const open = plan.volumes.filter(({ question }) => question);

    if (!open[0]) return;

    throw new ConflictException({
      message:
        open[0].question === 'renamed'
          ? `The volume ${open[0].wanted.key} is new, but data of an earlier volume was kept: choose it if it can be used, or confirm that the volume starts without it`
          : `The volume ${open[0].wanted.key} belongs to a global service, which keeps separate data on every server: confirm it`,
      code: SWARM_VOLUME_QUESTION_CODE,
      volumes: this.preview(plan),
    });
  }

  /** Together with the stack: a deploy never meets a file whose volumes have other names or are unknown. */
  async apply<T>(
    swarm: ContainerSwarmEntity,
    plan: StackStoragePlan,
    saveStack: (stacks: SwarmStorageStacks) => Promise<T>,
  ): Promise<T> {
    this.assertAnswered(plan);

    return await this.volumeRows.transaction(swarm.id, async ({ volumes, stacks }) => {
      // Another request may have taken a kept volume, or started to move or delete it.
      if (basisOf(await volumes.listBySwarmId(swarm.id)) !== plan.basis) {
        throw new ConflictException({
          message: 'The volumes of the swarm have changed meanwhile: check the stack again and save it',
          code: SWARM_VOLUME_CHANGED_CODE,
        });
      }

      await this.write(volumes, swarm, plan);

      return await saveStack(stacks);
    });
  }

  /** The stack goes: its data stays where it is and is offered again. */
  async forgetStack(
    swarmId: string,
    stack: string,
    removeStack: (stacks: SwarmStorageStacks) => Promise<void>,
  ): Promise<void> {
    await this.volumeRows.transaction(swarmId, async ({ volumes, stacks }) => {
      const rows = (await volumes.listBySwarmId(swarmId)).filter(({ users }) =>
        users.some((user) => user.stack === stack),
      );

      for (const row of rows) await this.release(volumes, row, stack);

      await removeStack(stacks);
    });
  }

  private async write(
    volumes: SwarmStorageVolumes,
    swarm: ContainerSwarmEntity,
    plan: StackStoragePlan,
  ): Promise<void> {
    for (const row of plan.released) await this.release(volumes, row, plan.stack);

    for (const { wanted, row, itemId, serverName } of plan.volumes) {
      const { key, kind, path, stackName, earlierName, fromImage, perServer } = wanted;
      const users = [...(row?.users ?? []).filter((user) => user.stack !== plan.stack), ...wanted.users];

      if (!row) {
        await volumes.create({
          swarmId: swarm.id,
          stackName,
          key,
          kind,
          path,
          earlierName,
          fromImage,
          perServer,
          users,
          itemId,
          serverName,
        });
        continue;
      }

      const patch: SwarmVolumePatch = { stackName, key, earlierName, fromImage, users };

      if (!row.placedAt) {
        Object.assign(patch, { kind, path, perServer });

        // Asked again at its new place.
        if (row.itemId !== itemId) {
          Object.assign(patch, { itemId, serverName, ...searchedAgain(row) });
        }
      }

      if (!(await volumes.patchKept(row.id, patch))) throw notReady(`The data of the volume ${key} is being deleted`);
    }
  }

  private async release(volumes: SwarmStorageVolumes, row: ContainerSwarmVolumeEntity, stack: string): Promise<void> {
    const users = row.users.filter((user) => user.stack !== stack);
    const found = foundData(row.candidates).length > 0;
    // Nobody works on an answer to start empty without a service: it is a question again. A take over goes on.
    const reopened: Partial<Pick<ContainerSwarmVolumeEntity, 'decision' | 'state' | 'reason'>> =
      users.length === 0 && !row.placedAt && row.decision?.action === 'start_empty'
        ? {
            decision: null,
            state: 'question',
            reason: found ? 'found_data' : row.candidates.length > 0 ? 'server_unchecked' : null,
          }
        : {};

    if (users.length === 0 && !mayHaveData({ ...row, ...reopened })) await volumes.delete(row.id);
    else await volumes.patch(row.id, { ...reopened, users });
  }

  /** Used data is not reinterpreted: another type or path needs another name. */
  private assertUnchanged(wanted: StackVolume, row: ContainerSwarmVolumeEntity | null): void {
    if (wanted.mixed) {
      throw new ConflictException({
        message: `The volume ${wanted.key} is used by a global service and by another one: use two volumes`,
        code: SWARM_VOLUME_PLACEMENT_CODE,
      });
    }

    if (!row) return;

    const others = row.users.some((user) => user.stack !== wanted.users[0]?.stack);

    if (
      (mayHaveData(row) || others) &&
      (row.kind !== wanted.kind || row.path !== wanted.path || row.perServer !== wanted.perServer)
    ) {
      throw new ConflictException({
        message: `The volume ${row.key} holds data already: its type, path or kind of service cannot change. A volume with a new name starts without this data: create a backup first and restore it there`,
        code: SWARM_VOLUME_PINNED_CODE,
      });
    }
  }

  /** Chooses a server for every volume; those a service needs together get the same one. */
  private async pin(
    swarm: ContainerSwarmEntity,
    stack: string,
    volumes: PlannedVolume[],
    rows: readonly ContainerSwarmVolumeEntity[],
    choices: readonly SwarmStackVolumeChoiceDto[],
  ): Promise<void> {
    const nodes = (await this.nodes.listBySwarmIds([swarm.id])).filter(({ state }) => state !== 'leaving');
    const servers = await this.servers.mapByItemId(nodes);
    const taken = new Set(volumes.map(({ row }) => row?.id));
    const others = rows
      .filter((row) => !taken.has(row.id) && !row.perServer)
      .map((row) => ({ row, planned: null, users: row.users.filter((user) => user.stack !== stack) }));
    const own = volumes
      .filter(({ wanted }) => !wanted.perServer)
      .map((planned) => ({
        row: planned.row,
        planned,
        users: [...(planned.row?.users ?? []).filter((user) => user.stack !== stack), ...planned.wanted.users],
      }));
    const load = volumeLoad(rows);

    for (const group of volumeGroups([...own, ...others])) {
      const planned = group.flatMap((entry) => (entry.planned ? [entry.planned] : []));

      if (planned.length === 0) continue;

      const rules = rulesOf(group.flatMap(({ users }) => users));
      const name = planned[0]?.wanted.key ?? '';
      const fixed = new Map(
        group.flatMap(({ row }) => (row && (row.placedAt || row.state === 'copying') ? [[row.itemId, row]] : [])),
      );
      const wanted = [
        ...new Set(
          planned.flatMap(({ wanted: volume }) => choices.find(({ key }) => key === volume.key)?.itemId ?? []),
        ),
      ];
      const fitting = nodes.filter((node) => node.availability === 'active' && !brokenConstraint(rules, node));

      if (fixed.size > 1 || wanted.length > 1) {
        throw new ConflictException({
          message: `The volume ${name} and others of the same service have to be on one server`,
          code: SWARM_VOLUME_PLACEMENT_CODE,
        });
      }

      const [pinned] = [...fixed.values()];

      if (pinned && wanted[0] && wanted[0] !== pinned.itemId) {
        throw new ConflictException({
          message: `The data of the volume ${pinned.key} is on the server ${pinned.serverName}: move the volume instead`,
          code: SWARM_VOLUME_PINNED_CODE,
        });
      }

      const saved = group.find(({ row }) => row && nodes.some(({ itemId }) => itemId === row.itemId))?.row?.itemId;
      const itemId =
        pinned?.itemId ??
        wanted[0] ??
        (fitting.some((node) => node.itemId === saved) ? saved : null) ??
        defaultServer(nodes, rules, load);
      const node = nodes.find((entry) => entry.itemId === itemId);

      if (wanted[0] && !node) throw new BadRequestException('The server is not part of the swarm');

      const broken = node ? brokenConstraint(rules, node) : null;

      if (
        broken ||
        (!node && !pinned && nodes.length > 0) ||
        (wanted[0] && !pinned && node?.availability !== 'active')
      ) {
        throw new ConflictException({
          message: broken
            ? `The volume ${name} is pinned to the server ${serverLabel(servers.get(itemId as string))}, which the placement rule "${broken}" excludes`
            : wanted[0]
              ? `The server ${serverLabel(servers.get(wanted[0]))} is drained`
              : `No server of the swarm fits the placement rules of the services with the volume ${name}`,
          code: SWARM_VOLUME_PLACEMENT_CODE,
        });
      }

      for (const volume of planned) {
        volume.itemId = itemId ?? null;
        volume.serverName = pinned?.serverName ?? (itemId ? serverLabel(servers.get(itemId)) : null);
        volume.servers = pinned ? [] : fitting.map((entry) => entry.itemId);
      }

      if (itemId) load.set(itemId, (load.get(itemId) ?? 0) + planned.filter(({ row }) => !row).length);
    }
  }
}
