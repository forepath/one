import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { map, Observable } from 'rxjs';

import type { CustomerTask } from '../types/customer-tasks.types';

type TaskRef = Pick<CustomerTask, 'type' | 'itemId'>;

/** The signed-in user's own tasks as a customer (never the staff to-dos of the action center). */
@Injectable({
  providedIn: 'root',
})
export class CustomerTasksService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject<Environment>(ENVIRONMENT);

  list(): Observable<CustomerTask[]> {
    return this.http.get<{ items: CustomerTask[] }>(this.baseUrl).pipe(map((response) => response.items));
  }

  check(task: TaskRef, until: Date): Observable<CustomerTask> {
    return this.http.put<CustomerTask>(this.checkUrl(task), { until: until.toISOString() });
  }

  uncheck(task: TaskRef): Observable<void> {
    return this.http.delete<void>(this.checkUrl(task));
  }

  private get baseUrl(): string {
    return `${this.environment.billing.urls.restApi}/customer-tasks`;
  }

  private checkUrl(task: TaskRef): string {
    return `${this.baseUrl}/${encodeURIComponent(task.type)}/${encodeURIComponent(task.itemId)}/check`;
  }
}
