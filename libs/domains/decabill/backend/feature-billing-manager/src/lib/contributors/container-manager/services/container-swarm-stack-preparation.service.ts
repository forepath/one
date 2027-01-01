import { Injectable } from '@nestjs/common';

import {
  MAX_SWARM_IMAGE_VOLUMES,
  MAX_SWARM_STACK_VOLUMES,
  MAX_SWARM_VOLUME_KEY_LENGTH,
  MAX_SWARM_VOLUMES,
} from '../constants/container-swarm-volumes.constants';
import type { ContainerSwarmNodeEntity } from '../entities/container-swarm-node.entity';
import type { ContainerSwarmStackEntity } from '../entities/container-swarm-stack.entity';
import {
  type ContainerSwarmVolumeEntity,
  foundData,
  UNCHECKED_SOURCE,
  uncheckedServers,
} from '../entities/container-swarm-volume.entity';
import { ContainerSwarmVolumesRepository } from '../repositories/container-swarm-volumes.repository';
import { ComposeDocumentError, parseEnvFile } from '../utils/container-compose-document.utils';
import { cleanPath, type ComposeStorage, storageProblemText } from '../utils/container-compose-storage.utils';
import { ownedStackDeployInput, type OwnedStackOptions } from '../utils/container-swarm-owned.utils';
import {
  overlayMtuOption,
  type StackServiceVolumes,
  SWARM_SERVICE_NAMES_SCRIPT,
  SWARM_STACK_CONFIG_SCRIPT,
  SWARM_STACK_INVALID_EXIT_CODE,
  swarmStackDeployInput,
} from '../utils/container-swarm-scripts.utils';
import {
  brokenConstraint,
  defaultServer,
  canContinue,
  imageVolumes,
  keptVolumes,
  rulesOf,
  type StackVolume,
  stackVolumes,
  volumeGroups,
  volumeLoad,
  volumeWaitText,
} from '../utils/container-swarm-volume-plan.utils';
import {
  parseImageFacts,
  type SwarmImageFacts,
  swarmImagesScript,
  swarmPathsScript,
} from '../utils/container-swarm-volume-scripts.utils';

import { type ComposeJobOwner, ContainerComposeFilesService } from './container-compose-files.service';
import { ContainerSwarmServersService, runOnServer, UNREACHABLE_EXIT_CODE } from './container-swarm-servers.service';
import {
  ContainerSwarmVolumeHostsService,
  isJoined,
  joinedServers,
  serverLabel,
  type SwarmPass,
} from './container-swarm-volume-hosts.service';
import { candidate, ContainerSwarmVolumesService, type SwarmVolumesView } from './container-swarm-volumes.service';

type Row = ContainerSwarmVolumeEntity;

/**
 * `input`: what is sent to `docker stack deploy`. `blocked`: something has to happen first, looked at again with every
 * pass (`stopping`: soon, because containers are just stopping). `error`: the stack has to be changed.
 */
export type StackPreparation =
  | { input: string; services: StackServiceVolumes[]; owned?: OwnedStackOptions }
  | { blocked: string; stopping?: boolean }
  | { error: string };

const IMAGES_TIMEOUT_MS = 15 * 60_000;
const CONFIG_TIMEOUT_MS = 60_000;

/** Stops a preparation from anywhere below. Null: the stack was saved again, so this file is no longer the right one. */
class Halt extends Error {
  constructor(readonly result: Exclude<StackPreparation, { input: string }> | null) {
    super('Stack is not deployed');
  }
}

/**
 * Everything that has to be true before a stack is deployed, whatever led to the deploy: each service with local data
 * is pinned to one server on which the directory exists and is locked. Every step can be repeated.
 */
@Injectable()
export class ContainerSwarmStackPreparationService {
  constructor(
    private readonly repository: ContainerSwarmVolumesRepository,
    private readonly volumes: ContainerSwarmVolumesService,
    private readonly hosts: ContainerSwarmVolumeHostsService,
    private readonly servers: ContainerSwarmServersService,
    private readonly composeFiles: ContainerComposeFilesService,
  ) {}

  /** `isCurrent`: whether the stack still has the file this started with. Null: it does not. */
  async prepare(
    pass: SwarmPass,
    view: SwarmVolumesView,
    stack: ContainerSwarmStackEntity,
    isCurrent: () => Promise<boolean>,
  ): Promise<StackPreparation | null> {
    const owner: ComposeJobOwner = { customer: pass.swarm.userId, background: true };
    // Volumes must not be written from a file that was replaced meanwhile.
    const assertCurrent = async () => {
      if (!(await isCurrent())) throw new Halt(null);
    };

    try {
      const env = parseEnvFile(stack.envFile ?? '');
      const storage = await this.composeFiles.run(owner, 'storage', stack.composeYaml, env);

      if (storage.problems[0]) throw new Halt({ error: storageProblemText(storage.problems[0]) });

      await assertCurrent();

      let rows = await this.rowsOf(pass, view, stack, storage, false);

      this.assertSettled(pass, rows);
      // Before the images: this is looked at again and again while old containers stop.
      await this.assertFree(pass, view, stack, rows);

      const images = await this.readImages(pass, view, stack, storage);

      await assertCurrent();
      rows = await this.imageRows(pass, view, stack, storage, images);
      await this.settlePins(pass, view, rows);
      this.assertServers(pass, rows);
      await this.searchData(pass, view, rows);
      await this.place(pass, view, rows);
      await this.assertPaths(pass, view, stack, storage);

      if (!(await this.volumes.pin(pass, view))) throw new Halt({ blocked: 'The pins could not be set in the swarm' });

      const extra = imageVolumes(stack.name, storage, view.rows);
      const plan = {
        volumes: Object.fromEntries(
          stackVolumes(stack.name, storage, extra).flatMap((volume) =>
            volume.mountKeys.map((key) => [key, (find(view, volume) as Row).id]),
          ),
        ),
        images: Object.fromEntries(
          storage.services.flatMap(({ service, image }) => {
            const facts = images.get(service);

            return facts && image ? [[service, { image: facts.image, volumes: extra.get(service) ?? [] }]] : [];
          }),
        ),
      };
      const mtu = pass.swarm.mtu ? overlayMtuOption(pass.swarm.mtu) : null;
      const composeYaml = await this.composeFiles.run(owner, 'deployFile', stack.composeYaml, env, plan, mtu);
      // Only for stacks of add-ons: those of customers reach Docker as they are.
      const owned = stack.ownerModule
        ? await this.composeFiles.run(owner, 'ownedFile', composeYaml, env, stack.name)
        : null;
      const input = swarmStackDeployInput({ composeYaml: owned?.composeYaml ?? composeYaml, env });

      await this.assertResolved(pass, owner, input, {
        ids: Object.values(plan.volumes),
        pluginKeys: rows.filter(({ kind }) => kind === 'plugin').map(({ key }) => key),
      });

      await this.assertFree(pass, view, stack, rows);
      await assertCurrent();

      return {
        input: owned ? ownedStackDeployInput(owned, env) : input,
        ...(owned ? { owned: { ...owned, configs: owned.configs.map(({ name }) => name), mtu } } : {}),
        services: storage.services.map(({ service }) => ({
          service,
          volumeIds: rows
            .filter(({ users }) => users.some((user) => user.stack === stack.name && user.service === service))
            .map(({ id }) => id),
        })),
      };
    } catch (error: unknown) {
      if (error instanceof Halt) return error.result;

      if (error instanceof ComposeDocumentError) return { error: error.message };

      throw error;
    }
  }

  // ---- what the stack needs ----

  /** Volumes of the stack; those nobody saved yet (a stack from before) are created. */
  private async rowsOf(
    pass: SwarmPass,
    view: SwarmVolumesView,
    stack: ContainerSwarmStackEntity,
    storage: ComposeStorage,
    imagesKnown: boolean,
  ): Promise<Row[]> {
    const rows: Row[] = [];
    const all = stackVolumes(stack.name, storage, imageVolumes(stack.name, storage, view.rows));
    const used = new Set(all.flatMap((wanted) => find(view, wanted) ?? []));

    for (const wanted of all) {
      if (wanted.mixed) {
        throw new Halt({ error: `The volume ${wanted.key} is used by a global service and by another one` });
      }

      const kept = keptVolumes(view.rows, used, stack.name, wanted);
      const row =
        find(view, wanted) ?? (await this.createRow(pass, view, wanted, keptQuestion(pass, view, wanted, kept)));

      // What was offered may have been taken by another volume.
      if (row.state === 'question' && row.reason === 'kept_data') {
        const { candidates = [] } = keptQuestion(pass, view, wanted, kept);

        if (kept.length === 0) {
          await this.volumes.patch(row, { state: 'planned', reason: null, candidates });
        } else if (JSON.stringify(candidates) !== JSON.stringify(row.candidates)) {
          await this.volumes.patch(row, { candidates });
        }
      }

      if (row.perServer !== wanted.perServer || row.kind !== wanted.kind) {
        throw new Halt({
          error: `The volume ${wanted.key.slice(0, 100)} holds data already: its type or kind of service cannot change. A volume with a new name starts without this data: create a backup first and restore it there`,
        });
      }

      // Written when the stack was saved; services of the file may have changed since for volumes of the images.
      if (imagesKnown || !row.users.some((user) => user.stack === stack.name)) {
        const users = [...row.users.filter((user) => user.stack !== stack.name), ...wanted.users];

        if (JSON.stringify(users) !== JSON.stringify(row.users)) await this.volumes.patch(row, { users });
      }

      rows.push(row);
    }

    return rows;
  }

  private async createRow(
    pass: SwarmPass,
    view: SwarmVolumesView,
    wanted: StackVolume,
    extra: Partial<Pick<Row, 'state' | 'reason' | 'candidates'>> = {},
  ): Promise<Row> {
    if (
      view.rows.length >= MAX_SWARM_VOLUMES ||
      view.rows.filter((row) => row.users.length > 0).length >= MAX_SWARM_STACK_VOLUMES
    ) {
      throw new Halt({
        error: `A swarm can have at most ${MAX_SWARM_STACK_VOLUMES} volumes with local data in use, and ${MAX_SWARM_VOLUMES} with the kept ones`,
      });
    }

    const { key, kind, path, stackName, earlierName, fromImage, perServer, users } = wanted;
    const row = await this.repository.create({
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

  /** Volumes that wait for the customer or for a server stop the deploy; the running services are not touched. */
  private assertSettled(pass: SwarmPass, rows: readonly Row[]): void {
    for (const row of rows) {
      const { key, state, reason, decision } = row;
      const name = key.slice(0, 100);

      if (decision && !(decision.action === 'start_empty' && !row.placedAt)) {
        throw new Halt({ blocked: `The volume ${name} is being prepared` });
      }

      const unchecked = uncheckedServers(row.candidates);
      // Looked for again below, now that the servers may answer.
      const searched =
        reason === 'server_unchecked' ||
        (reason === 'found_data' &&
          joinedServers(pass).some(({ node }) => unchecked.some(({ itemId }) => itemId === node.itemId)));

      if (state === 'question' && !searched && !decision) {
        throw new Halt({
          blocked:
            reason === 'kept_data'
              ? `The volume ${name} is new, but data of an earlier volume was kept: it needs a decision`
              : `The volume ${name} needs a decision${uncheckedText(unchecked)}`,
        });
      }

      if (state === 'failed' && !row.placedAt && foundData(row.candidates).length > 0 && !decision) {
        throw new Halt({
          blocked: `${
            reason === 'copy_in_use'
              ? `The earlier data of the volume ${name} is still in use: stop the old service first (scale it to 0), then take the data over again`
              : `The volume ${name} could not be taken over and needs a decision`
          }${uncheckedText(unchecked)}`,
        });
      }

      const waiting = volumeWaitText(row);

      if (waiting) throw new Halt({ blocked: waiting });
    }
  }

  // ---- images ----

  /** What the images declare, read where they will run. By service. */
  private async readImages(
    pass: SwarmPass,
    view: SwarmVolumesView,
    stack: ContainerSwarmStackEntity,
    storage: ComposeStorage,
  ): Promise<Map<string, SwarmImageFacts>> {
    const byServer = new Map<string, Set<string>>();
    const manager = pass.manager.node.itemId;
    const serverOf = (service: string) =>
      view.rows.find(
        ({ itemId, perServer, users }) =>
          itemId && !perServer && users.some((user) => user.stack === stack.name && user.service === service),
      )?.itemId ?? manager;

    for (const { service, image } of storage.services) {
      if (!image) continue;

      const itemId = serverOf(service);

      byServer.set(itemId, (byServer.get(itemId) ?? new Set()).add(image));
    }

    const facts = new Map<string, Map<string, SwarmImageFacts>>();

    await Promise.all(
      [...byServer].map(async ([itemId, images]) => facts.set(itemId, await this.readOn(pass, itemId, [...images]))),
    );

    // Only the managers have the access data of a private registry; the reference holds the digest afterwards.
    const missing = [...byServer].flatMap(([itemId, images]) =>
      itemId === manager ? [] : [...images].filter((image) => !facts.get(itemId)?.has(image)),
    );
    const others = missing.length > 0 ? await this.readOn(pass, manager, [...new Set(missing)]) : new Map();
    const found = new Map<string, SwarmImageFacts>();

    for (const { service, image } of storage.services) {
      if (!image) continue;

      const result = facts.get(serverOf(service))?.get(image) ?? others.get(image);

      if (!result)
        throw new Halt({ error: `The image ${image.slice(0, 200)} of the service ${service} cannot be read` });

      found.set(service, result);
    }

    return found;
  }

  private async readOn(pass: SwarmPass, itemId: string, images: string[]): Promise<Map<string, SwarmImageFacts>> {
    const server = pass.servers.get(itemId);

    if (!server) return new Map();

    const result = await runOnServer(this.servers, server, swarmImagesScript(images), { timeoutMs: IMAGES_TIMEOUT_MS });

    if (result.code === UNREACHABLE_EXIT_CODE) {
      throw new Halt({ blocked: `The server ${serverLabel(server)} does not answer` });
    }

    return parseImageFacts(result.stdout ?? '', images);
  }

  /** Every volume of an image that the file does not mention gets a volume with a name. */
  private async imageRows(
    pass: SwarmPass,
    view: SwarmVolumesView,
    stack: ContainerSwarmStackEntity,
    storage: ComposeStorage,
    images: ReadonlyMap<string, SwarmImageFacts>,
  ): Promise<Row[]> {
    const open: Row[] = [];

    for (const service of storage.services) {
      const declared = [...new Set((images.get(service.service)?.volumes ?? []).map(cleanPath))].filter(
        (target) => !service.targets.includes(target),
      );
      const known = imageVolumes(stack.name, storage, view.rows).get(service.service) ?? [];

      if (declared.length > MAX_SWARM_IMAGE_VOLUMES) {
        throw new Halt({
          error: `The image of the service ${service.service} declares ${declared.length} volumes, at most ${MAX_SWARM_IMAGE_VOLUMES} are possible`,
        });
      }

      if ((declared.length > 0 || known.length > 0) && !service.mode.startsWith('global') && service.replicas > 1) {
        const problem = { code: 'replicas' as const, service: service.service, value: String(service.replicas) };

        throw new Halt({
          error: `${storageProblemText(problem)} (volume of the image: ${declared[0] ?? known[0]?.target})`,
        });
      }

      for (const target of declared.filter((entry) => !known.some((volume) => volume.target === entry))) {
        const key = `${service.service}:${target}`;

        if (key.length > MAX_SWARM_VOLUME_KEY_LENGTH) {
          throw new Halt({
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
          await this.volumes.patch(existing, { users: [user], fromImage: true });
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

      throw new Halt({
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

  /** The container that runs now may have data at this path, in a volume without a name. */
  private async offerContainerData(pass: SwarmPass, view: SwarmVolumesView, rows: readonly Row[]): Promise<void> {
    if (rows.length === 0) return;

    const { found, unchecked } = await this.findData(pass, view, rows);

    for (const [row, candidates] of found) {
      if (candidates.length + unchecked.length > 0) {
        await this.volumes.patch(row, { candidates: [...candidates, ...unchecked] });
      }
    }
  }

  // ---- servers ----

  /** Volumes without data get a server that fits; volumes of one service end up on the same one. */
  private async settlePins(pass: SwarmPass, view: SwarmVolumesView, rows: readonly Row[]): Promise<void> {
    for (const group of volumeGroups(view.rows.filter(({ perServer }) => !perServer))) {
      if (!group.some((row) => rows.includes(row))) continue;

      const rules = rulesOf(group.flatMap(({ users }) => users));
      const fixed = [...new Set(group.filter(({ placedAt }) => placedAt).map(({ itemId }) => itemId))];
      const chosen = group.find(({ itemId }) => pass.nodes.some((node) => node.itemId === itemId))?.itemId ?? null;

      if (fixed.length > 1) {
        const names = group.filter(({ placedAt }) => placedAt).map(({ key, serverName }) => `${key} (${serverName})`);

        throw new Halt({
          error: `Volumes of one service have their data on different servers: ${names.join(', ').slice(0, 500)}`,
        });
      }

      const itemId = fixed[0] ?? chosen ?? defaultServer(pass.nodes, rules, volumeLoad(view.rows));

      if (!itemId) {
        throw new Halt({
          error: `No server of the swarm fits the placement rules of the services with the volume ${group[0]?.key}`,
        });
      }

      const node = pass.nodes.find((entry) => entry.itemId === itemId);
      const broken = node ? brokenConstraint(rules, node) : null;
      const serverName = serverLabel(pass.servers.get(itemId));

      if (broken) {
        throw new Halt({
          error: `The volume ${group[0]?.key} is on the server ${serverName}, which the placement rule "${broken}" excludes`,
        });
      }

      for (const row of group.filter((entry) => !entry.placedAt && entry.itemId !== itemId)) {
        await this.volumes.patch(row, { itemId, serverName });
      }
    }
  }

  private assertServers(pass: SwarmPass, rows: readonly Row[]): void {
    for (const row of rows.filter(({ perServer }) => !perServer)) {
      const node = pass.nodes.find(({ itemId }) => itemId === row.itemId);

      if (!node || !isJoined(node) || !pass.servers.get(node.itemId)) {
        throw new Halt({ blocked: `The volume ${row.key} waits for the server ${row.serverName}` });
      }
    }
  }

  /** Read-only paths have to exist where the service is pinned to; elsewhere Docker itself refuses. */
  private async assertPaths(
    pass: SwarmPass,
    view: SwarmVolumesView,
    stack: ContainerSwarmStackEntity,
    storage: ComposeStorage,
  ): Promise<void> {
    for (const { service, readOnlyPaths } of storage.services) {
      const pin = view.rows.find(
        ({ perServer, users }) =>
          !perServer && users.some((user) => user.stack === stack.name && user.service === service),
      )?.itemId;
      const server = pin ? pass.servers.get(pin) : null;

      if (!server || readOnlyPaths.length === 0) continue;

      const result = await runOnServer(this.servers, server, swarmPathsScript(readOnlyPaths));

      if (result.code === UNREACHABLE_EXIT_CODE) {
        throw new Halt({ blocked: `The server ${serverLabel(server)} does not answer` });
      }

      if (result.code !== 0) {
        throw new Halt({
          error: `The path ${(result.stdout ?? '').trim().slice(0, 200)} of the service ${service} does not exist on the server ${serverLabel(server)}`,
        });
      }
    }
  }

  // ---- data ----

  /** Before the first start: data an earlier deployment left on any server of the swarm. The customer decides. */
  private async searchData(pass: SwarmPass, view: SwarmVolumesView, rows: readonly Row[]): Promise<void> {
    for (const row of rows) {
      if (await this.volumes.foundSince(pass, view, row)) {
        throw new Halt({
          blocked: `Data of an earlier deployment was found for the volume ${row.key} on a server that did not answer before: it needs a decision`,
        });
      }
    }

    const wanted = rows.filter(({ placedAt, decision, kind }) => !placedAt && !decision && kind !== 'plugin');

    if (wanted.length === 0) return;

    const { found, unchecked } = await this.findData(pass, view, wanted);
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

      const asked = await this.volumes.askCustomer(
        row,
        reason
          ? { state: 'question', reason, candidates: [...candidates, ...unchecked] }
          : { state: 'planned', reason: null, candidates: [] },
      );

      // Answered during the search: the next pass does what was decided.
      if (!asked) throw new Halt({ blocked: `The volume ${row.key} is being prepared` });
    }

    const first = open.find((entry) => entry.found) ?? open[0];

    if (!first) return;

    throw new Halt({
      blocked: first.found
        ? `Data of an earlier deployment was found for the volume ${first.key}: it needs a decision${uncheckedText(unchecked)}`
        : `Not every server answers, and one may hold data of the volume ${first.key}${uncheckedText(unchecked)}`,
    });
  }

  /** Looks on every server of the swarm. `unchecked`: those that do not answer, as candidates. */
  private async findData(
    pass: SwarmPass,
    view: SwarmVolumesView,
    wanted: readonly Row[],
  ): Promise<{ found: Map<Row, Row['candidates']>; unchecked: Row['candidates'] }> {
    const found = new Map<Row, Row['candidates']>(wanted.map((row) => [row, []]));
    const joined = pass.nodes.filter(({ dockerNodeId }) => dockerNodeId);
    const known = view.rows.map(({ id }) => id);
    const unchecked: Row['candidates'] = [];

    await Promise.all(
      joined.map(async (node) => {
        const server = pass.servers.get(node.itemId);
        const data = server && isJoined(node) ? await this.hosts.search(server, wanted, known) : null;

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

  /** Directories and locks first; only then a volume counts as placed and its server gets the label. */
  private async place(pass: SwarmPass, view: SwarmVolumesView, rows: readonly Row[]): Promise<void> {
    for (const row of rows.filter(({ placedAt }) => !placedAt)) {
      const rules = rulesOf(row.users);
      const targets = row.perServer
        ? joinedServers(pass)
            .map(({ node }) => node)
            .filter((node) => node.availability === 'active' && brokenConstraint(rules, node) === null)
        : pass.nodes.filter(({ itemId }) => itemId === row.itemId);

      if (targets.length === 0) throw new Halt({ blocked: `No server is ready for the volume ${row.key}` });

      for (const node of targets) await this.placeOn(pass, view, row, node);

      await this.volumes.patch(row, {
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

      if (here.length > 0) await this.hosts.describe(server, here);
    }
  }

  private async placeOn(
    pass: SwarmPass,
    view: SwarmVolumesView,
    row: Row,
    node: ContainerSwarmNodeEntity,
  ): Promise<void> {
    // A copy that was not used after all does not count as empty.
    const fresh = row.kind === 'volume' && row.decision?.action === 'start_empty';
    const failure = await this.volumes.place(pass, view, row, node, { fresh });

    if (!failure) return;

    const name = serverLabel(pass.servers.get(node.itemId));

    if (failure.unreachable) throw new Halt({ blocked: `The server ${name} does not answer` });

    await this.volumes.patch(row, { state: 'failed', reason: failure.reason });

    throw new Halt({
      blocked:
        failure.reason === 'path_missing'
          ? `The path ${row.path} does not exist on the server ${name}`
          : `The volume ${row.key} could not be created on the server ${name}: ${failure.reason ?? failure.error}`,
    });
  }

  /**
   * Two containers never have the same data at the same time. A container of a service that does not use the volume any
   * more has to be gone (a removed or renamed stack, a volume that moved to another service); services of this stack
   * are stopped by the deploy itself.
   */
  private async assertFree(
    pass: SwarmPass,
    view: SwarmVolumesView,
    stack: ContainerSwarmStackEntity,
    rows: readonly Row[],
  ): Promise<void> {
    const local = rows.filter(({ kind }) => kind !== 'plugin');

    if (local.length === 0) return;

    const names = await runOnServer(this.servers, pass.manager.server, SWARM_SERVICE_NAMES_SCRIPT);

    if (names.code !== 0) throw new Halt({ blocked: 'The manager does not answer' });

    const services = new Map(
      (names.stdout ?? '').split('\n').map((line) => {
        const [id = '', name = '', namespace = ''] = line.trim().split(' ');

        return [id, { name, namespace }];
      }),
    );

    await Promise.all(
      joinedServers(pass).map(async ({ node, server }) => {
        const here = local.filter((row) =>
          view.copies.some(
            (copy) => copy.volumeId === row.id && copy.itemId === node.itemId && copy.state !== 'retired',
          ),
        );

        if (here.length === 0) return;

        const containers = await this.hosts.containers(
          server,
          here.map(({ id }) => id),
        );

        if (!containers) throw new Halt({ blocked: `The server ${serverLabel(server)} does not answer` });

        for (const { volumeId, serviceId, name } of containers) {
          const row = here.find(({ id }) => id === volumeId);
          const service = services.get(serviceId);
          const expected =
            !!service &&
            (service.namespace === stack.name ||
              !!row?.users.some((user) => `${user.stack}_${user.service}` === service.name));

          if (row && !expected) {
            throw new Halt({
              blocked: `The volume ${row.key.slice(0, 100)} is still used by the container ${name.slice(0, 100)} on the server ${serverLabel(server)}`,
              stopping: true,
            });
          }
        }
      }),
    );
  }

  // ---- the file ----

  /** Last look, at what Docker makes of the file: nothing with local data gets past without lock and pin. */
  private async assertResolved(
    pass: SwarmPass,
    owner: ComposeJobOwner,
    input: string,
    plan: { ids: string[]; pluginKeys: string[] },
  ): Promise<void> {
    const result = await runOnServer(this.servers, pass.manager.server, SWARM_STACK_CONFIG_SCRIPT, {
      input,
      sensitive: true,
      timeoutMs: CONFIG_TIMEOUT_MS,
    });

    if (result.code === UNREACHABLE_EXIT_CODE) throw new Halt({ blocked: 'The manager does not answer' });

    if (result.code !== 0) {
      const text = (result.stderr ?? '')
        .replace(/\/tmp\/tmp\.[A-Za-z0-9]+/g, 'compose.yaml')
        .trim()
        .slice(-1500);

      throw new Halt({
        error:
          text ||
          (result.code === SWARM_STACK_INVALID_EXIT_CODE
            ? 'The stack file is not valid'
            : 'Docker cannot read the stack file'),
      });
    }

    const open = await this.composeFiles.run(owner, 'unprotected', result.stdout ?? '', plan);

    if (open) {
      throw new Halt({
        error: `The local data of the service ${open} cannot be protected: write its volumes out in full`,
      });
    }
  }
}

/** Names the servers nobody could look at. */
function uncheckedText(servers: ReadonlyArray<{ serverName: string }>): string {
  const names = servers.slice(0, 5).map(({ serverName }) => serverName.slice(0, 100));

  return names.length === 0
    ? ''
    : ` (could not be searched: ${names.join(', ')}${servers.length > names.length ? ', ...' : ''})`;
}

function find(view: SwarmVolumesView, wanted: Pick<StackVolume, 'stackName' | 'key'>): Row | undefined {
  return view.rows.find(({ stackName, key }) => stackName === wanted.stackName && key === wanted.key);
}

type Question = Pick<Row, 'state' | 'reason' | 'candidates'>;

/** A new volume is not created while data waits that may belong to it. */
function keptQuestion(
  pass: SwarmPass,
  view: SwarmVolumesView,
  wanted: StackVolume,
  kept: readonly Row[],
): Partial<Question> {
  if (kept.length === 0) return {};

  return {
    state: 'question',
    reason: 'kept_data',
    candidates: kept.map((row) => {
      // Global services have it on several servers: one of them stands for all.
      const itemId =
        row.itemId ??
        view.copies.find((copy) => copy.volumeId === row.id && copy.state !== 'retired')?.itemId ??
        row.candidates[0]?.itemId ??
        pass.manager.node.itemId;

      return {
        itemId,
        serverName: row.serverName ?? serverLabel(pass.servers.get(itemId)),
        source: `volume:${row.id}`,
        bytes: null,
        name: [row.stackName, row.key].filter(Boolean).join(' / '),
        ...(canContinue(row, wanted.users[0]?.stack ?? '', wanted) ? {} : { usable: false as const }),
      };
    }),
  };
}
