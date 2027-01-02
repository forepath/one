import type { ComponentFixture } from '@angular/core/testing';
import { BehaviorSubject, combineLatest, map } from 'rxjs';

import {
  selectNetworkManagerInterface,
  selectNetworkManagerToolingMissing,
} from '../state/network-manager/network-manager.selectors';
import type {
  NetworkChange,
  NetworkChangeRequest,
  NetworkManagerOverview,
  NetworkManagerViewRef,
} from '../types/network-manager.types';
import type {
  NetworkAvailablePreset,
  NetworkIpsState,
  NetworkPreset,
  NetworkPresetDetail,
  NetworkPresetService,
  NetworkServicePreset,
} from '../types/network-presets.types';
import type {
  NetworkIpsOutcome,
  NetworkPresetChange,
  NetworkPresetFailure,
  NetworkPresetServicesOutcome,
  NetworkServicePresetOutcome,
} from '../types/network-state.types';

import { OVERVIEW } from './network-manager.testing';
import { IPS_STATE, PRESET_DETAIL } from './network-presets.testing';

/* eslint-disable @typescript-eslint/explicit-function-return-type -- the exact fakes are the useful types */

/** The facade with subjects in place of the store. */
export function createNetworkManagerFacade(overview: NetworkManagerOverview = OVERVIEW) {
  const overview$ = new BehaviorSubject<NetworkManagerOverview | null>(overview);
  const selected$ = new BehaviorSubject<NetworkManagerViewRef | null>({ type: 'firewall' });

  return {
    overview$,
    selected$,
    selectedInterface$: combineLatest([selected$, overview$]).pipe(
      map(([selected, current]) => selectNetworkManagerInterface.projector(selected, current)),
    ),
    toolingMissing$: overview$.pipe(map((current) => selectNetworkManagerToolingMissing.projector(current))),
    loading$: new BehaviorSubject(false),
    error$: new BehaviorSubject<string | null>(null),
    pendingChange$: new BehaviorSubject<NetworkChangeRequest['type'] | null>(null),
    busy$: new BehaviorSubject(false),
    toolingRequested$: new BehaviorSubject(false),
    actionError$: new BehaviorSubject<string | null>(null),
    lastChange$: new BehaviorSubject<Pick<NetworkChange, 'status'> | null>(null),
    writable$: new BehaviorSubject(true),
    enter: jest.fn(),
    refresh: jest.fn(),
    select: jest.fn((ref: NetworkManagerViewRef) => selected$.next(ref)),
    installTooling: jest.fn(),
    apply: jest.fn(),
    dismissNotice: jest.fn(),
    clear: jest.fn(),
  };
}

export function createNetworkIpsFacade(ips: NetworkIpsState = IPS_STATE) {
  return {
    ips$: new BehaviorSubject<NetworkIpsState | null>(ips),
    error$: new BehaviorSubject<string | null>(null),
    busy$: new BehaviorSubject(false),
    transitional$: new BehaviorSubject(ips.status === 'installing' || ips.status === 'removing'),
    actionError$: new BehaviorSubject<string | null>(null),
    outcome$: new BehaviorSubject<NetworkIpsOutcome | null>(null),
    enter: jest.fn(),
    clear: jest.fn(),
    change: jest.fn(),
    dismissOutcome: jest.fn(),
  };
}

export function createNetworkServicePresetsFacade(assigned: NetworkServicePreset[] = []) {
  return {
    assigned$: new BehaviorSubject(assigned),
    available$: new BehaviorSubject<NetworkAvailablePreset[]>([]),
    canAdd$: new BehaviorSubject(false),
    loading$: new BehaviorSubject(false),
    error$: new BehaviorSubject<string | null>(null),
    busy$: new BehaviorSubject(false),
    actionError$: new BehaviorSubject<string | null>(null),
    outcome$: new BehaviorSubject<NetworkServicePresetOutcome | null>(null),
    enter: jest.fn(),
    clear: jest.fn(),
    change: jest.fn(),
    dismissOutcome: jest.fn(),
  };
}

export function createNetworkPresetsFacade(presets: NetworkPreset[] = []) {
  return {
    presets$: new BehaviorSubject(presets),
    loading$: new BehaviorSubject(false),
    error$: new BehaviorSubject<string | null>(null),
    saving$: new BehaviorSubject(false),
    failure$: new BehaviorSubject<NetworkPresetFailure | null>(null),
    outcome$: new BehaviorSubject<NetworkPresetChange['type'] | null>(null),
    enter: jest.fn(),
    clear: jest.fn(),
    refresh: jest.fn(),
    change: jest.fn(),
    dismissOutcome: jest.fn(),
  };
}

export function createNetworkPresetServicesFacade(preset: NetworkPresetDetail = PRESET_DETAIL) {
  return {
    preset$: new BehaviorSubject<NetworkPresetDetail | null>(preset),
    services$: new BehaviorSubject<NetworkPresetService[]>([]),
    userId$: new BehaviorSubject(''),
    choosesCustomer$: new BehaviorSubject(false),
    canResume$: new BehaviorSubject(false),
    busy$: new BehaviorSubject(false),
    error$: new BehaviorSubject<string | null>(null),
    outcome$: new BehaviorSubject<NetworkPresetServicesOutcome | null>(null),
    open: jest.fn(),
    close: jest.fn(),
    chooseCustomer: jest.fn(),
    assign: jest.fn(),
    resume: jest.fn(),
    dismissOutcome: jest.fn(),
  };
}

/* eslint-enable @typescript-eslint/explicit-function-return-type */

/** Element by its test id. Dialogs are searched as well, which lie outside the component. */
export function findByTestId(fixture: ComponentFixture<unknown>, testId: string): HTMLElement | null {
  const selector = `[data-testid="${testId}"]`;

  return (
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector) ?? document.querySelector(selector)
  );
}

export function clickTestId(fixture: ComponentFixture<unknown>, testId: string): void {
  const element = findByTestId(fixture, testId);

  if (!element) throw new Error(`No element ${testId}`);

  (element.querySelector('button') ?? element).click();
  fixture.detectChanges();
}
