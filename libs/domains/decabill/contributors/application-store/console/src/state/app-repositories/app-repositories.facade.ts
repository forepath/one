import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import { ApplicationStoreService } from '../../services/application-store.service';
import type { AppRepositorySyncResult, AppStoreRepository } from '../../types/application-store.types';

/** Template repositories (staff). */
@Injectable()
export class AppRepositoriesFacade {
  private readonly service = inject(ApplicationStoreService);

  repositories(): Observable<AppStoreRepository[]> {
    return this.service.repositories();
  }

  createRepository(input: {
    name: string;
    url: string;
    ref: string;
    publicKeys: string;
    enabled?: boolean;
    publicListing?: boolean;
  }): Observable<AppStoreRepository> {
    return this.service.createRepository(input);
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
    return this.service.changeRepository(id, input);
  }

  deleteRepository(id: string): Observable<void> {
    return this.service.deleteRepository(id);
  }

  syncRepository(id: string): Observable<AppRepositorySyncResult> {
    return this.service.syncRepository(id);
  }
}
