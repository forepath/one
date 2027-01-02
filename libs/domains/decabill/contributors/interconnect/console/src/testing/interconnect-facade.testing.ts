import { BehaviorSubject } from 'rxjs';

import { IDLE_LOOKUP } from '../constants/interconnect-lookups.constants';
import {
  type InterconnectLookup,
  type InterconnectLookupKind,
  type InterconnectLookupRequest,
  type InterconnectLookupResults,
} from '../types/interconnect-lookups.types';
import { type InterconnectMutation, type InterconnectMutationResult } from '../types/interconnect-mutations.types';
import { type InterconnectSections } from '../types/interconnect-state.types';
import {
  type InterconnectExternalConfig,
  type InterconnectJoinableService,
  type InterconnectLimits,
  type InterconnectLinkEndpointCandidates,
  type InterconnectNetwork,
  type InterconnectNetworkDetail,
  type InterconnectNetworkList,
  type InterconnectServiceOverview,
  type InterconnectSubnetCandidate,
} from '../types/interconnect.types';

/* eslint-disable @typescript-eslint/explicit-function-return-type -- the exact fakes are the useful types */

/** Facade double of the component specs: subjects for every stream, mock functions for every command. */
export function createInterconnectFacade() {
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
  const dismissFeedback = jest.fn();

  dismissFeedback.mockImplementation(() => {
    subjects.lastResult$.next(null);
    subjects.actionError$.next(null);
  });

  return {
    ...subjects,
    enterNetworks: jest.fn(),
    reloadNetworks: jest.fn(),
    openNetwork: jest.fn(),
    reloadNetwork: jest.fn(),
    closeNetwork: jest.fn(),
    loadSection: jest.fn(),
    enterService: jest.fn(),
    reloadService: jest.fn(),
    leaveService: jest.fn(),
    mutate: jest.fn(),
    dismissFeedback,
    clear: jest.fn(),
  };
}

export type InterconnectFacadeFake = ReturnType<typeof createInterconnectFacade>;

/** The lookups without a server: `load` answers with the prepared results, or with the prepared error. */
export function createInterconnectLookupsFacade(results: Partial<InterconnectLookupResults> = {}) {
  const error: { text: string | null } = { text: null };
  const subjects = {
    networks$: new BehaviorSubject<InterconnectLookup<InterconnectNetworkList>>(IDLE_LOOKUP),
    services$: new BehaviorSubject<InterconnectLookup<InterconnectJoinableService[]>>(IDLE_LOOKUP),
    subnets$: new BehaviorSubject<InterconnectLookup<InterconnectSubnetCandidate[]>>(IDLE_LOOKUP),
    endpoints$: new BehaviorSubject<InterconnectLookup<InterconnectLinkEndpointCandidates>>(IDLE_LOOKUP),
    deviceConfig$: new BehaviorSubject<InterconnectLookup<InterconnectExternalConfig>>(IDLE_LOOKUP),
    ownerEmails$: new BehaviorSubject<Record<string, string>>({}),
  };
  const next = (kind: InterconnectLookupKind, lookup: InterconnectLookup<unknown>): void =>
    (subjects[`${kind}$`] as BehaviorSubject<InterconnectLookup<unknown>>).next(lookup);

  return {
    ...subjects,
    error,
    load: jest.fn(({ kind }: InterconnectLookupRequest) => {
      const data = results[kind] ?? null;

      if (error.text) next(kind, { ...IDLE_LOOKUP, error: error.text });
      else next(kind, { data, loading: !data, error: null });
    }),
    clear: jest.fn((kind: InterconnectLookupKind) => next(kind, IDLE_LOOKUP)),
    loadOwners: jest.fn(),
  };
}

export type InterconnectLookupsFacadeFake = ReturnType<typeof createInterconnectLookupsFacade>;

export function createNotify() {
  return { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() };
}
