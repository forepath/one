import { Injectable } from '@nestjs/common';

import { VOLUME_NOTICES } from '../../constants/swarm-volume-reasons.constants';
import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { ContainerSwarmVolumeEntity } from '../../entities/container-swarm-volume.entity';
import { ContainerSwarmVolumesRepository } from '../../repositories/container-swarm-volumes.repository';
import type { SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { SwarmPass } from '../../types/swarms.types';
import { currentLabels } from '../../utils/volumes/volume-copies.utils';
import { joinedServers } from '../../utils/volumes/volume-hosts.utils';
import { ContainerSwarmEventsService } from '../swarms/container-swarm-events.service';

import { ContainerSwarmVolumeCopiesService } from './container-swarm-volume-copies.service';
import { ContainerSwarmVolumeDeletionsService } from './container-swarm-volume-deletions.service';
import { ContainerSwarmVolumeHostsService } from './container-swarm-volume-hosts.service';
import { ContainerSwarmVolumePinsService } from './container-swarm-volume-pins.service';
import { ContainerSwarmVolumePlacementService } from './container-swarm-volume-placement.service';
import { ContainerSwarmVolumeReportService } from './container-swarm-volume-report.service';
import { ContainerSwarmVolumeTransferService } from './container-swarm-volume-transfer.service';

/**
 * Keeps the volumes of a swarm where their data is: compares the directories on the servers with what was seen before,
 * does what the customer decided, and pins with node labels. A label is only set for a directory the server confirmed.
 */
@Injectable()
export class ContainerSwarmVolumesService {
  constructor(
    private readonly volumeRows: ContainerSwarmVolumesRepository,
    private readonly volumeHosts: ContainerSwarmVolumeHostsService,
    private readonly events: ContainerSwarmEventsService,
    private readonly copies: ContainerSwarmVolumeCopiesService,
    private readonly pins: ContainerSwarmVolumePinsService,
    private readonly volumePlacement: ContainerSwarmVolumePlacementService,
    private readonly volumeReport: ContainerSwarmVolumeReportService,
    private readonly volumeDeletions: ContainerSwarmVolumeDeletionsService,
    private readonly volumeTransfer: ContainerSwarmVolumeTransferService,
  ) {}

  /** One pass, before stacks are deployed. `next`: milliseconds until another look is worth it. */
  async sync(pass: SwarmPass): Promise<{ view: SwarmVolumesView; next: number | null }> {
    const rows = await this.volumeRows.listBySwarmId(pass.swarm.id);
    const copies = await this.volumeRows.listCopies(rows.map(({ id }) => id));
    const view: SwarmVolumesView = { rows, copies, status: new Map(), labels: currentLabels(pass) };
    let next: number | null = null;

    await this.ask(pass, view);

    next = await this.volumeDeletions.finishDeletions(pass, view);

    for (const copy of copies) await this.copies.compare(pass, view, copy);

    for (const row of rows) {
      const wait = await this.work(pass, view, row);

      if (wait !== null) next = Math.min(next ?? wait, wait);
    }

    await this.pins.pin(pass, view);
    await this.volumeReport.report(pass, view);

    return { view, next };
  }

  /** The server is no longer part of the swarm: its notices end (the volume itself shows where its data is). */
  forgetNode(node: Pick<ContainerSwarmNodeEntity, 'subscriptionId' | 'itemId'>): void {
    for (const code of Object.values(VOLUME_NOTICES)) {
      this.events.resolve({ subscriptionId: node.subscriptionId, itemId: node.itemId }, code);
    }
  }

  private async ask(pass: SwarmPass, view: SwarmVolumesView): Promise<void> {
    const wanted = new Set(view.copies.map(({ itemId }) => itemId));

    await Promise.all(
      joinedServers(pass)
        .filter(({ node }) => wanted.has(node.itemId))
        .map(async ({ node, server }) => {
          view.status.set(node.itemId, await this.volumeHosts.status(server));
        }),
    );
  }

  private async work(pass: SwarmPass, view: SwarmVolumesView, row: ContainerSwarmVolumeEntity): Promise<number | null> {
    const { decision } = row;

    if (decision?.action === 'take_over') return await this.volumeTransfer.takeOver(pass, view, row, decision);

    if (decision?.action === 'move') return await this.volumeTransfer.move(pass, view, row, decision);

    if (!row.placedAt || decision?.action === 'delete') return null;

    // The server reported the volume as locked in this pass: only the next one sets the pin.
    let next: number | null = null;

    if (decision?.action === 'accept')
      next = (await this.volumePlacement.accept(pass, view, row, decision.itemIds)) ? 0 : null;
    else if (decision?.action === 'start_empty')
      await this.volumePlacement.startEmpty(pass, view, row, decision.itemIds ?? []);

    if (row.perServer && !row.decision && row.users.length > 0)
      await this.volumePlacement.placeOnNewServers(pass, view, row);

    return next;
  }
}
