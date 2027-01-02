import { Injectable, inject } from '@angular/core';
import type { SpoolJob, SpoolJobStatus } from '@decabill/output-api';
import { Store } from '@ngrx/store';
import { type Observable, take } from 'rxjs';

import { SpoolJobsService } from '../../services/spool-jobs.service';

import { cancelSpoolJob, loadSpoolJobs, retrySpoolJob } from './spool-jobs.actions';
import {
  selectSpoolJobs,
  selectSpoolJobsChangeError,
  selectSpoolJobsChanging,
  selectSpoolJobsError,
  selectSpoolJobsLoading,
  selectSpoolJobsPage,
  selectSpoolJobsTotal,
} from './spool-jobs.selectors';

@Injectable()
export class SpoolJobsFacade {
  private readonly store = inject(Store);
  private readonly service = inject(SpoolJobsService);

  getItems$(): Observable<SpoolJob[]> {
    return this.store.select(selectSpoolJobs);
  }

  getTotal$(): Observable<number> {
    return this.store.select(selectSpoolJobsTotal);
  }

  getLoading$(): Observable<boolean> {
    return this.store.select(selectSpoolJobsLoading);
  }

  getError$(): Observable<string | null> {
    return this.store.select(selectSpoolJobsError);
  }

  /** While a job is retried or cancelled. */
  getChanging$(): Observable<boolean> {
    return this.store.select(selectSpoolJobsChanging);
  }

  getChangeError$(): Observable<string | null> {
    return this.store.select(selectSpoolJobsChangeError);
  }

  loadPage(query: { status?: SpoolJobStatus; page: number; pageSize: number }): void {
    this.store.dispatch(loadSpoolJobs(query));
  }

  /** Loads the same page again without a loading indicator. */
  reload(): void {
    this.store
      .select(selectSpoolJobsPage)
      .pipe(take(1))
      .subscribe((page) => this.store.dispatch(loadSpoolJobs({ ...page, isQuiet: true })));
  }

  retry(id: string): void {
    this.store.dispatch(retrySpoolJob({ id }));
  }

  cancel(id: string): void {
    this.store.dispatch(cancelSpoolJob({ id }));
  }

  downloadFile(id: string): Observable<Blob> {
    return this.service.downloadFile(id);
  }
}
