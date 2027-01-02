import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { ConfirmPackageRequest, InstalledPackage } from '@forepath/packages-api';
import type { Observable } from 'rxjs';

import { PACKAGES_ENVIRONMENT } from '../constants/packages.tokens';

@Injectable()
export class PackagesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject(PACKAGES_ENVIRONMENT);
  private readonly url = `${this.environment.apiUrl}/${this.environment.basePath}`;

  listPackages(): Observable<InstalledPackage[]> {
    return this.http.get<InstalledPackage[]>(this.url);
  }

  confirmPackage(request: ConfirmPackageRequest): Observable<void> {
    return this.http.post<void>(`${this.url}/confirmations`, request);
  }
}
