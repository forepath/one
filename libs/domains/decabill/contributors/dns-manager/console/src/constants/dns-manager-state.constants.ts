import type { ContributorState } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { DnsDomainsService } from '../services/dns-domains.service';
import { DnsHostService } from '../services/dns-host.service';
import { DnsManagerService } from '../services/dns-manager.service';
import { DnsRequestsService } from '../services/dns-requests.service';
import * as dnsManagerEffects from '../state/dns-manager/dns-manager.effects';
import { DnsManagerFacade } from '../state/dns-manager/dns-manager.facade';
import { dnsManagerReducer } from '../state/dns-manager/dns-manager.reducer';

import { DNS_MANAGER_KEY } from './dns-manager.constants';

/** Everything that the tab and the pages need, loaded with the first of them. */
export const DNS_MANAGER_STATE: ContributorState = [
  DnsManagerService,
  DnsDomainsService,
  DnsHostService,
  DnsRequestsService,
  DnsManagerFacade,
  provideState(DNS_MANAGER_KEY, dnsManagerReducer),
  provideEffects(dnsManagerEffects),
];
