import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import { ContainerSwarmsService } from '../../services/container-swarms.service';
import type {
  ServiceSwarm,
  SwarmChange,
  SwarmCreateInput,
  SwarmDetail,
  SwarmList,
  SwarmNodeAssignment,
  SwarmOptions,
  SwarmRecovery,
} from '../../types/container-swarms.types';
import type { NodeAction } from '../../types/swarm-node-actions.types';

/** Swarms and their servers. */
@Injectable()
export class SwarmsFacade {
  private readonly service = inject(ContainerSwarmsService);

  /** `userId`: customer filter of administrators. */
  list(admin: boolean, userId = ''): Observable<SwarmList> {
    return this.service.list(admin, userId);
  }

  /** `userId`: owner of the swarm (administrators only). */
  options(admin: boolean, userId?: string): Observable<SwarmOptions> {
    return this.service.options(admin, userId);
  }

  get(swarmId: string, admin: boolean): Observable<SwarmDetail> {
    return this.service.get(swarmId, admin);
  }

  create(input: SwarmCreateInput, admin: boolean): Observable<SwarmDetail> {
    return this.service.create(input, admin);
  }

  update(swarmId: string, input: { name: string; description: string }, admin: boolean): Observable<SwarmDetail> {
    return this.service.update(swarmId, input, admin);
  }

  /** `force`: also when servers do not answer. `confirm`: from the answer that listed the services with local data that stop. */
  dissolve(swarmId: string, force: boolean, admin: boolean, confirm?: string): Observable<unknown> {
    return this.service.dissolve(swarmId, force, admin, confirm);
  }

  retry(swarmId: string, admin: boolean): Observable<unknown> {
    return this.service.retry(swarmId, admin);
  }

  /** Asks the servers now: takes a while when some are off. */
  recovery(swarmId: string, admin: boolean): Observable<SwarmRecovery> {
    return this.service.recovery(swarmId, admin);
  }

  /** Starts the swarm again with one manager. `confirm`: of the answer that listed the managers that are given up. */
  recover(swarmId: string, nodeId: string, confirm: string, admin: boolean): Observable<SwarmDetail> {
    return this.service.recover(swarmId, nodeId, confirm, admin);
  }

  history(swarmId: string, admin: boolean): Observable<SwarmChange[]> {
    return this.service.history(swarmId, admin);
  }

  /** Swarm of one server (Containers tab). */
  ofService(subscriptionId: string, itemId: string, admin: boolean): Observable<ServiceSwarm> {
    return this.service.ofService(subscriptionId, itemId, admin);
  }

  /** Address of a customer, for lists of the administration. `null` when it cannot be read. */
  findOwnerEmail(userId: string): Observable<string | null> {
    return this.service.findOwnerEmail(userId);
  }

  addNodes(swarmId: string, nodes: SwarmNodeAssignment[], admin: boolean): Observable<SwarmDetail> {
    return this.service.addNodes(swarmId, nodes, admin);
  }

  /** One of the actions the swarm page and the server tab offer. `confirm`: from the answer that listed the services with local data that stop. */
  nodeAction(
    swarmId: string,
    nodeId: string,
    action: NodeAction,
    admin: boolean,
    confirm?: string,
  ): Observable<unknown> {
    return this.service.nodeAction(swarmId, nodeId, action, admin, confirm);
  }
}
