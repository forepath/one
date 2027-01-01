import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type { SwarmStackVolumeChoice } from '../container-manager/swarms/container-swarm-volumes.types';

import type {
  AppInstallation,
  AppInstallationPreview,
  AppInstallRequest,
  AppChangeRequest,
  AppOperation,
  AppRepositorySyncResult,
  AppStoreApp,
  AppStoreRepository,
  AppStoreHostOptions,
  AppStoreServiceOverview,
  AppStorePlace,
  AppStoreServiceTarget,
  AppStoreSwarmOverview,
  AppStoreSwarmTarget,
  AppTemplate,
} from './application-store.types';

/**
 * Application Store API: catalog and installations of the caller (`applications:read` / `applications:write`) or
 * admin mode (`applications:admin`: every service, repositories, policy findings).
 */
@Injectable({ providedIn: 'root' })
export class ApplicationStoreService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  private get api(): string {
    return this.environment.billing.urls.restApi;
  }

  private storePath(adminMode: boolean): string {
    return adminMode
      ? `${this.api}/admin/billing/contributor/addon/application-store`
      : `${this.api}/contributor/addon/application-store`;
  }

  /** Base path of a server or a swarm; everything below it is the same for both. */
  private placePath(place: AppStorePlace, adminMode: boolean): string {
    if ('swarmId' in place) return `${this.storePath(adminMode)}/swarms/${encodeURIComponent(place.swarmId)}`;

    const base = `subscriptions/${encodeURIComponent(place.subscriptionId)}/items/${encodeURIComponent(place.itemId)}/application-store`;

    return adminMode ? `${this.api}/admin/billing/${base}` : `${this.api}/${base}`;
  }

  private installationPath(place: AppStorePlace, installationId: string, adminMode: boolean): string {
    return `${this.placePath(place, adminMode)}/installations/${encodeURIComponent(installationId)}`;
  }

  // ---- Catalog ----

  catalog(adminMode = false): Observable<AppStoreApp[]> {
    return this.http.get<AppStoreApp[]>(`${this.storePath(adminMode)}/catalog`);
  }

  template(repositoryId: string, app: string, version: string, adminMode = false): Observable<AppTemplate> {
    return this.http.get<AppTemplate>(
      `${this.storePath(adminMode)}/catalog/${encodeURIComponent(repositoryId)}/${encodeURIComponent(app)}/versions/${encodeURIComponent(version)}`,
    );
  }

  /** Icon (SVG) as a blob: fetched with the session's credentials, shown through an object URL. */
  icon(repositoryId: string, app: string, adminMode = false): Observable<Blob> {
    return this.http.get(
      `${this.storePath(adminMode)}/catalog/${encodeURIComponent(repositoryId)}/${encodeURIComponent(app)}/icon`,
      {
        responseType: 'blob',
      },
    );
  }

  targets(template?: { repositoryId: string; app: string; version: string }): Observable<AppStoreServiceTarget[]> {
    const params = template
      ? { repositoryId: template.repositoryId, app: template.app, version: template.version }
      : undefined;

    return this.http.get<AppStoreServiceTarget[]>(`${this.storePath(false)}/targets`, params ? { params } : {});
  }

  /** Swarms applications can be installed into (customers only). */
  swarmTargets(template?: { repositoryId: string; app: string; version: string }): Observable<AppStoreSwarmTarget[]> {
    const params = template
      ? { repositoryId: template.repositoryId, app: template.app, version: template.version }
      : undefined;

    return this.http.get<AppStoreSwarmTarget[]>(`${this.storePath(false)}/swarm-targets`, params ? { params } : {});
  }

  /** Customer: own installations; admin: every installation of the tenant (optionally of one customer). */
  installations(adminMode = false, userId?: string | null): Observable<AppInstallation[]> {
    const filter = adminMode && userId?.trim() ? { params: { userId: userId.trim() } } : {};

    return this.http.get<AppInstallation[]>(`${this.storePath(adminMode)}/installations`, filter);
  }

  // ---- Service or swarm ----

  overview(subscriptionId: string, itemId: string, adminMode = false): Observable<AppStoreServiceOverview> {
    return this.http.get<AppStoreServiceOverview>(this.placePath({ subscriptionId, itemId }, adminMode));
  }

  swarmOverview(swarmId: string, adminMode = false): Observable<AppStoreSwarmOverview> {
    return this.http.get<AppStoreSwarmOverview>(this.placePath({ swarmId }, adminMode));
  }

  /** Chooses the server that web addresses of the swarm lead to (none: an empty list). */
  setWebEntry(swarmId: string, servers: string[], adminMode = false): Observable<AppStoreSwarmOverview> {
    return this.http.put<AppStoreSwarmOverview>(`${this.placePath({ swarmId }, adminMode)}/web-entry`, {
      mode: 'single',
      servers,
    });
  }

  /** Addresses and Docker networks of the server, and a free installation name. */
  hostOptions(subscriptionId: string, itemId: string, adminMode = false): Observable<AppStoreHostOptions> {
    return this.http.get<AppStoreHostOptions>(`${this.placePath({ subscriptionId, itemId }, adminMode)}/host-options`);
  }

  install(place: AppStorePlace, request: AppInstallRequest, adminMode = false): Observable<AppInstallation> {
    return this.http.post<AppInstallation>(`${this.placePath(place, adminMode)}/installations`, request);
  }

  preview(place: AppStorePlace, request: AppInstallRequest, adminMode = false): Observable<AppInstallationPreview> {
    return this.http.post<AppInstallationPreview>(`${this.placePath(place, adminMode)}/installations/preview`, request);
  }

  reveal(place: AppStorePlace, installationId: string, adminMode = false): Observable<AppInstallation> {
    return this.http.post<AppInstallation>(`${this.installationPath(place, installationId, adminMode)}/reveal`, {});
  }

  operations(place: AppStorePlace, installationId: string, adminMode = false): Observable<AppOperation[]> {
    return this.http.get<AppOperation[]>(`${this.installationPath(place, installationId, adminMode)}/operations`);
  }

  change(
    place: AppStorePlace,
    installationId: string,
    request: AppChangeRequest,
    adminMode = false,
  ): Observable<AppInstallation> {
    return this.http.put<AppInstallation>(this.installationPath(place, installationId, adminMode), request);
  }

  update(
    place: AppStorePlace,
    installationId: string,
    request: { version: string; volumes?: SwarmStackVolumeChoice[] },
    adminMode = false,
  ): Observable<AppInstallation> {
    return this.http.post<AppInstallation>(
      `${this.installationPath(place, installationId, adminMode)}/update`,
      request,
    );
  }

  redeploy(place: AppStorePlace, installationId: string, adminMode = false): Observable<AppInstallation> {
    return this.http.post<AppInstallation>(`${this.installationPath(place, installationId, adminMode)}/redeploy`, {});
  }

  remove(
    place: AppStorePlace,
    installationId: string,
    options: { deleteData?: boolean; confirm?: string },
    adminMode = false,
  ): Observable<AppInstallation> {
    return this.http.post<AppInstallation>(
      `${this.installationPath(place, installationId, adminMode)}/remove`,
      options,
    );
  }

  // ---- Repositories (admin) ----

  repositories(): Observable<AppStoreRepository[]> {
    return this.http.get<AppStoreRepository[]>(`${this.storePath(true)}/repositories`);
  }

  createRepository(input: {
    name: string;
    url: string;
    ref: string;
    publicKeys: string;
    enabled?: boolean;
    publicListing?: boolean;
  }): Observable<AppStoreRepository> {
    return this.http.post<AppStoreRepository>(`${this.storePath(true)}/repositories`, input);
  }

  changeRepository(
    id: string,
    input: {
      url?: string;
      ref?: string;
      publicKeys?: string;
      enabled?: boolean;
      publicListing?: boolean;
      publicApps?: string[] | null;
    },
  ): Observable<AppStoreRepository> {
    return this.http.put<AppStoreRepository>(`${this.storePath(true)}/repositories/${encodeURIComponent(id)}`, input);
  }

  deleteRepository(id: string): Observable<void> {
    return this.http.delete<void>(`${this.storePath(true)}/repositories/${encodeURIComponent(id)}`);
  }

  syncRepository(id: string): Observable<AppRepositorySyncResult> {
    return this.http.post<AppRepositorySyncResult>(
      `${this.storePath(true)}/repositories/${encodeURIComponent(id)}/sync`,
      {},
    );
  }
}
