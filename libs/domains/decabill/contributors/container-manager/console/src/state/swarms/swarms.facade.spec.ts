import { TestBed } from '@angular/core/testing';

import { ContainerSwarmsService } from '../../services/container-swarms.service';

import { SwarmsFacade } from './swarms.facade';

describe('SwarmsFacade', () => {
  it.each([
    ['list', 2],
    ['options', 2],
    ['get', 2],
    ['create', 2],
    ['update', 3],
    ['dissolve', 4],
    ['retry', 2],
    ['recovery', 2],
    ['recover', 4],
    ['history', 2],
    ['ofService', 3],
    ['findOwnerEmail', 1],
    ['addNodes', 3],
    ['nodeAction', 5],
  ])('asks the service: %s', (method, count) => {
    const answer = {};
    const ask = jest.fn(() => answer);

    TestBed.configureTestingModule({
      providers: [SwarmsFacade, { provide: ContainerSwarmsService, useValue: { [method]: ask } }],
    });

    const facade = TestBed.inject(SwarmsFacade) as unknown as Record<string, (...args: string[]) => unknown>;
    const args = Array.from({ length: count }, (_, index) => `argument ${index}`);

    expect(facade[method](...args)).toBe(answer);
    expect(ask).toHaveBeenCalledWith(...args);
  });
});
