import type { ContributorState } from '@forepath/shared/frontend/util-contributor-ui';
import { provideEffects } from '@ngrx/effects';
import { provideState } from '@ngrx/store';

import { ContainerManagerConsoleService } from '../services/container-manager-console.service';
import { ContainerManagerService } from '../services/container-manager.service';
import { ContainerSwarmsService } from '../services/container-swarms.service';
import { ContainerDraftsFacade } from '../state/container-drafts/container-drafts.facade';
import { ContainerLimitsFacade } from '../state/container-limits/container-limits.facade';
import * as containerManagerEffects from '../state/container-manager/container-manager.effects';
import { ContainerManagerFacade } from '../state/container-manager/container-manager.facade';
import { containerManagerReducer } from '../state/container-manager/container-manager.reducer';
import { SwarmWorkloadsFacade } from '../state/swarm-workloads/swarm-workloads.facade';
import { SwarmsFacade } from '../state/swarms/swarms.facade';

import { CONTAINER_MANAGER_FEATURE_KEY } from './container-manager.constants';

/** Everything that the tab, the pages and the offers to other add-ons need, loaded with the first of them. */
export const CONTAINER_MANAGER_STATE: ContributorState = [
  ContainerManagerService,
  ContainerSwarmsService,
  ContainerManagerConsoleService,
  ContainerDraftsFacade,
  ContainerLimitsFacade,
  ContainerManagerFacade,
  SwarmsFacade,
  SwarmWorkloadsFacade,
  provideState(CONTAINER_MANAGER_FEATURE_KEY, containerManagerReducer),
  provideEffects(containerManagerEffects),
];
