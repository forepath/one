import { BehaviorSubject } from 'rxjs';

import type { InterconnectMutationResult } from '../interconnect.service';
import type {
  InterconnectLimits,
  InterconnectMutation,
  InterconnectNetwork,
  InterconnectNetworkDetail,
  InterconnectServiceOverview,
} from '../interconnect.types';

import type { InterconnectSections } from './interconnect.reducer';

/** Mock function of the test runner (`jest.fn`), passed in so this file needs no test-runner types. */
export interface InterconnectMockFn {
  (...args: never[]): unknown;
  mockImplementation(implementation: (...args: never[]) => unknown): unknown;
}

/** Facade double of the component specs: subjects for every stream, mock functions for every command. */
export function createInterconnectFacadeMock<M extends InterconnectMockFn>(fn: () => M) {
  const subjects = {
    adminMode$: new BehaviorSubject(false),
    list$: new BehaviorSubject<unknown>(null),
    networks$: new BehaviorSubject<InterconnectNetwork[]>([]),
    limits$: new BehaviorSubject<InterconnectLimits | null>(null),
    listLoading$: new BehaviorSubject(false),
    listError$: new BehaviorSubject<string | null>(null),
    readOnly$: new BehaviorSubject(false),
    detail$: new BehaviorSubject<InterconnectNetworkDetail | null>(null),
    detailLoading$: new BehaviorSubject(false),
    detailError$: new BehaviorSubject<string | null>(null),
    detailEditable$: new BehaviorSubject(true),
    detailWritable$: new BehaviorSubject(true),
    sections$: new BehaviorSubject<InterconnectSections>({
      policy: null,
      routing: null,
      peerings: null,
      history: null,
    }),
    sectionLoading$: new BehaviorSubject({ policy: false, routing: false, peerings: false, history: false }),
    sectionErrors$: new BehaviorSubject<Record<string, string>>({}),
    serviceOverview$: new BehaviorSubject<InterconnectServiceOverview | null>(null),
    serviceLoading$: new BehaviorSubject(false),
    serviceError$: new BehaviorSubject<string | null>(null),
    pending$: new BehaviorSubject<string | null>(null),
    actionError$: new BehaviorSubject<string | null>(null),
    lastResult$: new BehaviorSubject<{ mutation: InterconnectMutation; result: InterconnectMutationResult } | null>(
      null,
    ),
  };
  const dismissFeedback = fn();

  dismissFeedback.mockImplementation(() => {
    subjects.lastResult$.next(null);
    subjects.actionError$.next(null);
  });

  return {
    ...subjects,
    enterNetworks: fn(),
    reloadNetworks: fn(),
    openNetwork: fn(),
    reloadNetwork: fn(),
    closeNetwork: fn(),
    loadSection: fn(),
    enterService: fn(),
    reloadService: fn(),
    leaveService: fn(),
    mutate: fn(),
    dismissFeedback,
    clear: fn(),
  };
}

export type InterconnectFacadeMock<M extends InterconnectMockFn> = ReturnType<typeof createInterconnectFacadeMock<M>>;
