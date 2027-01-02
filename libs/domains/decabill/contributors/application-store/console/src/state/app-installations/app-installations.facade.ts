import { inject, Injectable } from '@angular/core';
import type { SwarmStackVolumeChoice } from '@decabill/container-manager-api';
import type { Observable } from 'rxjs';

import { ApplicationStoreService } from '../../services/application-store.service';
import type {
  AppChangeRequest,
  AppInstallRequest,
  AppInstallation,
  AppInstallationPreview,
  AppOperation,
  AppStoreHostOptions,
  AppStorePlace,
  AppStoreServiceOverview,
  AppStoreSwarmOverview,
} from '../../types/application-store.types';

/** Installed applications, and the server or swarm they run on. */
@Injectable()
export class AppInstallationsFacade {
  private readonly service = inject(ApplicationStoreService);

  /** Customer: own installations; admin: every installation of the tenant (optionally of one customer). */
  installations(adminMode = false, userId?: string | null): Observable<AppInstallation[]> {
    return this.service.installations(adminMode, userId);
  }

  overview(subscriptionId: string, itemId: string, adminMode = false): Observable<AppStoreServiceOverview> {
    return this.service.overview(subscriptionId, itemId, adminMode);
  }

  swarmOverview(swarmId: string, adminMode = false): Observable<AppStoreSwarmOverview> {
    return this.service.swarmOverview(swarmId, adminMode);
  }

  /** Chooses the server that web addresses of the swarm lead to (none: an empty list). */
  setWebEntry(swarmId: string, servers: string[], adminMode = false): Observable<AppStoreSwarmOverview> {
    return this.service.setWebEntry(swarmId, servers, adminMode);
  }

  /** Addresses and Docker networks of the server, and a free installation name. */
  hostOptions(subscriptionId: string, itemId: string, adminMode = false): Observable<AppStoreHostOptions> {
    return this.service.hostOptions(subscriptionId, itemId, adminMode);
  }

  install(place: AppStorePlace, request: AppInstallRequest, adminMode = false): Observable<AppInstallation> {
    return this.service.install(place, request, adminMode);
  }

  preview(place: AppStorePlace, request: AppInstallRequest, adminMode = false): Observable<AppInstallationPreview> {
    return this.service.preview(place, request, adminMode);
  }

  reveal(place: AppStorePlace, installationId: string, adminMode = false): Observable<AppInstallation> {
    return this.service.reveal(place, installationId, adminMode);
  }

  operations(place: AppStorePlace, installationId: string, adminMode = false): Observable<AppOperation[]> {
    return this.service.operations(place, installationId, adminMode);
  }

  change(
    place: AppStorePlace,
    installationId: string,
    request: AppChangeRequest,
    adminMode = false,
  ): Observable<AppInstallation> {
    return this.service.change(place, installationId, request, adminMode);
  }

  update(
    place: AppStorePlace,
    installationId: string,
    request: { version: string; volumes?: SwarmStackVolumeChoice[] },
    adminMode = false,
  ): Observable<AppInstallation> {
    return this.service.update(place, installationId, request, adminMode);
  }

  redeploy(place: AppStorePlace, installationId: string, adminMode = false): Observable<AppInstallation> {
    return this.service.redeploy(place, installationId, adminMode);
  }

  remove(
    place: AppStorePlace,
    installationId: string,
    options: { deleteData?: boolean; confirm?: string },
    adminMode = false,
  ): Observable<AppInstallation> {
    return this.service.remove(place, installationId, options, adminMode);
  }
}
