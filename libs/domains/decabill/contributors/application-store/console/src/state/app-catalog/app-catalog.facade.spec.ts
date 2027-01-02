import { TestBed } from '@angular/core/testing';

import { ApplicationStoreService } from '../../services/application-store.service';

import { AppCatalogFacade } from './app-catalog.facade';

describe('AppCatalogFacade', () => {
  it.each([
    ['catalog', 1],
    ['template', 4],
    ['icon', 3],
    ['targets', 1],
    ['swarmTargets', 1],
  ])('asks the service: %s', (method, count) => {
    const answer = {};
    const ask = jest.fn(() => answer);

    TestBed.configureTestingModule({
      providers: [AppCatalogFacade, { provide: ApplicationStoreService, useValue: { [method]: ask } }],
    });

    const facade = TestBed.inject(AppCatalogFacade) as unknown as Record<string, (...args: string[]) => unknown>;
    const args = Array.from({ length: count }, (_, index) => `argument ${index}`);

    expect(facade[method](...args)).toBe(answer);
    expect(ask).toHaveBeenCalledWith(...args);
  });
});
