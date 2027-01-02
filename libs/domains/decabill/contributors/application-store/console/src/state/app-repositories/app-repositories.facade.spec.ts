import { TestBed } from '@angular/core/testing';

import { ApplicationStoreService } from '../../services/application-store.service';

import { AppRepositoriesFacade } from './app-repositories.facade';

describe('AppRepositoriesFacade', () => {
  it.each([
    ['repositories', 0],
    ['createRepository', 1],
    ['changeRepository', 2],
    ['deleteRepository', 1],
    ['syncRepository', 1],
  ])('asks the service: %s', (method, count) => {
    const answer = {};
    const ask = jest.fn(() => answer);

    TestBed.configureTestingModule({
      providers: [AppRepositoriesFacade, { provide: ApplicationStoreService, useValue: { [method]: ask } }],
    });

    const facade = TestBed.inject(AppRepositoriesFacade) as unknown as Record<string, (...args: string[]) => unknown>;
    const args = Array.from({ length: count }, (_, index) => `argument ${index}`);

    expect(facade[method](...args)).toBe(answer);
    expect(ask).toHaveBeenCalledWith(...args);
  });
});
