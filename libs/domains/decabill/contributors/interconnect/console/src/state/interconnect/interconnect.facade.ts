import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { InterconnectMutation } from '../../types/interconnect-mutations.types';
import type { InterconnectAdminNetworkQuery, InterconnectMutationContext } from '../../types/interconnect-state.types';
import type { InterconnectNetworkSection } from '../../types/interconnect.types';

import {
  clearInterconnect,
  clearInterconnectFeedback,
  closeInterconnectNetwork,
  enterInterconnectNetworks,
  enterInterconnectService,
  leaveInterconnectService,
  loadInterconnectNetwork,
  loadInterconnectNetworks,
  loadInterconnectSection,
  loadInterconnectServiceOverview,
  openInterconnectNetwork,
  runInterconnectMutation,
} from './interconnect.actions';
import {
  selectInterconnectActionError,
  selectInterconnectAdminMode,
  selectInterconnectDetail,
  selectInterconnectDetailEditable,
  selectInterconnectDetailError,
  selectInterconnectDetailLoading,
  selectInterconnectDetailWritable,
  selectInterconnectLastResult,
  selectInterconnectLimits,
  selectInterconnectList,
  selectInterconnectListError,
  selectInterconnectListLoading,
  selectInterconnectNetworks,
  selectInterconnectPending,
  selectInterconnectReadOnly,
  selectInterconnectSectionErrors,
  selectInterconnectSectionLoading,
  selectInterconnectSections,
  selectInterconnectServiceError,
  selectInterconnectServiceLoading,
  selectInterconnectServiceOverview,
} from './interconnect.selectors';

/** Networks, the open network and the service tab. */
@Injectable()
export class InterconnectFacade {
  private readonly store = inject(Store);

  readonly adminMode$ = this.store.select(selectInterconnectAdminMode);
  readonly list$ = this.store.select(selectInterconnectList);
  readonly networks$ = this.store.select(selectInterconnectNetworks);
  readonly limits$ = this.store.select(selectInterconnectLimits);
  readonly listLoading$ = this.store.select(selectInterconnectListLoading);
  readonly listError$ = this.store.select(selectInterconnectListError);
  readonly readOnly$ = this.store.select(selectInterconnectReadOnly);
  readonly detail$ = this.store.select(selectInterconnectDetail);
  readonly detailLoading$ = this.store.select(selectInterconnectDetailLoading);
  readonly detailError$ = this.store.select(selectInterconnectDetailError);
  readonly detailEditable$ = this.store.select(selectInterconnectDetailEditable);
  readonly detailWritable$ = this.store.select(selectInterconnectDetailWritable);
  readonly sections$ = this.store.select(selectInterconnectSections);
  readonly sectionLoading$ = this.store.select(selectInterconnectSectionLoading);
  readonly sectionErrors$ = this.store.select(selectInterconnectSectionErrors);
  readonly serviceOverview$ = this.store.select(selectInterconnectServiceOverview);
  readonly serviceLoading$ = this.store.select(selectInterconnectServiceLoading);
  readonly serviceError$ = this.store.select(selectInterconnectServiceError);
  readonly pending$ = this.store.select(selectInterconnectPending);
  readonly actionError$ = this.store.select(selectInterconnectActionError);
  readonly lastResult$ = this.store.select(selectInterconnectLastResult);

  enterNetworks(adminMode: boolean, query?: InterconnectAdminNetworkQuery): void {
    this.store.dispatch(enterInterconnectNetworks({ adminMode, query }));
  }

  reloadNetworks(query?: InterconnectAdminNetworkQuery): void {
    this.store.dispatch(loadInterconnectNetworks({ query }));
  }

  openNetwork(networkId: string, adminMode: boolean): void {
    this.store.dispatch(openInterconnectNetwork({ networkId, adminMode }));
  }

  reloadNetwork(): void {
    this.store.dispatch(loadInterconnectNetwork({}));
  }

  closeNetwork(): void {
    this.store.dispatch(closeInterconnectNetwork());
  }

  loadSection(section: InterconnectNetworkSection): void {
    this.store.dispatch(loadInterconnectSection({ section }));
  }

  enterService(subscriptionId: string, itemId: string, adminMode: boolean): void {
    this.store.dispatch(enterInterconnectService({ subscriptionId, itemId, adminMode }));
  }

  reloadService(): void {
    this.store.dispatch(loadInterconnectServiceOverview({}));
  }

  leaveService(): void {
    this.store.dispatch(leaveInterconnectService());
  }

  mutate(mutation: InterconnectMutation, context: InterconnectMutationContext = 'network'): void {
    this.store.dispatch(runInterconnectMutation({ mutation, context }));
  }

  dismissFeedback(): void {
    this.store.dispatch(clearInterconnectFeedback());
  }

  clear(): void {
    this.store.dispatch(clearInterconnect());
  }
}
