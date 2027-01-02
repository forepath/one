import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CODE_EDITOR } from '@forepath/decabill/frontend/util-contributor-host';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { BehaviorSubject, of } from 'rxjs';

import { ComposeEditorStore } from '../components/compose-editor/compose-editor.store';
import { ContainerActionsStore } from '../components/container-manager-tab/container-actions.store';
import { ContainerManagerTabStore } from '../components/container-manager-tab/container-manager-tab.store';
import { ContainerManagerService } from '../services/container-manager.service';
import { ContainerSwarmsService } from '../services/container-swarms.service';
import { ContainerDraftsFacade } from '../state/container-drafts/container-drafts.facade';
import { ContainerLimitsFacade } from '../state/container-limits/container-limits.facade';
import { ContainerManagerFacade } from '../state/container-manager/container-manager.facade';
import { SwarmsFacade } from '../state/swarms/swarms.facade';
import type { ContainerManagerResourcesResponse } from '../types/container-manager.types';

import { RESOURCES } from './container-manager.testing';
import { SERVICE_SWARM } from './container-swarms.testing';
import { TestEditorComponent } from './swarm-views.testing';

export const GIB = 1024 ** 3;
/** Another add-on that manages something. */
export const OWNER = { module: 'application-store', label: 'Applications' };
/** A server with something of every kind, owned and locked things included. */
export const WORLD = {
  ...RESOURCES,
  composeProjects: [
    { ...RESOURCES.composeProjects[0], configFiles: ['/srv/shop/compose.yaml'] },
    { ...RESOURCES.composeProjects[0], name: 'split', configFiles: ['a.yaml', 'b.yaml'], runningCount: 0 },
    { ...RESOURCES.composeProjects[0], name: 'owned', configFiles: ['x'], owner: OWNER },
    { ...RESOURCES.composeProjects[0], name: 'left', configFiles: ['x'], owner: { ...OWNER, leftOver: true as const } },
  ],
  containers: [
    {
      ...RESOURCES.containers[0],
      composeService: 'web',
      createdAt: '2026-05-13 02:21:49 +0000 UTC',
      health: 'healthy',
      restartCount: 2,
      networks: ['shop_default'],
      mounts: [{ type: 'volume', name: 'shop_data', source: null, destination: '/data', readOnly: false }],
      ports: [{ privatePort: 80, publicPort: 8080, type: 'tcp', ip: '0.0.0.0' }],
      limits: { cpus: 1.5, memoryBytes: GIB, pids: null },
      stats: {
        cpuPercent: 12.34,
        memoryUsageBytes: GIB / 2,
        memoryLimitBytes: GIB,
        memoryPercent: 50,
        blockReadBytes: 1,
        blockWriteBytes: 2048,
        networkRxBytes: 3,
        networkTxBytes: 4096,
        pids: 7,
      },
    },
    { ...RESOURCES.containers[0], id: 'ctr-2', name: 'single', state: 'exited', status: '', composeProject: null },
    {
      ...RESOURCES.containers[0],
      id: 'ctr-3',
      name: 'task',
      composeProject: null,
      imageId: null,
      swarm: { stack: 'shop', service: 'shop_web', task: 't' },
    },
    { ...RESOURCES.containers[0], id: 'ctr-4', name: 'theirs', composeProject: null, owner: OWNER },
  ],
  images: [
    RESOURCES.images[0],
    { id: `sha256:${'b'.repeat(64)}`, tags: [], sizeBytes: 2048, createdAt: null, containerIds: [] },
  ],
  volumes: [RESOURCES.volumes[0], { ...RESOURCES.volumes[0], name: 'busy', containerIds: ['ctr-1'], owner: OWNER }],
  networks: [
    { ...RESOURCES.networks[0], subnets: ['172.18.0.0/16'], gateways: ['172.18.0.1'] },
    { ...RESOURCES.networks[0], id: 'net-2', name: 'none', driver: 'null', builtin: true, containerIds: [] },
    { ...RESOURCES.networks[0], id: 'net-3', name: 'web', driver: 'overlay', attachable: true, stack: 'shop' },
  ],
} as unknown as ContainerManagerResourcesResponse;
export const POINTS = [1, 2].map((minute) => ({
  timestamp: `2026-12-14T12:0${minute}:00.000Z`,
  cpuPercent: minute,
  memoryUsageBytes: minute * 1024,
  memoryLimitBytes: 4096,
}));

export const notify = { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() };
export const swarms = { ofService: jest.fn() };

/** The facade of the tab: values to set, and calls to look at. */
export interface FakeTabFacade {
  facade: ContainerManagerFacade;
  set: (name: string, value: unknown) => void;
  call: (name: string) => jest.Mock;
}

export function createTabFacade(state: Record<string, unknown> = {}): FakeTabFacade {
  const subjects: Record<string, BehaviorSubject<unknown>> = {};
  const calls: Record<string, jest.Mock> = {};
  const values: Record<string, unknown> = {
    resources$: WORLD,
    statsHistoryRange$: '1h',
    statsHistoryPoints$: [],
    logLines$: [],
    ...state,
  };
  const subject = (name: string): BehaviorSubject<unknown> =>
    (subjects[name] ??= new BehaviorSubject<unknown>(values[name] ?? null));
  const call = (name: string): jest.Mock => (calls[name] ??= jest.fn());
  const facade = new Proxy({}, { get: (_, name: string) => (name.endsWith('$') ? subject(name) : call(name)) });

  return { facade: facade as ContainerManagerFacade, call, set: (name, value) => subject(name).next(value) };
}

/** Providers of the tab. With `withStores`, a part of it can be tested alone. */
export function configureTab(state: Record<string, unknown> = {}, withStores = false): FakeTabFacade {
  const fake = createTabFacade(state);

  jest.clearAllMocks();
  swarms.ofService.mockReturnValue(of(SERVICE_SWARM));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      ContainerDraftsFacade,
      { provide: ContainerManagerFacade, useValue: fake.facade },
      { provide: SwarmsFacade, useValue: swarms },
      ContainerLimitsFacade,
      { provide: ContainerManagerService, useValue: {} },
      { provide: ContainerSwarmsService, useValue: {} },
      { provide: NOTIFY, useValue: notify },
      { provide: CODE_EDITOR, useValue: async () => TestEditorComponent },
      ...(withStores ? [ContainerManagerTabStore, ContainerActionsStore, ComposeEditorStore] : []),
    ],
  });

  if (withStores) {
    TestBed.inject(ContainerManagerTabStore).enter({ subscriptionId: 'sub-1', itemId: 'item-1', adminMode: false });
  }

  return fake;
}
