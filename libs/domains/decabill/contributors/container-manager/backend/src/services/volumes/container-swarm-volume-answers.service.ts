import { BadRequestException, Injectable } from '@nestjs/common';

import type { SwarmVolumeDecisionDto, SwarmVolumeQuestionDto } from '../../dto/container-swarm-volume.dto';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import type { ContainerSwarmEntity } from '../../entities/container-swarm.entity';
import { ContainerSwarmVolumesRepository } from '../../repositories/container-swarm-volumes.repository';
import type { SwarmVolumePatch } from '../../types/swarm-volumes.types';
import { foundData } from '../../utils/volumes/found-data.utils';
import { canContinue } from '../../utils/volumes/kept-volumes.utils';
import { changedVolume, notReady, searchedAgain } from '../../utils/volumes/volume-answers.utils';

import { ContainerSwarmVolumeEffectsService } from './container-swarm-volume-effects.service';
import { ContainerSwarmVolumeQueriesService } from './container-swarm-volume-queries.service';

/** Answers to open questions about local data. */
@Injectable()
export class ContainerSwarmVolumeAnswersService {
  constructor(
    private readonly volumeRows: ContainerSwarmVolumesRepository,
    private readonly volumeQueries: ContainerSwarmVolumeQueriesService,
    private readonly volumeEffects: ContainerSwarmVolumeEffectsService,
  ) {}

  /** The customer decides what happens with a volume; done in the background. */
  async decide(
    swarm: ContainerSwarmEntity,
    volumeId: string,
    dto: SwarmVolumeDecisionDto,
  ): Promise<ContainerSwarmVolumeEntity> {
    const row = await this.volumeQueries.volume(swarm, volumeId);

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

    const group = row.perServer ? [] : await this.volumeEffects.assertCanGo(swarm, row, source.itemId, 'placed');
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
      await this.volumeRows.patch(id, { itemId: source.itemId, serverName: source.serverName });
    }

    return row;
  }

  /** The kept volume gets the name and the services of the new one, which never had data. */
  private async takeKept(
    swarm: ContainerSwarmEntity,
    row: ContainerSwarmVolumeEntity,
    keptId: string,
  ): Promise<ContainerSwarmVolumeEntity> {
    const kept = await this.volumeRows.findByIdAndSwarmId(keptId, swarm.id);
    const { stackName, key, earlierName, fromImage, users } = row;
    const usable = (volume: ContainerSwarmVolumeEntity | null | undefined): boolean =>
      !row.placedAt && !!volume && canContinue(volume, users[0]?.stack ?? '', row);

    if (!kept || !usable(kept)) throw notReady(`The kept volume cannot be used for ${key}`);

    if (kept.itemId) await this.volumeEffects.assertCanGo(swarm, row, kept.itemId, 'placed');

    await this.volumeRows.transaction(swarm.id, async ({ volumes }) => {
      const now = (await volumes.listBySwarmId(swarm.id)).find((entry) => entry.id === kept.id);

      if (!usable(now)) throw notReady(`The kept volume cannot be used for ${key} any more`);

      await volumes.delete(row.id);

      if (!(await volumes.patchKept(kept.id, { stackName, key, earlierName, fromImage, users }))) {
        throw notReady(`The kept volume cannot be used for ${key} any more`);
      }
    });

    return { ...kept, stackName, key, earlierName, fromImage, users };
  }

  /** A pass may write another question while a request works: the answer only counts for the one it was given to. */
  private async answer(row: ContainerSwarmVolumeEntity, patch: SwarmVolumePatch): Promise<void> {
    if (!(await this.volumeRows.patchUndecided(row.id, patch, row))) throw changedVolume(row);
  }

  /** An answer only counts for what the customer saw. */
  private async assertShown(
    swarm: ContainerSwarmEntity,
    row: ContainerSwarmVolumeEntity,
    shown: SwarmVolumeQuestionDto,
  ): Promise<SwarmVolumeQuestionDto> {
    const [current] = (await this.volumeQueries.list(swarm)).filter(({ id }) => id === row.id);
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
}
