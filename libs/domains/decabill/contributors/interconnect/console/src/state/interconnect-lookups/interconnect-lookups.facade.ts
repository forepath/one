import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';

import type { InterconnectLookupKind, InterconnectLookupRequest } from '../../types/interconnect-lookups.types';

import {
  clearInterconnectLookup,
  loadInterconnectLookup,
  loadInterconnectOwners,
} from './interconnect-lookups.actions';
import {
  selectInterconnectDeviceConfigLookup,
  selectInterconnectEndpointsLookup,
  selectInterconnectNetworksLookup,
  selectInterconnectOwnerEmails,
  selectInterconnectServicesLookup,
  selectInterconnectSubnetsLookup,
} from './interconnect-lookups.selectors';

/** What the dialogs ask for when they open, and the owners in the list of the administration. */
@Injectable()
export class InterconnectLookupsFacade {
  private readonly store = inject(Store);

  readonly networks$ = this.store.select(selectInterconnectNetworksLookup);
  readonly services$ = this.store.select(selectInterconnectServicesLookup);
  readonly subnets$ = this.store.select(selectInterconnectSubnetsLookup);
  readonly endpoints$ = this.store.select(selectInterconnectEndpointsLookup);
  readonly deviceConfig$ = this.store.select(selectInterconnectDeviceConfigLookup);
  readonly ownerEmails$ = this.store.select(selectInterconnectOwnerEmails);

  load(request: InterconnectLookupRequest): void {
    this.store.dispatch(loadInterconnectLookup({ request }));
  }

  clear(lookup: InterconnectLookupKind): void {
    this.store.dispatch(clearInterconnectLookup({ lookup }));
  }

  loadOwners(userIds: readonly string[]): void {
    this.store.dispatch(loadInterconnectOwners({ userIds }));
  }
}
