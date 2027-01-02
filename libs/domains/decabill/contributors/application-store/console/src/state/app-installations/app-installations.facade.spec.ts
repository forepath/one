import { TestBed } from '@angular/core/testing';

import { ApplicationStoreService } from '../../services/application-store.service';

import { AppInstallationsFacade } from './app-installations.facade';

describe('AppInstallationsFacade', () => {
  it.each([
    ['installations', 2],
    ['overview', 3],
    ['swarmOverview', 2],
    ['setWebEntry', 3],
    ['hostOptions', 3],
    ['install', 3],
    ['preview', 3],
    ['reveal', 3],
    ['operations', 3],
    ['change', 4],
    ['update', 4],
    ['redeploy', 3],
    ['remove', 4],
  ])('asks the service: %s', (method, count) => {
    const answer = {};
    const ask = jest.fn(() => answer);

    TestBed.configureTestingModule({
      providers: [AppInstallationsFacade, { provide: ApplicationStoreService, useValue: { [method]: ask } }],
    });

    const facade = TestBed.inject(AppInstallationsFacade) as unknown as Record<string, (...args: string[]) => unknown>;
    const args = Array.from({ length: count }, (_, index) => `argument ${index}`);

    expect(facade[method](...args)).toBe(answer);
    expect(ask).toHaveBeenCalledWith(...args);
  });
});
