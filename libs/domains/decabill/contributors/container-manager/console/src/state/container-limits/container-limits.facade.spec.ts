import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { ContainerManagerService } from '../../services/container-manager.service';
import { ContainerSwarmsService } from '../../services/container-swarms.service';
import { RESOURCES } from '../../testing/container-manager.testing';
import type { ContainerLimitsTarget } from '../../types/container-limits.types';

import { ContainerLimitsFacade } from './container-limits.facade';

const SERVER = { subscriptionId: 's1', itemId: 'i1' };
const LIMITS = { cpus: 1, memoryBytes: null, pids: null };
const [CONTAINER] = RESOURCES.containers;
const TARGETS: Record<'container' | 'compose' | 'stack', ContainerLimitsTarget> = {
  container: { kind: 'container', ...SERVER, container: { ...CONTAINER, limits: LIMITS } },
  compose: { kind: 'compose', ...SERVER, name: 'shop' },
  stack: { kind: 'stack', swarmId: 'w1', stackId: 't1', name: 'shop' },
};

describe('ContainerLimitsFacade', () => {
  const services = [{ service: 'web', replicas: 1, dynamic: false, ...LIMITS }];
  const containers = {
    getComposeLimits: jest.fn(() => of({ services })),
    updateComposeLimits: jest.fn(() => of(null)),
    updateContainerLimits: jest.fn(() => of(null)),
  };
  const swarms = { getStack: jest.fn(() => of({ limits: services })), updateStackLimits: jest.fn(() => of(null)) };
  let facade: ContainerLimitsFacade;

  beforeEach(() => {
    jest.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        ContainerLimitsFacade,
        { provide: ContainerManagerService, useValue: containers },
        { provide: ContainerSwarmsService, useValue: swarms },
      ],
    });
    facade = TestBed.inject(ContainerLimitsFacade);
  });

  it('reads them from where they are kept', async () => {
    await expect(firstValueFrom(facade.load(TARGETS.container, false))).resolves.toEqual([
      { service: CONTAINER.name, replicas: 1, dynamic: false, ...LIMITS },
    ]);
    await expect(firstValueFrom(facade.load(TARGETS.compose, false))).resolves.toBe(services);
    await expect(firstValueFrom(facade.load(TARGETS.stack, true))).resolves.toBe(services);
    expect(containers.getComposeLimits).toHaveBeenCalledWith('s1', 'i1', 'shop', false);
    expect(swarms.getStack).toHaveBeenCalledWith('w1', 't1', true);
  });

  it('saves them there again', () => {
    facade.save(TARGETS.container, { [CONTAINER.name]: LIMITS }, false);
    facade.save(TARGETS.compose, { web: LIMITS }, false);
    facade.save(TARGETS.stack, { web: LIMITS }, true);
    expect(containers.updateContainerLimits).toHaveBeenCalledWith('s1', 'i1', CONTAINER.id, LIMITS, false);
    expect(containers.updateComposeLimits).toHaveBeenCalledWith('s1', 'i1', 'shop', { web: LIMITS }, false);
    expect(swarms.updateStackLimits).toHaveBeenCalledWith('w1', 't1', { web: LIMITS }, true);
  });
});
