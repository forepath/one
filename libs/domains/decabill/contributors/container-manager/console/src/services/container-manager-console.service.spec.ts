import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { ContainerDraftsFacade } from '../state/container-drafts/container-drafts.facade';
import { swarmDetail } from '../testing/container-swarms.testing';

import { ContainerManagerConsoleService } from './container-manager-console.service';
import { ContainerSwarmsService } from './container-swarms.service';

describe('ContainerManagerConsoleService', () => {
  const swarms = { get: jest.fn(() => of(swarmDetail())) };
  let offered: ContainerManagerConsoleService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ContainerManagerConsoleService,
        ContainerDraftsFacade,
        { provide: ContainerSwarmsService, useValue: swarms },
      ],
    });
    offered = TestBed.inject(ContainerManagerConsoleService);
  });

  it('keeps drafts for the editors', () => {
    const files = { name: 'shop', composeYaml: 'services: {}', env: '' };
    const drafts = TestBed.inject(ContainerDraftsFacade);

    offered.offerProject({ ...files, subscriptionId: 's1', itemId: 'i1' });
    offered.offerStack({ ...files, swarmId: 'w1' });
    expect([drafts.takeProject('s1', 'i1')?.name, drafts.takeStack('w1')?.name]).toEqual(['shop', 'shop']);
  });

  it('names the servers of a swarm', async () => {
    await expect(offered.listServerNames('w1', true)).resolves.toEqual([
      { itemId: 'item-1', name: 'web-1' },
      { itemId: 'item-2', name: 'web-2' },
    ]);
    expect(swarms.get).toHaveBeenCalledWith('w1', true);
  });

  it('has words for known errors only', () => {
    expect(offered.describeError({ error: { code: 'CONTAINER_SWARM_NOT_RUNNING' } })).toBe(
      'No manager of the swarm answers.',
    );
    expect(offered.describeError({ error: { code: 'SOMETHING_ELSE' } })).toBeNull();
  });
});
