import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { MetricRange } from '@forepath/decabill/frontend/data-access-billing-console';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { Observable } from 'rxjs';

import type {
  ContainerManagerActionResponse,
  ContainerManagerComposeDeployOptions,
  ContainerManagerComposeFiles,
  ContainerManagerComposeSave,
  ContainerManagerContainerAction,
  ContainerManagerContainersResponse,
  ContainerManagerLogsResponse,
  ContainerManagerRemovableType,
  ContainerManagerResourcesResponse,
  ContainerManagerStatsHistoryResponse,
} from './container-manager.types';
import type { ComposeServiceLimits, ContainerLimits } from './swarms/container-swarms.types';

/** URL segment of each removable resource type. */
const REMOVABLE_PATHS: Record<ContainerManagerRemovableType, string> = {
  image: 'images',
  volume: 'volumes',
  network: 'networks',
};

@Injectable({
  providedIn: 'root',
})
export class ContainerManagerService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get apiUrl(): string {
    return this.environment.billing.urls.restApi;
  }

  private basePath(subscriptionId: string, itemId: string, adminMode: boolean): string {
    if (adminMode) {
      return `${this.apiUrl}/admin/billing/subscriptions/${subscriptionId}/items/${itemId}/container-manager`;
    }

    return `${this.apiUrl}/subscriptions/${subscriptionId}/items/${itemId}/container-manager`;
  }

  /** Compose projects, containers (with usage), images, volumes and networks of the host. */
  listResources(
    subscriptionId: string,
    itemId: string,
    adminMode = false,
  ): Observable<ContainerManagerResourcesResponse> {
    return this.http.get<ContainerManagerResourcesResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/resources`,
    );
  }

  listContainers(
    subscriptionId: string,
    itemId: string,
    adminMode = false,
  ): Observable<ContainerManagerContainersResponse> {
    return this.http.get<ContainerManagerContainersResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/containers`,
    );
  }

  getStatsHistory(
    subscriptionId: string,
    itemId: string,
    containerId: string,
    adminMode = false,
    range?: MetricRange,
  ): Observable<ContainerManagerStatsHistoryResponse> {
    return this.http.get<ContainerManagerStatsHistoryResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/containers/${encodeURIComponent(containerId)}/stats-history`,
      range ? { params: new HttpParams().set('range', range) } : {},
    );
  }

  getLogs(
    subscriptionId: string,
    itemId: string,
    containerId: string,
    adminMode = false,
    tail?: number,
  ): Observable<ContainerManagerLogsResponse> {
    let params = new HttpParams();

    if (tail != null) {
      params = params.set('tail', String(tail));
    }

    return this.http.get<ContainerManagerLogsResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/containers/${encodeURIComponent(containerId)}/logs`,
      { params },
    );
  }

  runContainerAction(
    subscriptionId: string,
    itemId: string,
    containerId: string,
    action: ContainerManagerContainerAction,
    adminMode = false,
  ): Observable<ContainerManagerActionResponse> {
    return this.http.post<ContainerManagerActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/containers/${encodeURIComponent(containerId)}/${action}`,
      {},
    );
  }

  /** Removes an unused image, volume or network (Docker refuses resources in use). */
  removeResource(
    subscriptionId: string,
    itemId: string,
    resourceType: ContainerManagerRemovableType,
    resourceId: string,
    adminMode = false,
  ): Observable<ContainerManagerActionResponse> {
    return this.http.delete<ContainerManagerActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/${REMOVABLE_PATHS[resourceType]}/${encodeURIComponent(resourceId)}`,
    );
  }

  /** Compose file and `.env` of a project (write scope: the `.env` may hold secrets). */
  getComposeFiles(
    subscriptionId: string,
    itemId: string,
    name: string,
    adminMode = false,
  ): Observable<ContainerManagerComposeFiles> {
    return this.http.get<ContainerManagerComposeFiles>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/compose/${encodeURIComponent(name)}`,
    );
  }

  /** New project in `/opt/compose/<name>` (validated, optionally pulled, started). */
  createCompose(
    subscriptionId: string,
    itemId: string,
    input: ContainerManagerComposeSave & { name: string },
    adminMode = false,
  ): Observable<ContainerManagerActionResponse> {
    return this.http.post<ContainerManagerActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/compose`,
      input,
    );
  }

  updateCompose(
    subscriptionId: string,
    itemId: string,
    name: string,
    input: ContainerManagerComposeSave,
    adminMode = false,
  ): Observable<ContainerManagerActionResponse> {
    return this.http.put<ContainerManagerActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/compose/${encodeURIComponent(name)}`,
      input,
    );
  }

  /** Re-applies the current files (containers recreated). */
  redeployCompose(
    subscriptionId: string,
    itemId: string,
    name: string,
    options: ContainerManagerComposeDeployOptions,
    adminMode = false,
  ): Observable<ContainerManagerActionResponse> {
    return this.http.post<ContainerManagerActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/compose/${encodeURIComponent(name)}/redeploy`,
      options,
    );
  }

  /** `docker compose down`; `volumes` also deletes the project's volumes. */
  removeCompose(
    subscriptionId: string,
    itemId: string,
    name: string,
    volumes: boolean,
    adminMode = false,
  ): Observable<ContainerManagerActionResponse> {
    return this.http.delete<ContainerManagerActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/compose/${encodeURIComponent(name)}`,
      { params: new HttpParams().set('volumes', String(volumes)) },
    );
  }

  /** Changes the limits of a running container without recreating it. */
  updateContainerLimits(
    subscriptionId: string,
    itemId: string,
    containerId: string,
    limits: ContainerLimits,
    adminMode = false,
  ): Observable<ContainerManagerActionResponse> {
    return this.http.put<ContainerManagerActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/containers/${encodeURIComponent(containerId)}/limits`,
      limits,
    );
  }

  /** Limits of every service in the compose file of a project. */
  getComposeLimits(
    subscriptionId: string,
    itemId: string,
    name: string,
    adminMode = false,
  ): Observable<{ services: ComposeServiceLimits[] }> {
    return this.http.get<{ services: ComposeServiceLimits[] }>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/compose/${encodeURIComponent(name)}/limits`,
    );
  }

  /** Writes limits into the compose file and applies it. */
  updateComposeLimits(
    subscriptionId: string,
    itemId: string,
    name: string,
    services: Record<string, ContainerLimits>,
    adminMode = false,
  ): Observable<ContainerManagerActionResponse> {
    return this.http.put<ContainerManagerActionResponse>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/compose/${encodeURIComponent(name)}/limits`,
      { services },
    );
  }

  /** Starts the Docker setup in the background (202; `started: false` when one already runs). */
  installDocker(subscriptionId: string, itemId: string, adminMode = false): Observable<{ started: boolean }> {
    return this.http.post<{ started: boolean }>(
      `${this.basePath(subscriptionId, itemId, adminMode)}/docker/install`,
      {},
    );
  }
}
