import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { UpdateManagerSelection, UpdateManagerTaskRequest } from '../../types/update-manager.types';

import {
  clearActionError,
  clearUpdateManager,
  enterUpdateManager,
  loadOverview,
  loadRuns,
  reboot,
  select,
  startTask,
} from './update-manager.actions';
import {
  selectUpdateManagerActionError,
  selectUpdateManagerRunDetailError,
  selectUpdateManagerActiveRun,
  selectUpdateManagerError,
  selectUpdateManagerHistory,
  selectUpdateManagerHistoryError,
  selectUpdateManagerLoadingHistory,
  selectUpdateManagerLoadingOverview,
  selectUpdateManagerLoadingRunDetail,
  selectUpdateManagerOverview,
  selectUpdateManagerPendingAction,
  selectUpdateManagerRebootScheduledAt,
  selectUpdateManagerRuns,
  selectUpdateManagerSelected,
  selectUpdateManagerSelectedManager,
  selectUpdateManagerSelectedRun,
  selectUpdateManagerSelectedUnsupported,
  selectUpdateManagerSystemManagerOpen,
} from './update-manager.selectors';

@Injectable()
export class UpdateManagerFacade {
  private readonly store = inject(Store);

  readonly overview$ = this.store.select(selectUpdateManagerOverview);
  readonly runs$ = this.store.select(selectUpdateManagerRuns);
  readonly history$ = this.store.select(selectUpdateManagerHistory);
  readonly historyError$ = this.store.select(selectUpdateManagerHistoryError);
  readonly selected$ = this.store.select(selectUpdateManagerSelected);
  /** What is open: a package manager, one that is only listed, or a task (with its output once it is loaded). */
  readonly selectedManager$ = this.store.select(selectUpdateManagerSelectedManager);
  readonly selectedUnsupported$ = this.store.select(selectUpdateManagerSelectedUnsupported);
  readonly selectedRun$ = this.store.select(selectUpdateManagerSelectedRun);
  /** The open package manager is the one of the operating system. */
  readonly systemManagerOpen$ = this.store.select(selectUpdateManagerSystemManagerOpen);
  readonly activeRun$ = this.store.select(selectUpdateManagerActiveRun);
  readonly loadingOverview$ = this.store.select(selectUpdateManagerLoadingOverview);
  readonly loadingHistory$ = this.store.select(selectUpdateManagerLoadingHistory);
  readonly loadingRunDetail$ = this.store.select(selectUpdateManagerLoadingRunDetail);
  readonly pendingAction$ = this.store.select(selectUpdateManagerPendingAction);
  readonly actionError$ = this.store.select(selectUpdateManagerActionError);
  /** Load failure of the opened run (inline in the run section). */
  readonly runDetailError$ = this.store.select(selectUpdateManagerRunDetailError);
  readonly rebootScheduledAt$ = this.store.select(selectUpdateManagerRebootScheduledAt);
  readonly error$ = this.store.select(selectUpdateManagerError);

  enter(subscriptionId: string, itemId: string, adminMode = false): void {
    this.store.dispatch(enterUpdateManager({ subscriptionId, itemId, adminMode }));
  }

  clear(): void {
    this.store.dispatch(clearUpdateManager());
  }

  refresh(): void {
    this.store.dispatch(loadOverview({}));
    this.store.dispatch(loadRuns({ silent: true }));
  }

  select(selection: UpdateManagerSelection | null): void {
    this.store.dispatch(select({ selection }));
  }

  startTask(key: string, request: UpdateManagerTaskRequest): void {
    this.store.dispatch(startTask({ key, request }));
  }

  reboot(): void {
    this.store.dispatch(reboot());
  }

  dismissActionError(): void {
    this.store.dispatch(clearActionError());
  }
}
