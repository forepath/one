import { createHash } from 'node:crypto';

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import {
  MAX_SWARM_STACK_VOLUMES,
  MAX_SWARM_VOLUMES,
  SWARM_LOCAL_DATA_CODE,
  SWARM_VOLUME_CHANGED_CODE,
  SWARM_VOLUME_DELETE_CODE,
  SWARM_VOLUME_IN_USE_CODE,
  SWARM_VOLUME_NOT_DELETED_CODE,
  SWARM_VOLUME_NOT_READY_CODE,
  SWARM_VOLUME_NOT_RESTORED_CODE,
  SWARM_VOLUME_OLDER_CODE,
  SWARM_VOLUME_PINNED_CODE,
  SWARM_VOLUME_PLACEMENT_CODE,
  SWARM_VOLUME_QUESTION_CODE,
  SWARM_VOLUME_REPLICAS_CODE,
  SWARM_VOLUME_RESTORED_CODE,
  SWARM_VOLUME_SERVER_OFF_CODE,
  type SwarmVolumeKeptReason,
} from '../constants/container-swarm-volumes.constants';
import { SWARM_LIMIT_REACHED_CODE } from '../constants/container-swarm.constants';
import type {
  SwarmAffectedVolumeDto,
  SwarmDeletedVolumeDto,
  SwarmRestoredVolumeDto,
  SwarmStackVolumeChoiceDto,
  SwarmStackVolumeDto,
  SwarmVolumeDecisionDto,
  SwarmVolumeDto,
  SwarmVolumeMoveDto,
  SwarmVolumeQuestionDto,
} from '../dto/container-swarm-volume.dto';
import type { ContainerSwarmNodeEntity } from '../entities/container-swarm-node.entity';
import type { ContainerSwarmVolumeCopyEntity } from '../entities/container-swarm-volume-copy.entity';
import {
  type ContainerSwarmVolumeEntity,
  foundData,
  uncheckedServers,
} from '../entities/container-swarm-volume.entity';
import type { ContainerSwarmEntity } from '../entities/container-swarm.entity';
import { ContainerSwarmNodesRepository } from '../repositories/container-swarm-nodes.repository';
import type { ContainerSwarmStacksRepository } from '../repositories/container-swarm-stacks.repository';
import {
  ContainerSwarmVolumesRepository,
  type SwarmStorageTransaction,
  type SwarmVolumePatch,
} from '../repositories/container-swarm-volumes.repository';
import {
  type ComposeStorage,
  isSystemPath,
  storageProblemText,
  volumeDirectory,
} from '../utils/container-compose-storage.utils';
import {
  brokenConstraint,
  canContinue,
  defaultServer,
  imageVolumes,
  keptVolumes,
  matchesConstraint,
  mayHaveData,
  rulesOf,
  serviceStorage,
  type StackVolume,
  stackVolumes,
  volumeGroups,
  volumeIdOfPath,
  volumeLoad,
  volumeWaitText,
} from '../utils/container-swarm-volume-plan.utils';

import { ContainerSwarmServersService, type SwarmServer } from './container-swarm-servers.service';
import {
  ABANDONED_COPY,
  ContainerSwarmVolumeHostsService,
  isJoined,
  serverLabel,
  type VolumeDeletion,
} from './container-swarm-volume-hosts.service';

type Row = ContainerSwarmVolumeEntity;

/** One volume of a stack that is about to be saved. */
interface PlannedVolume {
  wanted: StackVolume;
  /** What is saved for it already, or the kept volume it takes over. */
  row: Row | null;
  itemId: string | null;
  serverName: string | null;
  /** Servers it may be pinned to. */
  servers: string[];
  question: SwarmStackVolumeDto['question'];
  adoptable: Row[];
}

export interface StackStoragePlan {
  volumes: PlannedVolume[];
  /** Volumes the stack no longer uses. */
  released: Row[];
  stack: string;
  /** What the plan is based on, compared again when it is saved. */
  basis: string;
}

export interface StackStorageInput {
  stack: string;
  storage: ComposeStorage;
  choices: readonly SwarmStackVolumeChoiceDto[];
}

/**
 * Local data as far as requests are concerned: which server it belongs to, what has to be decided before something is
 * saved, and which volumes a change of the swarm would stop. The work on the servers is done by the reconciler.
 */
@Injectable()
export class ContainerSwarmStorageService {
  constructor(
    private readonly volumes: ContainerSwarmVolumesRepository,
    private readonly nodes: ContainerSwarmNodesRepository,
    private readonly servers: ContainerSwarmServersService,
    private readonly hosts: ContainerSwarmVolumeHostsService,
  ) {}

  // ---- stacks ----

  /** Refuses what can never work; open questions are part of the plan. */
  async plan(swarm: ContainerSwarmEntity, { stack, storage, choices }: StackStorageInput): Promise<StackStoragePlan> {
    const problem = storage.problems[0];

    if (problem) {
      throw problem.code === 'replicas'
        ? new ConflictException({ message: storageProblemText(problem), code: SWARM_VOLUME_REPLICAS_CODE })
        : new BadRequestException(storageProblemText(problem));
    }

    const rows = await this.volumes.findBySwarmId(swarm.id);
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
    const used = new Set([...known.values()].filter((row): row is Row => !!row));

    assertVolumeLimit(rows, stack, wanted.length, [...known.values()].filter((row) => !row).length);

    const adopted = new Set<Row>();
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
    saveStack: (stacks: ContainerSwarmStacksRepository) => Promise<T>,
  ): Promise<T> {
    this.assertAnswered(plan);

    return await this.volumes.transaction(swarm.id, async ({ volumes, stacks }) => {
      // Another request may have taken a kept volume, or started to move or delete it.
      if (basisOf(await volumes.findBySwarmId(swarm.id)) !== plan.basis) {
        throw new ConflictException({
          message: 'The volumes of the swarm have changed meanwhile: check the stack again and save it',
          code: SWARM_VOLUME_CHANGED_CODE,
        });
      }

      await this.write(volumes, swarm, plan);

      return await saveStack(stacks);
    });
  }

  private async write(
    volumes: SwarmStorageTransaction['volumes'],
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

  /** The stack goes: its data stays where it is and is offered again. */
  async forgetStack(
    swarmId: string,
    stack: string,
    removeStack: (stacks: ContainerSwarmStacksRepository) => Promise<void>,
  ): Promise<void> {
    await this.volumes.transaction(swarmId, async ({ volumes, stacks }) => {
      const rows = (await volumes.findBySwarmId(swarmId)).filter(({ users }) =>
        users.some((user) => user.stack === stack),
      );

      for (const row of rows) await this.release(volumes, row, stack);

      await removeStack(stacks);
    });
  }

  private async release(volumes: SwarmStorageTransaction['volumes'], row: Row, stack: string): Promise<void> {
    const users = row.users.filter((user) => user.stack !== stack);
    const found = foundData(row.candidates).length > 0;
    // Nobody works on an answer to start empty without a service: it is a question again. A take over goes on.
    const reopened: Partial<Pick<Row, 'decision' | 'state' | 'reason'>> =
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
  private assertUnchanged(wanted: StackVolume, row: Row | null): void {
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
    rows: readonly Row[],
    choices: readonly SwarmStackVolumeChoiceDto[],
  ): Promise<void> {
    const nodes = (await this.nodes.findBySwarmIds([swarm.id])).filter(({ state }) => state !== 'leaving');
    const servers = await this.servers.findAll(nodes);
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

  // ---- changes of the swarm ----

  /** Volumes whose services stop when a server is drained, leaves, or (without `nodes`) the swarm is dissolved. */
  async affected(swarm: ContainerSwarmEntity, nodes?: readonly ContainerSwarmNodeEntity[]): Promise<Row[]> {
    const rows = (await this.volumes.findBySwarmId(swarm.id)).filter(({ placedAt }) => placedAt);

    if (!nodes) return rows;

    const ids = new Set(nodes.map(({ itemId }) => itemId));
    const copies = await this.volumes.findCopies(rows.filter(({ perServer }) => perServer).map(({ id }) => id));

    return rows.filter(
      ({ id, itemId, perServer }) =>
        (itemId && ids.has(itemId)) ||
        (perServer &&
          copies.some(
            (copy) =>
              copy.volumeId === id && ids.has(copy.itemId) && copy.state !== 'retired' && copy.state !== 'deleting',
          )),
    );
  }

  /** Volumes whose services may no longer run on their server once it has another role. */
  async affectedByRole(
    swarm: ContainerSwarmEntity,
    node: ContainerSwarmNodeEntity,
    role: ContainerSwarmNodeEntity['role'],
  ): Promise<Row[]> {
    return (await this.affected(swarm, [node])).filter(({ users }) =>
      rulesOf(users).some(
        (rule) =>
          matchesConstraint(rule, node) !== false &&
          matchesConstraint(rule, {
            ...node,
            role,
          }) === false,
      ),
    );
  }

  /**
   * `confirm`: from the answer that listed the volumes. When others are affected by now, they are listed again. It only
   * counts for the same `change`, described with everything that decides what it does.
   */
  assertConfirmed(rows: readonly Row[], confirm: string | undefined, change: readonly unknown[]): void {
    const expected = confirmation([JSON.stringify(change), ...rows.map(({ id }) => id)]);

    if (rows.length === 0 || confirm === expected) return;

    throw new ConflictException({
      message: `Services with local data are affected: ${rows.length} volumes. Confirm to go on`,
      code: SWARM_LOCAL_DATA_CODE,
      confirm: expected,
      volumes: rows.map(
        ({ id, stackName, key, users, serverName }): SwarmAffectedVolumeDto => ({
          id,
          stack: stackName || null,
          key,
          services: serviceNames(users),
          serverName,
        }),
      ),
    });
  }

  /** Before a service is scaled or restarted, whoever deployed it. `spec`: as Docker describes it. */
  async assertServiceChange(swarm: ContainerSwarmEntity, spec: unknown, replicas: number | null): Promise<void> {
    if (replicas === 0) return;

    const { name, volumeIds, open } = serviceStorage(spec, isSystemPath, volumeIdOfPath);

    if (volumeIds.length === 0 && !open) return;

    if (replicas !== null && replicas > 1) {
      throw new ConflictException({
        message: storageProblemText({ code: 'replicas', service: name, value: String(replicas) }),
        code: SWARM_VOLUME_REPLICAS_CODE,
      });
    }

    if (open) {
      throw new ConflictException({
        message: `The service ${name} keeps local data that is not protected: deploy it as a stack`,
        code: SWARM_VOLUME_NOT_READY_CODE,
      });
    }

    const rows = await this.volumes.findBySwarmId(swarm.id);
    const blocked = volumeIds.map((id) => rows.find((row) => row.id === id)).find((row) => row?.state !== 'ready');

    if (blocked !== undefined || volumeIds.some((id) => !rows.some((row) => row.id === id))) {
      throw new ConflictException({
        message: blocked
          ? `The volume ${blocked.key} of the service ${name} is not ready`
          : `The volume of the service ${name} is not known any more`,
        code: SWARM_VOLUME_NOT_READY_CODE,
      });
    }
  }

  // ---- volumes ----

  /** Stacks that were deployed, but have a service that cannot start now: what the first of its volumes waits for. */
  async waitingStacks(swarmId: string): Promise<Map<string, string>> {
    const waiting = new Map<string, string>();

    for (const row of await this.volumes.findBySwarmId(swarmId)) {
      const text = volumeWaitText(row);

      for (const { stack } of text ? row.users : []) if (!waiting.has(stack)) waiting.set(stack, text as string);
    }

    return waiting;
  }

  async list(swarm: ContainerSwarmEntity, stack?: string): Promise<SwarmVolumeDto[]> {
    const rows = (await this.volumes.findBySwarmId(swarm.id)).filter(
      ({ users }) => !stack || users.some((user) => user.stack === stack),
    );
    const copies = await this.volumes.findCopies(rows.map(({ id }) => id));
    const nodes = await this.nodes.findBySwarmIds([swarm.id]);
    const servers = copies.some(({ itemId }) => nodes.some((node) => node.itemId === itemId))
      ? await this.servers.findAll(nodes)
      : new Map<string, SwarmServer>();

    return rows.map((row) => toVolumeDto(row, copies, servers, nodes));
  }

  /** The customer decides what happens with a volume; done in the background. */
  async decide(swarm: ContainerSwarmEntity, volumeId: string, dto: SwarmVolumeDecisionDto): Promise<Row> {
    const row = await this.volume(swarm, volumeId);

    if (row.decision) throw notReady(`The volume ${row.key} is being changed already`);

    const { itemIds, unchecked = [] } = await this.assertShown(swarm, row, dto.question);

    if (dto.action === 'accept') {
      if (row.state !== 'outdated') throw notReady(`The volume ${row.key} is not outdated`);

      await this.answer(row, { decision: { action: 'accept', itemIds } });

      return row;
    }

    if (dto.action === 'start_empty') {
      const open =
        row.state === 'question' ||
        row.state === 'missing' ||
        (row.state === 'failed' && foundData(row.candidates).length > 0);

      if (!open) throw notReady(`The volume ${row.key} does not wait for a decision`);

      // Only who was shown the result of the search for earlier data has decided about it. Anything else goes on to it.
      const final =
        row.placedAt ||
        row.state === 'failed' ||
        row.reason === 'found_data' ||
        (row.reason === 'server_unchecked' && unchecked.length > 0);

      await this.answer(
        row,
        final
          ? {
              ...(row.placedAt ? {} : { state: 'planned', reason: null }),
              decision: { action: 'start_empty', itemIds, unchecked },
            }
          : searchedAgain(row),
      );

      return row;
    }

    const source = foundData(row.candidates).find(
      (entry) => entry.itemId === dto.itemId && entry.source === dto.source,
    );

    if (!source || (row.state !== 'question' && row.state !== 'failed')) {
      throw new BadRequestException('No such data was found for this volume');
    }

    if (source.source.startsWith('volume:')) {
      return await this.takeKept(swarm, row, source.source.slice('volume:'.length));
    }

    const group = row.perServer ? [] : await this.assertCanGo(swarm, row, source.itemId, 'placed');
    // The data of the customer is used where it is; only the server is chosen.
    const isPath = source.source === 'path';

    await this.answer(row, {
      state: isPath ? 'planned' : 'copying',
      reason: null,
      decision: isPath
        ? { action: 'start_empty', unchecked }
        : { action: 'take_over', itemId: source.itemId, source: source.source, unchecked },
    });

    // Volumes without data follow, once the answer counts.
    for (const { id } of group.filter((entry) => !entry.placedAt && entry.itemId !== source.itemId)) {
      await this.volumes.patch(id, { itemId: source.itemId, serverName: source.serverName });
    }

    return row;
  }

  /** The kept volume gets the name and the services of the new one, which never had data. */
  private async takeKept(swarm: ContainerSwarmEntity, row: Row, keptId: string): Promise<Row> {
    const kept = await this.volumes.findByIdAndSwarmId(keptId, swarm.id);
    const { stackName, key, earlierName, fromImage, users } = row;
    const usable = (volume: Row | null | undefined) =>
      !row.placedAt && !!volume && canContinue(volume, users[0]?.stack ?? '', row);

    if (!usable(kept)) throw notReady(`The kept volume cannot be used for ${key}`);

    if (kept.itemId) await this.assertCanGo(swarm, row, kept.itemId, 'placed');

    await this.volumes.transaction(swarm.id, async ({ volumes }) => {
      const now = (await volumes.findBySwarmId(swarm.id)).find((entry) => entry.id === kept.id);

      if (!usable(now)) throw notReady(`The kept volume cannot be used for ${key} any more`);

      await volumes.delete(row.id);

      if (!(await volumes.patchKept(kept.id, { stackName, key, earlierName, fromImage, users }))) {
        throw notReady(`The kept volume cannot be used for ${key} any more`);
      }
    });

    return { ...kept, stackName, key, earlierName, fromImage, users };
  }

  /** A pass may write another question while a request works: the answer only counts for the one it was given to. */
  private async answer(row: Row, patch: SwarmVolumePatch): Promise<void> {
    if (!(await this.volumes.patchUndecided(row.id, patch, row))) throw changedVolume(row);
  }

  /** An answer only counts for what the customer saw. */
  private async assertShown(
    swarm: ContainerSwarmEntity,
    row: Row,
    shown: SwarmVolumeQuestionDto,
  ): Promise<SwarmVolumeQuestionDto> {
    const [current] = (await this.list(swarm)).filter(({ id }) => id === row.id);
    const question = current?.question;

    if (!question) throw notReady(`The volume ${row.key} does not wait for a decision`);

    if (
      question.state !== shown.state ||
      question.reason !== (shown.reason ?? null) ||
      JSON.stringify(question.itemIds) !== JSON.stringify([...new Set(shown.itemIds)].sort()) ||
      JSON.stringify(question.unchecked) !== JSON.stringify([...new Set(shown.unchecked ?? [])].sort())
    ) {
      throw changedVolume(row, current);
    }

    return question;
  }

  /**
   * Another server for used data. Nothing is transferred: the volume was restored there (Backups), or shall start
   * empty. The old server has to be idle, or switched off as the customer confirms; that also ends what was decided for
   * the volume before and waits for this server. Not called while a pass runs.
   */
  async move(swarm: ContainerSwarmEntity, volumeId: string, dto: SwarmVolumeMoveDto): Promise<Row[]> {
    const row = await this.volume(swarm, volumeId);

    if (row.perServer) throw new BadRequestException('Global services keep separate data on every server');

    // Nothing runs that could use it there, and both servers may stay silent for good.
    if (row.users.length === 0 && !row.placedAt) {
      throw notReady(`The volume ${row.key} never started and no service uses it: delete it`);
    }

    if (dto.data === 'current') return await this.cancelMove(swarm, row, dto.itemId);

    if (!mayMove(row)) throw notReady(`The volume ${row.key} has no data yet: choose the server in the stack`);

    if (row.itemId === dto.itemId && row.decision?.action !== 'move') {
      throw new BadRequestException('The volume is on this server already');
    }

    const group = (await this.assertCanGo(swarm, row, dto.itemId, 'any')).filter(
      (volume) => mayMove(volume) && (volume.itemId !== dto.itemId || volume.decision),
    );
    const busy = group.find(
      ({ decision }) =>
        decision && decision.action !== 'move' && (decision.action === 'delete' || dto.serverOff !== true),
    );

    if (busy) throw notReady(`The volume ${busy.key} is being changed already`);

    const nodes = await this.nodes.findBySwarmIds([swarm.id]);
    const servers = await this.servers.findAll(nodes);
    const target = servers.get(dto.itemId);
    const node = nodes.find(({ itemId }) => itemId === dto.itemId);

    if (!node || !isJoined(node) || !target) throw notReady(`The server ${serverLabel(target)} is not ready`);

    // The pin of all of them changes, and with it stops every service that uses one.
    for (const volume of group) await this.assertOldServer(volume, nodes, servers, dto.serverOff === true);

    const copies = await this.volumes.findCopies(group.map(({ id }) => id));
    const restored = new Map<string, SwarmRestoredVolumeDto>();

    if (dto.data === 'restored') {
      for (const volume of group) {
        const own = copies.filter(({ volumeId }) => volumeId === volume.id);

        restored.set(volume.id, await this.assertRestored(target, volume, own, dto.acceptOlder === true));
      }

      assertRestoreConfirmed([...restored.values()], dto.confirm);
    }

    for (const volume of group) {
      // Listed from here on, however the move ends; the same for what the replaced decision began.
      const begun = new Set([...begunOn(volume), ...(dto.data === 'restored' ? [dto.itemId] : [])]);
      const decided = await this.volumes.patchKept(volume.id, {
        state: 'moving',
        reason: null,
        candidates: [],
        decision: {
          action: 'move',
          itemId: dto.itemId,
          data: dto.data,
          serverOff: dto.serverOff === true,
          restoredAt: restored.get(volume.id)?.restoredAt ?? null,
          backupAt: restored.get(volume.id)?.backupAt ?? null,
        },
      });

      if (!decided) throw notReady(`Old data of the volume ${volume.key} is being deleted`);

      const own = copies.filter(({ volumeId }) => volumeId === volume.id);

      for (const itemId of begun) {
        if (volume.kind === 'volume' && !own.some((copy) => copy.itemId === itemId)) {
          await this.volumes.createCopy({ volumeId: volume.id, itemId });
        }
      }
    }

    return group;
  }

  /** Back to where the data still is, for all volumes that move together. */
  private async cancelMove(swarm: ContainerSwarmEntity, row: Row, itemId: string): Promise<Row[]> {
    const { decision } = row;

    if (decision?.action !== 'move') throw notReady(`The volume ${row.key} is not being moved`);

    if (row.itemId !== itemId) throw new BadRequestException('The volume was not on this server');

    const group = (
      volumeGroups((await this.volumes.findBySwarmId(swarm.id)).filter(({ perServer }) => !perServer)).find((entry) =>
        entry.some(({ id }) => id === row.id),
      ) ?? [row]
    ).filter((volume) => volume.decision?.action === 'move' && volume.itemId === itemId);
    const copies = await this.volumes.findCopies(group.map(({ id }) => id));
    const old = new Map(copies.filter((copy) => copy.itemId === itemId).map((copy) => [copy.volumeId, copy]));
    const locked = group.find(({ id }) => old.get(id)?.state === 'retired');

    if (locked) {
      throw notReady(
        `The data of the volume ${locked.key} on the old server is locked already: restore it there from a backup, or choose another server`,
      );
    }

    const node = (await this.nodes.findBySwarmIds([swarm.id])).find((entry) => entry.itemId === itemId);
    const server = node ? (await this.servers.findAll([node])).get(itemId) : undefined;

    for (const volume of group) {
      const { id } = volume;
      const inspection = server ? await this.hosts.inspect(server, id) : null;
      const known = old.get(id)?.count ?? 0;

      await this.leaveTargets(
        volume,
        copies.filter(({ volumeId }) => volumeId === id),
      );
      await this.volumes.patch(id, {
        state: 'waiting',
        reason: null,
        // The move may have locked the data already. It is only opened again if nothing older took its place.
        decision: inspection && inspection.count >= known ? { action: 'accept', itemIds: [itemId] } : null,
      });
    }

    return group;
  }

  /** What was restored for a move that is over stays as an old copy, which can be deleted. */
  private async leaveTargets(row: Row, copies: readonly ContainerSwarmVolumeCopyEntity[]): Promise<void> {
    for (const { id } of copies.filter(({ itemId, state }) => state === 'creating' && itemId !== row.itemId)) {
      await this.volumes.patchCopy(id, ABANDONED_COPY);
    }

    // A move from before its target was noted.
    for (const itemId of row.kind === 'volume' ? begunOn(row) : []) {
      if (itemId === row.itemId || copies.some((copy) => copy.itemId === itemId)) continue;

      await this.volumes.createCopy({ volumeId: row.id, itemId, ...ABANDONED_COPY });
    }
  }

  /**
   * Deletes the data of a volume nobody uses, or the old copies of one that moved away. Only called while no pass runs.
   * `confirm`: from the answer that showed what goes. `servicesOf`: services Docker has with the volume, whoever
   * deployed them. `suspended`: also on servers of suspended services. `deleted`: called for every server whose data is gone, also when a later one fails.
   */
  async deleteData(
    swarm: ContainerSwarmEntity,
    volumeId: string,
    confirm: string | undefined,
    suspended: boolean,
    servicesOf: (volumeId: string) => Promise<string[]>,
    deleted: (row: Row, serverName: string | null) => Promise<void>,
  ): Promise<void> {
    const row = await this.volume(swarm, volumeId);
    const entry = row.users.length === 0;
    // Never in use: what is on the servers is at most a copy of data that stays where it was found.
    const unborn = entry && !row.placedAt;
    const all = await this.volumes.findCopies([row.id]);
    const copies: DeletedCopy[] = all
      .filter(({ itemId, state }) => state !== 'deleting' && (entry || (state === 'retired' && itemId !== row.itemId)))
      // What a failure leaves behind is the latest data.
      .sort((a, b) => Number(a.itemId === row.itemId) - Number(b.itemId === row.itemId));

    if (row.reason === 'deleting' || (copies.length === 0 && all.some(({ state }) => state === 'deleting'))) {
      throw notDeleted(row, 'deleting');
    }

    if (
      !unborn &&
      ((row.decision && row.decision.action !== 'delete') || row.state === 'moving' || row.state === 'copying')
    ) {
      throw notDeleted(row, 'changing');
    }

    if (!entry && copies.length === 0) throw notDeleted(row, 'in_use', serviceNames(row.users)[0]);

    // What is left on the old server may be all there is.
    if (!entry && row.state !== 'ready') throw notDeleted(row, 'last_copy');

    if (unborn) copies.push(...begunCopies(row, all));

    const [service] = entry ? await servicesOf(row.id) : [];

    if (service) throw notDeleted(row, 'in_use', service);

    // Also those that left the swarm meanwhile. Volumes of other drivers have nothing on them.
    const servers = new Map(
      copies.length > 0 && row.kind !== 'plugin'
        ? (await this.servers.findByUser(swarm.userId)).map((server) => [server.item.id, server])
        : [],
    );
    const gone = await this.servers.findDeleted(
      swarm.userId,
      copies.map(({ itemId }) => itemId).filter((itemId) => !servers.has(itemId)),
    );
    const work = async (copy: DeletedCopy, remove: boolean): Promise<VolumeDeletion> => {
      // The data went with the server.
      if (row.kind === 'plugin' || gone.has(copy.itemId)) return { lastUsedAt: null };

      const server = servers.get(copy.itemId);
      const result = server
        ? await this.hosts.delete(server, row.id, remove)
        : { kept: 'unreachable' as const, user: null };

      if ('kept' in result) {
        const label = server ? serverLabel(server) : row.serverName;

        // It answered a moment ago: the data may be gone already.
        throw notDeleted(
          row,
          remove && result.kept === 'unreachable' ? 'unconfirmed' : result.kept,
          result.user,
          label,
        );
      }

      return result;
    };
    const isClosed = ({ itemId }: DeletedCopy) => !suspended && !!servers.get(itemId)?.missing.includes('suspended');
    const closed = unborn ? undefined : servers.get(copies.find(isClosed)?.itemId ?? '');

    if (closed) throw notDeleted(row, 'suspended', null, serverLabel(closed));

    const shown: SwarmDeletedVolumeDto = {
      id: row.id,
      key: row.key,
      kind: row.kind,
      path: row.path,
      entry,
      copies: [],
      skipped: [],
      directory: volumeDirectory(row.id),
    };
    const targets: DeletedCopy[] = [];
    const nameOf = ({ itemId }: DeletedCopy) =>
      servers.has(itemId) ? serverLabel(servers.get(itemId)) : itemId === row.itemId ? row.serverName : null;
    // Its server may never be back, and nothing of the customer is only there. Folders of the customer stay anyway.
    const skip = (copy: DeletedCopy) => {
      if (row.kind === 'volume') shown.skipped.push({ itemId: copy.itemId, serverName: nameOf(copy) });
    };

    for (const copy of copies) {
      let lastUsedAt: string | null;

      try {
        if (unborn && isClosed(copy)) {
          skip(copy);
          continue;
        }

        lastUsedAt = (await work(copy, false)).lastUsedAt?.toISOString() ?? null;
      } catch (error: unknown) {
        if (unborn && keptReasonOf(error) === 'unreachable') {
          skip(copy);
          continue;
        }

        throw error;
      }

      targets.push(copy);
      shown.copies.push({
        itemId: copy.itemId,
        serverName: nameOf(copy),
        state: copy.state,
        lastUsedAt,
        serverGone: gone.has(copy.itemId),
      });
    }

    // Asked now, in both requests: what the last pass saw may be gone, and the old copy all there is.
    if (!entry && !(await this.isUsable(row, all, servers))) throw notDeleted(row, 'last_copy', null, row.serverName);

    const expected = confirmation([
      JSON.stringify([row.id, row.stackName, row.key, entry]),
      ...shown.copies.map((copy) => JSON.stringify([copy.itemId, copy.state, copy.lastUsedAt, copy.serverGone])),
      ...shown.skipped.map(({ itemId }) => JSON.stringify(['skipped', itemId])),
    ]);

    if (confirm !== expected) {
      throw new ConflictException({
        message: `The data of the volume ${row.key} would be deleted for good. Confirm to go on`,
        code: SWARM_VOLUME_DELETE_CODE,
        confirm: expected,
        volumes: [shown],
      });
    }

    if (!(await this.volumes.claimDeletion(row.id, entry))) throw notDeleted(row, 'changing');

    let open = all.some(({ state }) => state === 'deleting');
    let finishes = false;
    const before = unborn && row.decision?.action !== 'delete' ? row.decision : null;

    try {
      for (const copy of targets) {
        // Known before anything is deleted: whatever is interrupted now is found again.
        const copyId = copy.id ?? (await this.volumes.createCopy({ volumeId: row.id, itemId: copy.itemId })).id;
        const { deleting } = await work(copy, true).catch(async (error: unknown) => {
          if (!copy.id) await this.volumes.deleteCopy(copyId);

          throw error;
        });

        // A large folder: the passes look after it, and end the entry.
        if (deleting) await this.volumes.patchCopy(copyId, { state: 'deleting' });
        else await this.volumes.deleteCopy(copyId);

        open ||= !!deleting;
        await deleted(row, shown.copies.find(({ itemId }) => itemId === copy.itemId)?.serverName ?? null);
      }

      finishes = entry && open;

      if (entry && !open) await this.volumes.delete(row.id);
    } finally {
      await this.volumes.patch(row.id, finishes ? { state: 'waiting', reason: 'deleting' } : { decision: before });
    }

    if (targets.length === 0) await deleted(row, null);
  }

  /** Whether the server with the data in use answers and has it, as good as Decabill knows it. */
  private async isUsable(
    row: Row,
    copies: readonly ContainerSwarmVolumeCopyEntity[],
    servers: ReadonlyMap<string, SwarmServer>,
  ): Promise<boolean> {
    if (row.kind === 'plugin') return true;

    const copy = copies.find(({ itemId }) => itemId === row.itemId);
    const server = copy && servers.get(copy.itemId);

    if (!server) return false;

    const status = await this.hosts.status(server);
    const seen = status instanceof Map ? status.get(row.id) : undefined;

    if (!seen || !['ready', 'running'].includes(seen.state) || seen.held || seen.count < copy.count) return false;

    return (await this.hosts.inspect(server, row.id))?.data === 'filled';
  }

  async volume(swarm: ContainerSwarmEntity, volumeId: string): Promise<Row> {
    const row = await this.volumes.findByIdAndSwarmId(volumeId, swarm.id);

    if (!row) throw new NotFoundException('Volume not found');

    return row;
  }

  /** The volumes that have to be on the same server, if all of them can go there. */
  private async assertCanGo(
    swarm: ContainerSwarmEntity,
    row: Row,
    itemId: string,
    fixed: 'placed' | 'any',
  ): Promise<Row[]> {
    const rows = await this.volumes.findBySwarmId(swarm.id);
    const node = (await this.nodes.findBySwarmIds([swarm.id])).find((entry) => entry.itemId === itemId);

    if (!node || node.state === 'leaving') throw new BadRequestException('The server is not part of the swarm');

    const group = volumeGroups(rows.filter(({ perServer }) => !perServer)).find((entry) =>
      entry.some(({ id }) => id === row.id),
    ) ?? [row];
    const broken = brokenConstraint(rulesOf(group.flatMap(({ users }) => users)), node);

    if (broken) {
      throw new ConflictException({
        message: `The placement rule "${broken}" of a service excludes this server`,
        code: SWARM_VOLUME_PLACEMENT_CODE,
      });
    }

    const elsewhere = group.find((entry) => entry.id !== row.id && entry.placedAt && entry.itemId !== itemId);

    if (fixed === 'placed' && elsewhere) {
      throw new ConflictException({
        message: `The volume ${elsewhere.key} of the same service is on the server ${elsewhere.serverName}`,
        code: SWARM_VOLUME_PLACEMENT_CODE,
      });
    }

    return group;
  }

  private async assertOldServer(
    row: Row,
    nodes: readonly ContainerSwarmNodeEntity[],
    servers: ReadonlyMap<string, SwarmServer>,
    confirmedOff: boolean,
  ): Promise<void> {
    const old = nodes.find(({ itemId }) => itemId === row.itemId);
    const server = old ? servers.get(old.itemId) : undefined;
    const inspection = server ? await this.hosts.inspect(server, row.id) : null;

    if (inspection && inspection.users > 0 && old?.state === 'ready') {
      throw new ConflictException({
        message: `The volume ${row.key} is in use on the server ${row.serverName}: scale its services to 0 first`,
        code: SWARM_VOLUME_IN_USE_CODE,
      });
    }

    // It answers Decabill but not the swarm: its container is stopped before the pin changes.
    if (inspection || confirmedOff) return;

    throw new ConflictException({
      message: `The server ${row.serverName} does not answer and may still write to its data: switch it off and confirm that`,
      code: SWARM_VOLUME_SERVER_OFF_CODE,
    });
  }

  /**
   * The data on the target has to come from a restore. A directory the volume moved away from has data too, but old one:
   * only a restore raises its counter. Paths of the customer may be filled by hand: then it is a question.
   */
  private async assertRestored(
    server: SwarmServer,
    row: Row,
    copies: readonly ContainerSwarmVolumeCopyEntity[],
    acceptOlder: boolean,
  ): Promise<SwarmRestoredVolumeDto> {
    const { id, key, kind } = row;
    const here = copies.find(
      ({ itemId, state }) => itemId === server.item.id && state !== 'creating' && state !== 'deleting',
    );
    const known = Math.max(0, ...copies.filter((copy) => copy !== here).map(({ count }) => count));

    if (kind === 'plugin') return { id, key, restoredAt: null, backupAt: null };

    if (here?.state === 'retired' && !here.held) {
      throw notReady(
        `The old data of the volume ${key} on the server ${serverLabel(server)} is not locked yet: try again later`,
      );
    }

    const inspection = await this.hosts.inspect(server, id);
    const isPath = kind !== 'volume';
    const filled = isPath
      ? ((await this.hosts.search(server, [row], [])) ?? []).length > 0
      : inspection?.data === 'filled';
    const untouched = !!here && (inspection?.count ?? 0) <= here.count;

    if (!inspection || !filled || (untouched && !isPath)) {
      throw new ConflictException({
        message: `The volume ${key} is not on the server ${serverLabel(server)}: restore it there from a backup first`,
        code: SWARM_VOLUME_NOT_RESTORED_CODE,
      });
    }

    if ((untouched || (!isPath && inspection.count < known)) && !acceptOlder) {
      throw new ConflictException({
        message: `The data of the volume ${key} on the server ${serverLabel(server)} is older than the last known state`,
        code: SWARM_VOLUME_OLDER_CODE,
      });
    }

    // Without a note of the restore, its counter still tells when it was.
    const at = inspection.restored?.at ?? (inspection.count >= FIRST_RESTORE_TIME ? inspection.count : null);

    return { id, key, restoredAt: isoTime(at), backupAt: isoTime(inspection.restored?.backupAt ?? null) };
  }
}

/** Counters below only counted starts. */
const FIRST_RESTORE_TIME = 1_700_000_000;

function isoTime(seconds: number | null): string | null {
  return seconds === null ? null : new Date(seconds * 1000).toISOString();
}

/** Short stand-in for exactly these things in this state, in any order. */
export function confirmation(parts: readonly string[]): string {
  return createHash('sha256')
    .update(JSON.stringify([...parts].sort()))
    .digest('hex')
    .slice(0, 32);
}

/** The customer has seen how old the data is before the service starts on it. */
function assertRestoreConfirmed(volumes: SwarmRestoredVolumeDto[], confirm: string | undefined): void {
  const expected = confirmation(
    volumes.map((volume) => JSON.stringify([volume.id, volume.restoredAt, volume.backupAt])),
  );

  if (confirm === expected) return;

  const text = volumes
    .map(({ key, restoredAt, backupAt }) =>
      [key, `restored ${restoredAt ?? 'at an unknown time'}`, ...(backupAt ? [`backup of ${backupAt}`] : [])].join(
        ', ',
      ),
    )
    .join('; ')
    .slice(0, 500);

  throw new ConflictException({
    message: `Everything written after the backup is lost: ${text}. Confirm to go on`,
    code: SWARM_VOLUME_RESTORED_CODE,
    confirm: expected,
    volumes,
  });
}

function assertVolumeLimit(rows: readonly Row[], stack: string, wanted: number, added: number): void {
  const others = rows.filter(({ users }) => users.some((user) => user.stack !== stack)).length;

  if (others + wanted <= MAX_SWARM_STACK_VOLUMES && rows.length + added <= MAX_SWARM_VOLUMES) return;

  throw new ConflictException({
    message: `A swarm can have at most ${MAX_SWARM_STACK_VOLUMES} volumes with local data in use, and ${MAX_SWARM_VOLUMES} with the kept ones`,
    code: SWARM_LIMIT_REACHED_CODE,
  });
}

/** `id` null: a copy that was begun and has no entry yet. */
type DeletedCopy = Pick<ContainerSwarmVolumeCopyEntity, 'itemId' | 'state'> & { id: string | null };

/** Server on which the open decision left data, or may have: taken over in part, or restored for a move. */
function begunOn({ decision }: Row): string[] {
  return decision?.action === 'take_over' || (decision?.action === 'move' && decision.data === 'restored')
    ? [decision.itemId]
    : [];
}

/** Servers on which data was being taken over, or to which it was being moved. */
function begunCopies(row: Row, copies: readonly ContainerSwarmVolumeCopyEntity[]): DeletedCopy[] {
  const { decision, itemId: old } = row;

  if (decision?.action !== 'take_over' && decision?.action !== 'move') return [];

  const servers = row.perServer ? foundData(row.candidates).map(({ itemId }) => itemId) : [decision.itemId];

  if (decision.action === 'move' && old) servers.push(old);

  return [...new Set(servers)]
    .filter((itemId) => !copies.some((copy) => copy.itemId === itemId))
    .map((itemId) => ({ id: null, itemId, state: 'creating' }));
}

function keptReasonOf(error: unknown): SwarmVolumeKeptReason | undefined {
  return error instanceof ConflictException
    ? (error.getResponse() as { reason?: SwarmVolumeKeptReason }).reason
    : undefined;
}

const KEPT_TEXTS: Readonly<Record<SwarmVolumeKeptReason, string>> = {
  in_use: 'it is still used',
  restoring: 'a backup is being restored into it',
  backup: 'a backup or a restore is running on the server: try again when it is done',
  changing: 'it is being changed',
  deleting: 'it is being deleted already; if its server does not answer, this goes on when it is back',
  unconfirmed:
    'the connection ended while the server was deleting, so the data may be gone: the state of the volume shows it',
  suspended: 'the service of the server is suspended',
  last_copy: 'the data in use is missing, empty or cannot be checked now, so this may be the only copy left',
  unreachable: 'the server or its Docker does not answer',
  outside: 'a link or a mount in its folder leads outside of it',
  unclear: 'Docker could not say what uses it, and nothing was deleted: try again',
  set_aside: 'its folder was made again meanwhile, so the data is in another folder now',
  failed: 'the server could not delete all of it',
};

function notDeleted(
  { key }: Pick<Row, 'key'>,
  reason: SwarmVolumeKeptReason,
  user?: string | null,
  serverName?: string | null,
): ConflictException {
  const details = [user && (reason === 'set_aside' ? user : `by ${user}`), serverName && `on the server ${serverName}`]
    .filter(Boolean)
    .join(' ');

  return new ConflictException({
    message: `The volume ${key} was not deleted: ${KEPT_TEXTS[reason]}${details ? ` (${details})` : ''}`,
    code: SWARM_VOLUME_NOT_DELETED_CODE,
    reason,
    usedBy: user ?? null,
    serverName: serverName ?? null,
  });
}

function changedVolume({ key }: Pick<Row, 'key'>, current?: SwarmVolumeDto): ConflictException {
  return new ConflictException({
    message: `The volume ${key} has changed meanwhile: look at it again before you decide`,
    code: SWARM_VOLUME_CHANGED_CODE,
    ...(current ? { volumes: [current] } : {}),
  });
}

function notReady(message: string): ConflictException {
  return new ConflictException({ message, code: SWARM_VOLUME_NOT_READY_CODE });
}

/** Also data that is being taken over: its server may be gone before that is done. */
function mayMove({ placedAt, decision }: Row): boolean {
  return !!placedAt || decision?.action === 'take_over';
}

/** Earlier data is looked for once more. Until then a volume that may have some is not taken for a new one. */
function searchedAgain(row: Row): SwarmVolumePatch {
  return mayHaveData(row)
    ? { state: 'planned', reason: 'searching', candidates: [], decision: null }
    : { state: 'planned', reason: null, candidates: [], decision: null };
}

/** Everything a plan was made of: who uses which data, and what happens with it. */
function basisOf(rows: readonly Row[]): string {
  return JSON.stringify(
    rows
      .map((row) => [
        row.id,
        row.stackName,
        row.key,
        row.kind,
        row.perServer,
        row.itemId,
        mayHaveData(row),
        row.decision?.action ?? null,
        row.users.map(({ stack, service, target }) => [stack, service, target]),
      ])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
}

function isSame(row: Row, volume: StackVolume): boolean {
  return row.stackName === volume.stackName && row.key === volume.key;
}

function serviceNames(users: Row['users']): string[] {
  return [...new Set(users.map(({ stack, service }) => `${stack}_${service}`))];
}

function toVolumeDto(
  row: Row,
  copies: readonly ContainerSwarmVolumeCopyEntity[],
  servers: ReadonlyMap<string, SwarmServer>,
  nodes: readonly ContainerSwarmNodeEntity[],
): SwarmVolumeDto {
  const own = copies.filter(({ volumeId }) => volumeId === row.id);

  return {
    id: row.id,
    stack: row.stackName || null,
    key: row.key,
    kind: row.kind,
    path: row.path,
    directory: volumeDirectory(row.id),
    fromImage: row.fromImage,
    perServer: row.perServer,
    services: serviceNames(row.users),
    itemId: row.itemId,
    serverName: row.serverName,
    state: row.state,
    reason: row.reason,
    candidates: foundData(row.candidates),
    unchecked: uncheckedServers(row.candidates),
    question: openQuestion(row, own, nodes),
    placedAt: row.placedAt?.toISOString() ?? null,
    copies: own.map(({ itemId, state, seenAt, restoredAt, backupAt }) => ({
      itemId,
      serverName: servers.has(itemId)
        ? serverLabel(servers.get(itemId))
        : itemId === row.itemId
          ? row.serverName
          : null,
      state,
      seenAt: seenAt?.toISOString() ?? null,
      restoredAt: restoredAt?.toISOString() ?? null,
      backupAt: backupAt?.toISOString() ?? null,
    })),
  };
}

/** What the customer has to decide, and for which servers. */
function openQuestion(
  row: Row,
  copies: readonly ContainerSwarmVolumeCopyEntity[],
  nodes: readonly ContainerSwarmNodeEntity[],
): SwarmVolumeQuestionDto | null {
  const { state, reason } = row;
  const candidates = foundData(row.candidates);

  // Without a service nothing starts: the stack comes back, or the entry goes.
  if (!row.placedAt && row.users.length === 0) return null;

  const open = state === 'missing' || state === 'outdated' || state === 'question';

  if (row.decision || (!open && !(state === 'failed' && candidates.length > 0))) return null;

  const itemIds =
    state === 'missing' || state === 'outdated'
      ? copies
          .filter(
            (copy) =>
              copy.state === state &&
              (row.perServer ? nodes.some(({ itemId }) => itemId === copy.itemId) : copy.itemId === row.itemId),
          )
          .map(({ itemId }) => itemId)
      : candidates.map(({ itemId }) => itemId);

  return {
    state,
    reason,
    itemIds: [...new Set(itemIds)].sort(),
    unchecked: [...new Set(uncheckedServers(row.candidates).map(({ itemId }) => itemId))].sort(),
  };
}
