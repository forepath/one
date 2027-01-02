import { TestBed } from '@angular/core/testing';

import { ContainerSwarmsService } from '../../services/container-swarms.service';

import { SwarmWorkloadsFacade } from './swarm-workloads.facade';

describe('SwarmWorkloadsFacade', () => {
  it.each([
    ['getStack', 3],
    ['createStack', 3],
    ['previewStack', 3],
    ['updateStack', 4],
    ['redeployStack', 3],
    ['removeStack', 3],
    ['volumes', 2],
    ['decideVolume', 4],
    ['moveVolume', 4],
    ['deleteVolume', 4],
    ['services', 2],
    ['scale', 4],
    ['restart', 3],
    ['logs', 3],
  ])('asks the service: %s', (method, count) => {
    const answer = {};
    const ask = jest.fn(() => answer);

    TestBed.configureTestingModule({
      providers: [SwarmWorkloadsFacade, { provide: ContainerSwarmsService, useValue: { [method]: ask } }],
    });

    const facade = TestBed.inject(SwarmWorkloadsFacade) as unknown as Record<string, (...args: string[]) => unknown>;
    const args = Array.from({ length: count }, (_, index) => `argument ${index}`);

    expect(facade[method](...args)).toBe(answer);
    expect(ask).toHaveBeenCalledWith(...args);
  });
});
