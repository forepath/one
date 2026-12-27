import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import type { Observable } from 'rxjs';

import type {
  AppInstallation,
  AppInstallationPreview,
  AppInstallRequest,
  AppBindingsRequest,
  AppOperation,
  AppRepositorySyncResult,
  AppStoreApp,
  AppStoreRepository,
  AppStoreHostOptions,
  AppStoreServiceOverview,
  AppStoreServiceTarget,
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

  private servicePath(subscriptionId: string, itemId: string, adminMode: boolean): string {
    const base = `subscriptions/${encodeURIComponent(subscriptionId)}/items/${encodeURIComponent(itemId)}/application-store`;

    return adminMode ? `${this.api}/admin/billing/${base}` : `${this.api}/${base}`;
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

  /** Customer: own installations; admin: every installation of the tenant (optionally of one customer). */
  installations(adminMode = false, userId?: string | null): Observable<AppInstallation[]> {
    const filter = adminMode && userId?.trim() ? { params: { userId: userId.trim() } } : {};

    return this.http.get<AppInstallation[]>(`${this.storePath(adminMode)}/installations`, filter);
  }

  // ---- Service ----

  overview(subscriptionId: string, itemId: string, adminMode = false): Observable<AppStoreServiceOverview> {
    return this.http.get<AppStoreServiceOverview>(this.servicePath(subscriptionId, itemId, adminMode));
  }

  /** Addresses and Docker networks of the server, and a free installation name. */
  hostOptions(subscriptionId: string, itemId: string, adminMode = false): Observable<AppStoreHostOptions> {
    return this.http.get<AppStoreHostOptions>(`${this.servicePath(subscriptionId, itemId, adminMode)}/host-options`);
  }

  install(
    subscriptionId: string,
    itemId: string,
    request: AppInstallRequest,
    adminMode = false,
  ): Observable<AppInstallation> {
    return this.http.post<AppInstallation>(
      `${this.servicePath(subscriptionId, itemId, adminMode)}/installations`,
      request,
    );
  }

  preview(
    subscriptionId: string,
    itemId: string,
    request: AppInstallRequest,
    adminMode = false,
  ): Observable<AppInstallationPreview> {
    return this.http.post<AppInstallationPreview>(
      `${this.servicePath(subscriptionId, itemId, adminMode)}/installations/preview`,
      request,
    );
  }

  reveal(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    adminMode = false,
  ): Observable<AppInstallation> {
    return this.http.post<AppInstallation>(
      `${this.servicePath(subscriptionId, itemId, adminMode)}/installations/${encodeURIComponent(installationId)}/reveal`,
      {},
    );
  }

  operations(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    adminMode = false,
  ): Observable<AppOperation[]> {
    return this.http.get<AppOperation[]>(
      `${this.servicePath(subscriptionId, itemId, adminMode)}/installations/${encodeURIComponent(installationId)}/operations`,
    );
  }

  change(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    request: AppBindingsRequest & { values?: Record<string, string>; regenerate?: string[] },
    adminMode = false,
  ): Observable<AppInstallation> {
    return this.http.put<AppInstallation>(
      `${this.servicePath(subscriptionId, itemId, adminMode)}/installations/${encodeURIComponent(installationId)}`,
      request,
    );
  }

  update(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    version: string,
    adminMode = false,
  ): Observable<AppInstallation> {
    return this.http.post<AppInstallation>(
      `${this.servicePath(subscriptionId, itemId, adminMode)}/installations/${encodeURIComponent(installationId)}/update`,
      { version },
    );
  }

  redeploy(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    adminMode = false,
  ): Observable<AppInstallation> {
    return this.http.post<AppInstallation>(
      `${this.servicePath(subscriptionId, itemId, adminMode)}/installations/${encodeURIComponent(installationId)}/redeploy`,
      {},
    );
  }

  remove(
    subscriptionId: string,
    itemId: string,
    installationId: string,
    options: { deleteData?: boolean; confirm?: string },
    adminMode = false,
  ): Observable<AppInstallation> {
    return this.http.post<AppInstallation>(
      `${this.servicePath(subscriptionId, itemId, adminMode)}/installations/${encodeURIComponent(installationId)}/remove`,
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
