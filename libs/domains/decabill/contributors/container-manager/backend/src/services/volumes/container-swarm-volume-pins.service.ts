import { Injectable } from '@nestjs/common';

import type { ContainerSwarmNodeEntity } from '../../entities/container-swarm-node.entity';
import type { SwarmVolumesView } from '../../types/swarm-volumes.types';
import type { SwarmPass } from '../../types/swarms.types';
import { runOnServer } from '../../utils/swarms/run-on-server.utils';
import { mayStart, mayStay } from '../../utils/volumes/volume-copies.utils';
import { isJoined } from '../../utils/volumes/volume-hosts.utils';
import { swarmVolumeLabelsScript } from '../../utils/volumes/volume-scripts.utils';
import { ContainerSwarmServersService } from '../swarms/container-swarm-servers.service';

/** Labels of Docker that keep services at the server with their data. */
@Injectable()
export class ContainerSwarmVolumePinsService {
  constructor(private readonly servers: ContainerSwarmServersService) {}

  /** Labels of all servers: wrong ones go first, new ones only for directories that were confirmed in this pass. */
  async pin(pass: SwarmPass, view: SwarmVolumesView): Promise<boolean> {
    const blocked = new Set<string>();
    let complete = true;

    for (const node of pass.nodes.filter(({ dockerNodeId }) => dockerNodeId)) {
      const wrong = [...(view.labels.get(node.itemId) ?? [])].filter((id) => !mayStay(view, node, id));

      if (wrong.length > 0 && !(await this.label(pass, view, node, [], wrong))) {
        complete = false;

        for (const id of wrong) blocked.add(id);
      }
    }

    for (const node of pass.nodes.filter(isJoined)) {
      const present = view.labels.get(node.itemId) ?? new Set();
      const add = view.rows
        .filter((row) => !present.has(row.id) && !blocked.has(row.id) && mayStart(view, node, row))
        .map(({ id }) => id);

      if (add.length > 0 && !(await this.label(pass, view, node, add, []))) complete = false;
    }

    return complete;
  }

  async label(
    pass: SwarmPass,
    view: SwarmVolumesView,
    node: ContainerSwarmNodeEntity,
    add: string[],
    remove: string[],
  ): Promise<boolean> {
    const present = view.labels.get(node.itemId) ?? new Set<string>();
    const gone = remove.filter((id) => present.has(id));

    if (!node.dockerNodeId || (add.length === 0 && gone.length === 0)) return true;

    const script = swarmVolumeLabelsScript(node.dockerNodeId, add, gone);

    if ((await runOnServer(this.servers, pass.manager.server, script)).code !== 0) return false;

    for (const id of gone) present.delete(id);

    for (const id of add) present.add(id);

    view.labels.set(node.itemId, present);

    return true;
  }
}
