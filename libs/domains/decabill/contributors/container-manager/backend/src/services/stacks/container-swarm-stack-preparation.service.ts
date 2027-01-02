import { Injectable } from '@nestjs/common';

import type { ContainerSwarmStackEntity } from '../../entities/container-swarm-stack.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { ComposeJobOwner } from '../../types/compose-files.types';
import type { StackPreparation } from '../../types/swarm-stacks.types';
import type { SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { SwarmPass } from '../../types/swarms.types';
import { ComposeDocumentError } from '../../utils/compose/compose-document-error.utils';
import { storageProblemText } from '../../utils/compose/compose-storage.utils';
import { parseEnvFile } from '../../utils/compose/env-file.utils';
import { ownedStackDeployInput } from '../../utils/swarms/owned-stack-scripts.utils';
import { overlayMtuOption } from '../../utils/swarms/swarm-setup-scripts.utils';
import { swarmStackDeployInput } from '../../utils/swarms/swarm-stack-scripts.utils';
import { PreparationHaltError } from '../../utils/volumes/preparation-halt-error.utils';
import { find } from '../../utils/volumes/stack-preparation.utils';
import { imageVolumes, stackVolumes } from '../../utils/volumes/stack-volumes.utils';
import { ContainerComposeFilesService } from '../projects/container-compose-files.service';
import { ContainerSwarmVolumePinsService } from '../volumes/container-swarm-volume-pins.service';

import { ContainerSwarmStackChecksService } from './container-swarm-stack-checks.service';
import { ContainerSwarmStackPlacementService } from './container-swarm-stack-placement.service';
import { ContainerSwarmStackRowsService } from './container-swarm-stack-rows.service';

/**
 * Everything that has to be true before a stack is deployed, whatever led to the deploy: each service with local data
 * is pinned to one server on which the directory exists and is locked. Every step can be repeated.
 */
@Injectable()
export class ContainerSwarmStackPreparationService {
  constructor(
    private readonly composeFiles: ContainerComposeFilesService,
    private readonly pins: ContainerSwarmVolumePinsService,
    private readonly preparationRows: ContainerSwarmStackRowsService,
    private readonly preparationChecks: ContainerSwarmStackChecksService,
    private readonly preparationPlacement: ContainerSwarmStackPlacementService,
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
    const assertCurrent = async (): Promise<void> => {
      if (!(await isCurrent())) throw new PreparationHaltError(null);
    };

    try {
      const env = parseEnvFile(stack.envFile ?? '');
      const storage = await this.composeFiles.run(owner, 'storage', stack.composeYaml, env);

      if (storage.problems[0]) throw new PreparationHaltError({ error: storageProblemText(storage.problems[0]) });

      await assertCurrent();

      let rows = await this.preparationRows.rowsOf(pass, view, stack, storage, false);

      this.preparationRows.assertSettled(pass, rows);
      // Before the images: this is looked at again and again while old containers stop.
      await this.preparationChecks.assertFree(pass, view, stack, rows);

      const images = await this.preparationChecks.readImages(pass, view, stack, storage);

      await assertCurrent();
      rows = await this.preparationRows.imageRows(pass, view, stack, storage, images);
      await this.preparationPlacement.settlePins(pass, view, rows);
      this.preparationChecks.assertServers(pass, rows);
      await this.preparationRows.searchData(pass, view, rows);
      await this.preparationPlacement.place(pass, view, rows);
      await this.preparationChecks.assertPaths(pass, view, stack, storage);

      if (!(await this.pins.pin(pass, view)))
        throw new PreparationHaltError({ blocked: 'The pins could not be set in the swarm' });

      const extra = imageVolumes(stack.name, storage, view.rows);
      const plan = {
        volumes: Object.fromEntries(
          stackVolumes(stack.name, storage, extra).flatMap((volume) =>
            volume.mountKeys.map((key) => [key, (find(view, volume) as ContainerSwarmVolumeEntity).id]),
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

      await this.preparationChecks.assertResolved(pass, owner, input, {
        ids: Object.values(plan.volumes),
        pluginKeys: rows.filter(({ kind }) => kind === 'plugin').map(({ key }) => key),
      });

      await this.preparationChecks.assertFree(pass, view, stack, rows);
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
      if (error instanceof PreparationHaltError) return error.result;

      if (error instanceof ComposeDocumentError) return { error: error.message };

      throw error;
    }
  }
}
