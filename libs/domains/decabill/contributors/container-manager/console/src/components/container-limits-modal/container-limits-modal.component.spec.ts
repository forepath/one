import { TestBed } from '@angular/core/testing';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { of, throwError } from 'rxjs';

import { ContainerManagerService } from '../../services/container-manager.service';
import { ContainerSwarmsService } from '../../services/container-swarms.service';
import { ContainerLimitsFacade } from '../../state/container-limits/container-limits.facade';
import type { ContainerLimitsTarget } from '../../types/container-limits.types';
import type { ContainerManagerContainer } from '../../types/container-manager.types';

import { ContainerLimitsModalComponent } from './container-limits-modal.component';

const MIB = 1024 ** 2;
const LIMITS = [
  { service: 'web', replicas: 1, dynamic: false, cpus: 1, memoryBytes: 512 * MIB, pids: null },
  { service: 'db', replicas: 2, dynamic: false, cpus: null, memoryBytes: 256 * MIB, pids: null },
  { service: 'job', replicas: 1, dynamic: true, cpus: null, memoryBytes: null, pids: null },
];
const HOST = {
  cpus: 2,
  memoryBytes: 4096 * MIB,
  limitedCpus: 1,
  limitedMemoryBytes: 2048 * MIB,
  unlimitedCount: 0,
  memoryOvercommitted: false,
};
const SERVER = { subscriptionId: 'sub-1', itemId: 'item-1' };

describe('ContainerLimitsModalComponent', () => {
  const containers = { updateContainerLimits: jest.fn(), getComposeLimits: jest.fn(), updateComposeLimits: jest.fn() };
  const swarms = { getStack: jest.fn(), updateStackLimits: jest.fn() };
  const notify = { success: jest.fn(), error: jest.fn() };

  function setup(target: ContainerLimitsTarget) {
    TestBed.configureTestingModule({
      providers: [
        { provide: ContainerManagerService, useValue: containers },
        { provide: ContainerSwarmsService, useValue: swarms },
        ContainerLimitsFacade,
        { provide: NOTIFY, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(ContainerLimitsModalComponent);

    fixture.componentRef.setInput('target', target);
    fixture.componentRef.setInput('server', HOST);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    containers.getComposeLimits.mockReturnValue(of({ services: LIMITS }));
    containers.updateComposeLimits.mockReturnValue(of({}));
    containers.updateContainerLimits.mockReturnValue(of({}));
    swarms.getStack.mockReturnValue(of({ limits: LIMITS }));
    swarms.updateStackLimits.mockReturnValue(of({}));
  });

  it('sends only the services that changed', () => {
    const modal = setup({ kind: 'compose', ...SERVER, name: 'shop' });

    expect(modal.rows().map(({ name, locked }) => [name, !!locked])).toEqual([
      ['web', false],
      ['db', false],
      ['job', true],
    ]);
    // The own containers do not count twice.
    expect(modal.host()?.limitedMemoryBytes).toBe(1024 * MIB);

    modal.rows()[0].memory = '1024';
    modal.save();
    expect(containers.updateComposeLimits).toHaveBeenCalledWith(
      'sub-1',
      'item-1',
      'shop',
      { web: { cpus: 1, memoryBytes: 1024 * MIB, pids: null } },
      false,
    );
    expect(modal.open()).toBe(false);
    expect(notify.success).toHaveBeenCalled();
  });

  it('closes without a request when nothing changed and refuses invalid values', () => {
    const modal = setup({ kind: 'stack', swarmId: 's', stackId: 't', name: 'shop' });

    modal.rows()[0].memory = '1';
    expect(modal.valid()).toBe(false);
    modal.save();
    expect(swarms.updateStackLimits).not.toHaveBeenCalled();
    expect(modal.open()).toBe(true);

    modal.rows()[0].memory = '512';
    modal.save();
    expect(swarms.updateStackLimits).not.toHaveBeenCalled();
    expect(modal.open()).toBe(false);
  });

  it('removes the limits of a single container and shows a refusal', () => {
    containers.updateContainerLimits.mockReturnValue(throwError(() => ({ error: { message: 'too small' } })));

    const container = {
      id: 'c1',
      name: 'redis',
      limits: { cpus: null, memoryBytes: 64 * MIB, pids: null },
    } as ContainerManagerContainer;
    const modal = setup({ kind: 'container', ...SERVER, container });

    modal.rows()[0].memory = '';
    modal.save();
    expect(containers.updateContainerLimits).toHaveBeenCalledWith(
      'sub-1',
      'item-1',
      'c1',
      { cpus: null, memoryBytes: null, pids: null },
      false,
    );
    expect(modal.error()).toBe('too small');
    expect(modal.open()).toBe(true);
  });
});
