import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import { ApplicationStoreService } from '../../services/application-store.service';
import type {
  AppStoreApp,
  AppStoreServiceTarget,
  AppStoreSwarmTarget,
  AppTemplate,
} from '../../types/application-store.types';

/** What the store offers, and where it can be installed. */
@Injectable()
export class AppCatalogFacade {
  private readonly service = inject(ApplicationStoreService);

  catalog(adminMode = false): Observable<AppStoreApp[]> {
    return this.service.catalog(adminMode);
  }

  template(repositoryId: string, app: string, version: string, adminMode = false): Observable<AppTemplate> {
    return this.service.template(repositoryId, app, version, adminMode);
  }

  /** Icon (SVG) as a blob: fetched with the session's credentials, shown through an object URL. */
  icon(repositoryId: string, app: string, adminMode = false): Observable<Blob> {
    return this.service.icon(repositoryId, app, adminMode);
  }

  targets(template?: { repositoryId: string; app: string; version: string }): Observable<AppStoreServiceTarget[]> {
    return this.service.targets(template);
  }

  /** Swarms applications can be installed into (customers only). */
  swarmTargets(template?: { repositoryId: string; app: string; version: string }): Observable<AppStoreSwarmTarget[]> {
    return this.service.swarmTargets(template);
  }
}
