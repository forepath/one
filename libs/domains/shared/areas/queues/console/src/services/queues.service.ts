import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { QueueJobDetails, QueueJobList, QueueSchedule, QueuesOverview } from '@forepath/queues-api';
import type { Observable } from 'rxjs';

import { QUEUES_ENVIRONMENT } from '../constants/queues.tokens';
import type { QueueJobQuery } from '../types/queue-job-query.types';

@Injectable()
export class QueuesService {
  private readonly http = inject(HttpClient);
  private readonly environment = inject(QUEUES_ENVIRONMENT);

  getOverview(): Observable<QueuesOverview> {
    return this.http.get<QueuesOverview>(this.url());
  }

  listSchedules(): Observable<QueueSchedule[]> {
    return this.http.get<QueueSchedule[]>(this.url('schedules'));
  }

  runSchedule(name: string): Observable<void> {
    return this.http.post<void>(this.url('schedules', name, 'run'), {});
  }

  listJobs({ queue, state, name, limit, offset }: QueueJobQuery): Observable<QueueJobList> {
    const params = new HttpParams({
      fromObject: { limit, offset, ...(state ? { state } : {}), ...(name ? { name } : {}) },
    });

    return this.http.get<QueueJobList>(this.url(queue, 'jobs'), { params });
  }

  getJob(queue: string, id: string): Observable<QueueJobDetails> {
    return this.http.get<QueueJobDetails>(this.url(queue, 'jobs', id));
  }

  retryJob(queue: string, id: string): Observable<void> {
    return this.http.post<void>(this.url(queue, 'jobs', id, 'retry'), {});
  }

  private url(...parts: string[]): string {
    return [this.environment.apiUrl, this.environment.basePath, ...parts.map(encodeURIComponent)].join('/');
  }
}
