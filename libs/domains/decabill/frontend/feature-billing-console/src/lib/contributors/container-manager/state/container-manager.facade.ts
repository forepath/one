import { inject, Injectable } from '@angular/core';
import type { MetricRange } from '@forepath/decabill/frontend/data-access-billing-console';
import { Store } from '@ngrx/store';

import type {
  ContainerManagerComposeDeployOptions,
  ContainerManagerComposeSave,
  ContainerManagerContainerAction,
  ContainerManagerRemovableType,
  ContainerManagerResourceRef,
} from '../container-manager.types';

import {
  clearContainerManager,
  clearResourceActionError,
  closeComposeEditor,
  openComposeEditor,
  redeployCompose,
  removeCompose,
  saveCompose,
  enterContainerManager,
  installDocker,
  loadResources,
  removeResource,
  runContainerAction,
  selectResource,
  setStatsHistoryRange,
} from './container-manager.actions';
import {
  selectContainerManagerActionError,
  selectContainerManagerComposeEditor,
  selectContainerManagerDockerMissing,
  selectContainerManagerError,
  selectContainerManagerLoadingLogs,
  selectContainerManagerLoadingResources,
  selectContainerManagerLoadingStatsHistory,
  selectContainerManagerLogLines,
  selectContainerManagerLogsCollectedAt,
  selectContainerManagerLogsTruncated,
  selectContainerManagerPendingAction,
  selectContainerManagerResources,
  selectContainerManagerSelected,
  selectContainerManagerSelectedContainerId,
  selectContainerManagerStatsHistoryPoints,
  selectContainerManagerStatsHistoryRange,
} from './container-manager.selectors';

@Injectable({
  providedIn: 'root',
})
export class ContainerManagerFacade {
  private readonly store = inject(Store);

  readonly resources$ = this.store.select(selectContainerManagerResources);
  readonly selected$ = this.store.select(selectContainerManagerSelected);
  readonly selectedContainerId$ = this.store.select(selectContainerManagerSelectedContainerId);
  readonly statsHistoryPoints$ = this.store.select(selectContainerManagerStatsHistoryPoints);
  readonly statsHistoryRange$ = this.store.select(selectContainerManagerStatsHistoryRange);
  readonly logLines$ = this.store.select(selectContainerManagerLogLines);
  readonly logsCollectedAt$ = this.store.select(selectContainerManagerLogsCollectedAt);
  readonly logsTruncated$ = this.store.select(selectContainerManagerLogsTruncated);
  readonly loadingResources$ = this.store.select(selectContainerManagerLoadingResources);
  readonly loadingStatsHistory$ = this.store.select(selectContainerManagerLoadingStatsHistory);
  readonly loadingLogs$ = this.store.select(selectContainerManagerLoadingLogs);
  readonly pendingAction$ = this.store.select(selectContainerManagerPendingAction);
  readonly actionError$ = this.store.select(selectContainerManagerActionError);
  readonly composeEditor$ = this.store.select(selectContainerManagerComposeEditor);
  readonly dockerMissing$ = this.store.select(selectContainerManagerDockerMissing);
  readonly error$ = this.store.select(selectContainerManagerError);

  enter(subscriptionId: string, itemId: string, adminMode = false): void {
    this.store.dispatch(enterContainerManager({ subscriptionId, itemId, adminMode }));
  }

  reload(): void {
    this.store.dispatch(loadResources({ silent: true }));
  }

  select(ref: ContainerManagerResourceRef | null): void {
    this.store.dispatch(selectResource({ ref }));
  }

  setStatsHistoryRange(range: MetricRange, adminMode = false): void {
    this.store.dispatch(setStatsHistoryRange({ range, adminMode }));
  }

  runContainerAction(containerId: string, action: ContainerManagerContainerAction): void {
    this.store.dispatch(runContainerAction({ containerId, action }));
  }

  removeResource(resourceType: ContainerManagerRemovableType, resourceId: string): void {
    this.store.dispatch(removeResource({ resourceType, resourceId }));
  }

  clearActionError(): void {
    this.store.dispatch(clearResourceActionError());
  }

  openComposeEditor(name: string | null): void {
    this.store.dispatch(openComposeEditor({ name }));
  }

  closeComposeEditor(): void {
    this.store.dispatch(closeComposeEditor());
  }

  saveCompose(name: string, create: boolean, input: ContainerManagerComposeSave): void {
    this.store.dispatch(saveCompose({ name, create, input }));
  }

  redeployCompose(name: string, options: ContainerManagerComposeDeployOptions): void {
    this.store.dispatch(redeployCompose({ name, options }));
  }

  removeCompose(name: string, volumes: boolean): void {
    this.store.dispatch(removeCompose({ name, volumes }));
  }

  installDocker(): void {
    this.store.dispatch(installDocker());
  }

  clear(): void {
    this.store.dispatch(clearContainerManager());
  }
}
