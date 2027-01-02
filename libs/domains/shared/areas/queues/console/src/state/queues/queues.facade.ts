import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { QueueJobQuery } from '../../types/queue-job-query.types';

import { QueuesActions } from './queues.actions';
import {
  selectIsLoadingJobs,
  selectIsStarting,
  selectJob,
  selectJobs,
  selectOverview,
  selectProblems,
  selectQueuesError,
  selectSchedules,
} from './queues.selectors';

@Injectable()
export class QueuesFacade {
  private readonly store = inject(Store);

  readonly overview = this.store.selectSignal(selectOverview);
  readonly problems = this.store.selectSignal(selectProblems);
  readonly schedules = this.store.selectSignal(selectSchedules);
  readonly jobs = this.store.selectSignal(selectJobs);
  readonly job = this.store.selectSignal(selectJob);
  readonly isLoadingJobs = this.store.selectSignal(selectIsLoadingJobs);
  readonly isStarting = this.store.selectSignal(selectIsStarting);
  readonly error = this.store.selectSignal(selectQueuesError);

  loadOverview(): void {
    this.store.dispatch(QueuesActions.loadOverview());
  }

  loadSchedules(): void {
    this.store.dispatch(QueuesActions.loadSchedules());
  }

  loadJobs(query: QueueJobQuery): void {
    this.store.dispatch(QueuesActions.loadJobs({ query }));
  }

  openJob(queue: string, id: string): void {
    this.store.dispatch(QueuesActions.loadJob({ queue, id }));
  }

  closeJob(): void {
    this.store.dispatch(QueuesActions.closeJob());
  }

  retryJob(queue: string, id: string): void {
    this.store.dispatch(QueuesActions.retryJob({ queue, id }));
  }

  runSchedule(name: string): void {
    this.store.dispatch(QueuesActions.runSchedule({ name }));
  }
}
