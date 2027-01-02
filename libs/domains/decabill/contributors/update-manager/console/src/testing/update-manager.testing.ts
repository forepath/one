import type { ComponentFixture } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';

import type {
  UpdateManagerHistoryEntry,
  UpdateManagerManager,
  UpdateManagerOverview,
  UpdateManagerRun,
  UpdateManagerRunDetail,
  UpdateManagerSelection,
  UpdateManagerUnsupportedManager,
} from '../types/update-manager.types';

export const RUN: UpdateManagerRun = {
  id: 'run-1',
  action: 'upgrade',
  manager: 'apt',
  packages: [],
  option: 'all',
  status: 'running',
  exitCode: null,
  initiator: 'customer',
  startedAt: '2026-12-21T10:00:00.000Z',
  finishedAt: null,
};

export const OVERVIEW: UpdateManagerOverview = {
  collectedAt: '2026-12-21T10:00:00.000Z',
  os: { id: 'ubuntu', versionId: '24.04', prettyName: 'Ubuntu 24.04 LTS' },
  tooling: { installed: true, installing: false },
  systemManager: 'apt',
  managers: [
    {
      manager: 'apt',
      capabilities: { upgrade: true, securityUpgrade: true, install: true, remove: true, hold: true },
      pendingCount: 2,
      securityCount: 1,
      updates: [
        {
          name: 'openssl',
          currentVersion: '3.0.1',
          newVersion: '3.0.2',
          source: 'noble-security',
          security: true,
          held: false,
        },
        {
          name: 'curl',
          currentVersion: '8.5.0',
          newVersion: '8.5.1',
          source: 'noble-updates',
          security: false,
          held: true,
        },
      ],
      held: ['curl'],
      owner: null,
      listingFailed: false,
      truncated: false,
    },
  ],
  unsupportedManagers: [],
  reboot: { required: false, packages: [] },
  automaticUpdates: 'security',
  activeRun: null,
};

/** The facade with subjects in place of the store. */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- the exact fake is the useful type
export function createUpdateManagerFacade() {
  return {
    overview$: new BehaviorSubject<UpdateManagerOverview | null>(OVERVIEW),
    runs$: new BehaviorSubject<UpdateManagerRun[]>([]),
    history$: new BehaviorSubject<UpdateManagerHistoryEntry[] | null>([]),
    historyError$: new BehaviorSubject<string | null>(null),
    selected$: new BehaviorSubject<UpdateManagerSelection | null>(null),
    selectedManager$: new BehaviorSubject<UpdateManagerManager | null>(null),
    selectedUnsupported$: new BehaviorSubject<UpdateManagerUnsupportedManager | null>(null),
    selectedRun$: new BehaviorSubject<UpdateManagerRun | UpdateManagerRunDetail | null>(null),
    systemManagerOpen$: new BehaviorSubject(false),
    activeRun$: new BehaviorSubject<UpdateManagerRun | null>(null),
    loadingOverview$: new BehaviorSubject(false),
    loadingHistory$: new BehaviorSubject(false),
    loadingRunDetail$: new BehaviorSubject(false),
    pendingAction$: new BehaviorSubject<string | null>(null),
    actionError$: new BehaviorSubject<string | null>(null),
    runDetailError$: new BehaviorSubject<string | null>(null),
    rebootScheduledAt$: new BehaviorSubject<string | null>(null),
    error$: new BehaviorSubject<string | null>(null),
    enter: jest.fn(),
    clear: jest.fn(),
    refresh: jest.fn(),
    select: jest.fn(),
    startTask: jest.fn(),
    reboot: jest.fn(),
    dismissActionError: jest.fn(),
  };
}

/** Opens a package manager of the overview, as the store does. */
export function openManager(
  facade: ReturnType<typeof createUpdateManagerFacade>,
  overview: UpdateManagerOverview = OVERVIEW,
): void {
  const [manager] = overview.managers;

  facade.overview$.next(overview);
  facade.selected$.next({ type: 'manager', id: manager.manager });
  facade.selectedManager$.next(manager);
  facade.systemManagerOpen$.next(overview.systemManager === manager.manager);
}

/** Element by its test id. */
export function findByTestId(fixture: ComponentFixture<unknown>, testId: string): HTMLElement | null {
  return (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);
}

export function clickTestId(fixture: ComponentFixture<unknown>, testId: string): void {
  const element = findByTestId(fixture, testId);

  if (!element) throw new Error(`No element ${testId}`);

  (element.querySelector('button') ?? element).click();
  fixture.detectChanges();
}
