import { Injectable } from '@nestjs/common';

import { SWARM_STACK_INVALID_EXIT_CODE, UNREACHABLE_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';
import { SWARM_SERVICE_NAMES_SCRIPT, SWARM_STACK_CONFIG_SCRIPT } from '../../constants/swarm-scripts.constants';
import type { ContainerSwarmStackEntity } from '../../entities/container-swarm-stack.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { ComposeJobOwner } from '../../types/compose-files.types';
import type { ComposeStorage } from '../../types/compose-storage.types';
import type { SwarmImageFacts, SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { SwarmPass } from '../../types/swarms.types';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { PreparationHaltError } from '../../utils/volumes/preparation-halt-error.utils';
import { isJoined, joinedServers, serverLabel } from '../../utils/volumes/volume-hosts.utils';
import { parseImageFacts } from '../../utils/volumes/volume-output.utils';
import { swarmImagesScript, swarmPathsScript } from '../../utils/volumes/volume-scripts.utils';
import { ContainerComposeFilesService } from '../projects/container-compose-files.service';
import { ContainerSwarmServersService } from '../swarms/container-swarm-servers.service';
import { ContainerSwarmVolumeHostsService } from '../volumes/container-swarm-volume-hosts.service';

const IMAGES_TIMEOUT_MS = 15 * 60_000;
const CONFIG_TIMEOUT_MS = 60_000;

/** What has to be true on the servers before a stack is deployed. */
@Injectable()
export class ContainerSwarmStackChecksService {
  constructor(
    private readonly servers: ContainerSwarmServersService,
    private readonly composeFiles: ContainerComposeFilesService,
    private readonly volumeHosts: ContainerSwarmVolumeHostsService,
  ) {}

  /** What the images declare, read where they will run. By service. */
  async readImages(
    pass: SwarmPass,
    view: SwarmVolumesView,
    stack: ContainerSwarmStackEntity,
    storage: ComposeStorage,
  ): Promise<Map<string, SwarmImageFacts>> {
    const byServer = new Map<string, Set<string>>();
    const manager = pass.manager.node.itemId;
    const serverOf = (service: string): string =>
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
        throw new PreparationHaltError({
          error: `The image ${image.slice(0, 200)} of the service ${service} cannot be read`,
        });

      found.set(service, result);
    }

    return found;
  }

  assertServers(pass: SwarmPass, rows: readonly ContainerSwarmVolumeEntity[]): void {
    for (const row of rows.filter(({ perServer }) => !perServer)) {
      const node = pass.nodes.find(({ itemId }) => itemId === row.itemId);

      if (!node || !isJoined(node) || !pass.servers.get(node.itemId)) {
        throw new PreparationHaltError({ blocked: `The volume ${row.key} waits for the server ${row.serverName}` });
      }
    }
  }

  /** Read-only paths have to exist where the service is pinned to; elsewhere Docker itself refuses. */
  async assertPaths(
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
        throw new PreparationHaltError({ blocked: `The server ${serverLabel(server)} does not answer` });
      }

      if (result.code !== 0) {
        throw new PreparationHaltError({
          error: `The path ${(result.stdout ?? '').trim().slice(0, 200)} of the service ${service} does not exist on the server ${serverLabel(server)}`,
        });
      }
    }
  }

  /**
   * Two containers never have the same data at the same time. A container of a service that does not use the volume any
   * more has to be gone (a removed or renamed stack, a volume that moved to another service); services of this stack
   * are stopped by the deploy itself.
   */
  async assertFree(
    pass: SwarmPass,
    view: SwarmVolumesView,
    stack: ContainerSwarmStackEntity,
    rows: readonly ContainerSwarmVolumeEntity[],
  ): Promise<void> {
    const local = rows.filter(({ kind }) => kind !== 'plugin');

    if (local.length === 0) return;

    const names = await runOnServer(this.servers, pass.manager.server, SWARM_SERVICE_NAMES_SCRIPT);

    if (names.code !== 0) throw new PreparationHaltError({ blocked: 'The manager does not answer' });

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

        const containers = await this.volumeHosts.containers(
          server,
          here.map(({ id }) => id),
        );

        if (!containers)
          throw new PreparationHaltError({ blocked: `The server ${serverLabel(server)} does not answer` });

        for (const { volumeId, serviceId, name } of containers) {
          const row = here.find(({ id }) => id === volumeId);
          const service = services.get(serviceId);
          const expected =
            !!service &&
            (service.namespace === stack.name ||
              !!row?.users.some((user) => `${user.stack}_${user.service}` === service.name));

          if (row && !expected) {
            throw new PreparationHaltError({
              blocked: `The volume ${row.key.slice(0, 100)} is still used by the container ${name.slice(0, 100)} on the server ${serverLabel(server)}`,
              stopping: true,
            });
          }
        }
      }),
    );
  }

  /** Last look, at what Docker makes of the file: nothing with local data gets past without lock and pin. */
  async assertResolved(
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

    if (result.code === UNREACHABLE_EXIT_CODE)
      throw new PreparationHaltError({ blocked: 'The manager does not answer' });

    if (result.code !== 0) {
      const text = (result.stderr ?? '')
        .replace(/\/tmp\/tmp\.[A-Za-z0-9]+/g, 'compose.yaml')
        .trim()
        .slice(-1500);

      throw new PreparationHaltError({
        error:
          text ||
          (result.code === SWARM_STACK_INVALID_EXIT_CODE
            ? 'The stack file is not valid'
            : 'Docker cannot read the stack file'),
      });
    }

    const open = await this.composeFiles.run(owner, 'unprotected', result.stdout ?? '', plan);

    if (open) {
      throw new PreparationHaltError({
        error: `The local data of the service ${open} cannot be protected: write its volumes out in full`,
      });
    }
  }

  private async readOn(pass: SwarmPass, itemId: string, images: string[]): Promise<Map<string, SwarmImageFacts>> {
    const server = pass.servers.get(itemId);

    if (!server) return new Map();

    const result = await runOnServer(this.servers, server, swarmImagesScript(images), { timeoutMs: IMAGES_TIMEOUT_MS });

    if (result.code === UNREACHABLE_EXIT_CODE) {
      throw new PreparationHaltError({ blocked: `The server ${serverLabel(server)} does not answer` });
    }

    return parseImageFacts(result.stdout ?? '', images);
  }
}
