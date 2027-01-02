import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { SwarmAvailability } from '@decabill/container-manager-api';
import { API_URL } from '@forepath/shared/frontend/util-contributor-ui';
import { map, type Observable } from 'rxjs';

import type {
  SwarmStackPreview,
  SwarmVolume,
  SwarmVolumeDecision,
  SwarmVolumeMove,
} from '../types/container-swarm-volumes.types';
import type {
  ContainerLimits,
  ServiceSwarm,
  SwarmChange,
  SwarmCreateInput,
  SwarmDetail,
  SwarmList,
  SwarmLogs,
  SwarmNodeAssignment,
  SwarmOptions,
  SwarmRecovery,
  SwarmRole,
  SwarmServices,
  SwarmStackDetail,
  SwarmStackInput,
} from '../types/container-swarms.types';
import type { NodeAction } from '../types/swarm-node-actions.types';

const id = encodeURIComponent;
const LIST_LIMIT = 200;

/** Docker swarms of the Containers add-on (customer or admin area). */
@Injectable()
export class ContainerSwarmsService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);

  // ---- swarms ----

  /** `userId`: customer filter of administrators. */
  list(admin: boolean, userId = ''): Observable<SwarmList> {
    const params = new HttpParams({ fromObject: { limit: LIST_LIMIT, ...(userId ? { userId } : {}) } });

    return this.http.get<SwarmList>(this.base(admin), { params });
  }

  /** `userId`: owner of the swarm (administrators only). */
  options(admin: boolean, userId?: string): Observable<SwarmOptions> {
    return this.http.get<SwarmOptions>(`${this.base(admin)}/options`, admin && userId ? { params: { userId } } : {});
  }

  get(swarmId: string, admin: boolean): Observable<SwarmDetail> {
    return this.http.get<SwarmDetail>(`${this.base(admin)}/${id(swarmId)}`);
  }

  create(input: SwarmCreateInput, admin: boolean): Observable<SwarmDetail> {
    return this.http.post<SwarmDetail>(this.base(admin), input);
  }

  update(swarmId: string, input: { name: string; description: string }, admin: boolean): Observable<SwarmDetail> {
    return this.http.patch<SwarmDetail>(`${this.base(admin)}/${id(swarmId)}`, input);
  }

  /** `force`: also when servers do not answer. `confirm`: from the answer that listed the services with local data that stop. */
  dissolve(swarmId: string, force: boolean, admin: boolean, confirm?: string): Observable<unknown> {
    return this.http.delete(`${this.base(admin)}/${id(swarmId)}`, {
      params: { force, ...(confirm ? { confirm } : {}) },
    });
  }

  retry(swarmId: string, admin: boolean): Observable<unknown> {
    return this.http.post(`${this.base(admin)}/${id(swarmId)}/retry`, {});
  }

  /** Asks the servers now: takes a while when some are off. */
  recovery(swarmId: string, admin: boolean): Observable<SwarmRecovery> {
    return this.http.get<SwarmRecovery>(`${this.base(admin)}/${id(swarmId)}/recovery`);
  }

  /** Starts the swarm again with one manager. `confirm`: of the answer that listed the managers that are given up. */
  recover(swarmId: string, nodeId: string, confirm: string, admin: boolean): Observable<SwarmDetail> {
    return this.http.post<SwarmDetail>(`${this.base(admin)}/${id(swarmId)}/recovery`, { nodeId, confirm });
  }

  history(swarmId: string, admin: boolean): Observable<SwarmChange[]> {
    return this.http.get<SwarmChange[]>(`${this.base(admin)}/${id(swarmId)}/history`);
  }

  /** Swarm of one server (Containers tab). */
  ofService(subscriptionId: string, itemId: string, admin: boolean): Observable<ServiceSwarm> {
    return this.http.get<ServiceSwarm>(
      `${this.root(admin)}/subscriptions/${id(subscriptionId)}/items/${id(itemId)}/container-manager/swarm`,
    );
  }

  /** Address of a customer, for lists of the administration. `null` when it cannot be read. */
  findOwnerEmail(userId: string): Observable<string | null> {
    return this.http
      .get<{ email?: string } | null>(`${this.api}/users/${id(userId)}`)
      .pipe(map((user) => user?.email || null));
  }

  // ---- nodes ----

  addNodes(swarmId: string, nodes: SwarmNodeAssignment[], admin: boolean): Observable<SwarmDetail> {
    return this.http.post<SwarmDetail>(`${this.base(admin)}/${id(swarmId)}/nodes`, { nodes });
  }

  updateNode(
    swarmId: string,
    nodeId: string,
    change: { role?: SwarmRole; availability?: SwarmAvailability; confirm?: string },
    admin: boolean,
  ): Observable<SwarmDetail> {
    return this.http.patch<SwarmDetail>(`${this.base(admin)}/${id(swarmId)}/nodes/${id(nodeId)}`, change);
  }

  /** `force`: the server does not answer, it is only removed. `formerManager`: although it could go on as a second swarm. */
  removeNode(
    swarmId: string,
    nodeId: string,
    force: boolean,
    admin: boolean,
    confirm?: string,
    formerManager = false,
  ): Observable<unknown> {
    return this.http.delete(`${this.base(admin)}/${id(swarmId)}/nodes/${id(nodeId)}`, {
      params: { force, ...(confirm ? { confirm } : {}), ...(formerManager ? { formerManager } : {}) },
    });
  }

  /** One of the actions the swarm page and the server tab offer. `confirm`: from the answer that listed the services with local data that stop. */
  nodeAction(
    swarmId: string,
    nodeId: string,
    action: NodeAction,
    admin: boolean,
    confirm?: string,
  ): Observable<unknown> {
    const known = confirm ? { confirm } : {};

    switch (action) {
      case 'promote':
        return this.updateNode(swarmId, nodeId, { role: 'manager', ...known }, admin);
      case 'demote':
        return this.updateNode(swarmId, nodeId, { role: 'worker', ...known }, admin);
      case 'drain':
        return this.updateNode(swarmId, nodeId, { availability: 'drain', ...known }, admin);
      case 'activate':
        return this.updateNode(swarmId, nodeId, { availability: 'active' }, admin);
      case 'leave':
      case 'remove':
        return this.removeNode(swarmId, nodeId, action === 'remove', admin, confirm);
      case 'removeFormer':
        return this.removeNode(swarmId, nodeId, true, admin, confirm, true);
    }
  }

  // ---- stacks ----

  getStack(swarmId: string, stackId: string, admin: boolean): Observable<SwarmStackDetail> {
    return this.http.get<SwarmStackDetail>(this.stack(swarmId, stackId, admin));
  }

  createStack(
    swarmId: string,
    input: SwarmStackInput & { name: string },
    admin: boolean,
  ): Observable<SwarmStackDetail> {
    return this.http.post<SwarmStackDetail>(`${this.base(admin)}/${id(swarmId)}/stacks`, input);
  }

  /** Volumes of a stack as a save would treat them, without saving. */
  previewStack(
    swarmId: string,
    input: SwarmStackInput & { name: string },
    admin: boolean,
  ): Observable<SwarmStackPreview> {
    return this.http.post<SwarmStackPreview>(`${this.base(admin)}/${id(swarmId)}/stacks/preview`, input);
  }

  updateStack(swarmId: string, stackId: string, input: SwarmStackInput, admin: boolean): Observable<SwarmStackDetail> {
    return this.http.put<SwarmStackDetail>(this.stack(swarmId, stackId, admin), input);
  }

  updateStackLimits(
    swarmId: string,
    stackId: string,
    services: Record<string, ContainerLimits>,
    admin: boolean,
  ): Observable<SwarmStackDetail> {
    return this.http.put<SwarmStackDetail>(`${this.stack(swarmId, stackId, admin)}/limits`, { services });
  }

  redeployStack(swarmId: string, stackId: string, admin: boolean): Observable<unknown> {
    return this.http.post(`${this.stack(swarmId, stackId, admin)}/redeploy`, {});
  }

  removeStack(swarmId: string, stackId: string, admin: boolean): Observable<unknown> {
    return this.http.delete(this.stack(swarmId, stackId, admin));
  }

  // ---- volumes ----

  volumes(swarmId: string, admin: boolean): Observable<SwarmVolume[]> {
    return this.http.get<SwarmVolume[]>(`${this.base(admin)}/${id(swarmId)}/volumes`);
  }

  decideVolume(
    swarmId: string,
    volumeId: string,
    decision: SwarmVolumeDecision,
    admin: boolean,
  ): Observable<SwarmVolume[]> {
    return this.http.post<SwarmVolume[]>(
      `${this.base(admin)}/${id(swarmId)}/volumes/${id(volumeId)}/decision`,
      decision,
    );
  }

  moveVolume(swarmId: string, volumeId: string, move: SwarmVolumeMove, admin: boolean): Observable<SwarmVolume[]> {
    return this.http.post<SwarmVolume[]>(`${this.base(admin)}/${id(swarmId)}/volumes/${id(volumeId)}/move`, move);
  }

  /** Without `confirm` the answer (409) shows what would be deleted. */
  deleteVolume(swarmId: string, volumeId: string, admin: boolean, confirm?: string): Observable<SwarmVolume[]> {
    return this.http.delete<SwarmVolume[]>(`${this.base(admin)}/${id(swarmId)}/volumes/${id(volumeId)}`, {
      params: confirm ? { confirm } : {},
    });
  }

  // ---- services ----

  services(swarmId: string, admin: boolean): Observable<SwarmServices> {
    return this.http.get<SwarmServices>(`${this.base(admin)}/${id(swarmId)}/services`);
  }

  scale(swarmId: string, serviceId: string, replicas: number, admin: boolean): Observable<void> {
    return this.http.post<void>(`${this.service(swarmId, serviceId, admin)}/scale`, { replicas });
  }

  restart(swarmId: string, serviceId: string, admin: boolean): Observable<void> {
    return this.http.post<void>(`${this.service(swarmId, serviceId, admin)}/restart`, {});
  }

  logs(swarmId: string, serviceId: string, admin: boolean): Observable<string[]> {
    return this.http.get<SwarmLogs>(`${this.service(swarmId, serviceId, admin)}/logs`).pipe(map(({ lines }) => lines));
  }

  private root(admin: boolean): string {
    return admin ? `${this.api}/admin/billing` : this.api;
  }

  private base(admin: boolean): string {
    return `${this.root(admin)}/contributor/addon/container-manager/swarms`;
  }

  private stack(swarmId: string, stackId: string, admin: boolean): string {
    return `${this.base(admin)}/${id(swarmId)}/stacks/${id(stackId)}`;
  }

  private service(swarmId: string, serviceId: string, admin: boolean): string {
    return `${this.base(admin)}/${id(swarmId)}/services/${id(serviceId)}`;
  }
}
