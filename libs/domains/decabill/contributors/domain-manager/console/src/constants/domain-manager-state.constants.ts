import type { ContributorState } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { DomainContactsService } from '../services/domain-contacts.service';
import { DomainHostService } from '../services/domain-host.service';
import { DomainOrdersService } from '../services/domain-orders.service';
import { DomainRequestsService } from '../services/domain-requests.service';
import { RegisteredDomainsService } from '../services/registered-domains.service';
import * as domainManagerEffects from '../state/domain-manager/domain-manager.effects';
import { DomainManagerFacade } from '../state/domain-manager/domain-manager.facade';
import { domainManagerReducer } from '../state/domain-manager/domain-manager.reducer';

import { DOMAIN_MANAGER_KEY } from './domain-manager.constants';

/** Everything that the tab, the pages and the order step need, loaded with the first of them. */
export const DOMAIN_MANAGER_STATE: ContributorState = [
  RegisteredDomainsService,
  DomainContactsService,
  DomainOrdersService,
  DomainHostService,
  DomainRequestsService,
  DomainManagerFacade,
  provideState(DOMAIN_MANAGER_KEY, domainManagerReducer),
  provideEffects(domainManagerEffects),
];
