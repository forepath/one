import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { adminGuard, authGuard } from '@forepath/identity/frontend';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';

import {
  createContributorNavItems,
  createContributorPageRoutes,
  findConfigurationPage,
  listContributorAdminPaths,
} from './contributor-pages';
import { createSampleAssistant } from './testing/sample-assistant.testing';

describe('pages of contributors', () => {
  const uis = [createSampleAssistant()];

  it('are guarded by their area', () => {
    expect(
      createContributorPageRoutes(uis).map(({ path, title, canActivate, redirectTo }) => ({
        path,
        title,
        canActivate,
        redirectTo,
      })),
    ).toEqual([
      { path: 'sample-config', title: 'Configuration', canActivate: [authGuard, adminGuard], redirectTo: undefined },
      { path: 'old-config', title: undefined, canActivate: undefined, redirectTo: 'sample-config' },
      { path: 'sample-help', title: 'Help', canActivate: [authGuard], redirectTo: undefined },
    ]);
  });

  it('load with the state of the contributor', async () => {
    const providers = [{ provide: 'state', useValue: 1 }];
    const loadProviders = jest.fn().mockResolvedValue(providers);

    TestBed.configureTestingModule({
      providers: [{ provide: ContributorInjectorsService, useValue: { loadProviders } }],
    });
    const [page] = createContributorPageRoutes(uis);

    expect(
      await runInInjectionContext(TestBed.inject(EnvironmentInjector), () => page.loadChildren?.() as Promise<unknown>),
    ).toEqual([{ path: '', providers, children: [{ path: '', children: [] }] }]);
    expect(loadProviders).toHaveBeenCalledWith(uis[0]);
  });

  it('are found in the navigation of the administration', () => {
    expect(listContributorAdminPaths(uis)).toEqual(['/sample-config']);
    expect(createContributorNavItems(uis)).toEqual([
      {
        routerLink: ['/sample-config'],
        activePaths: ['/sample-config', '/old-config'],
        group: 'agents',
        icon: 'bi-robot',
        label: 'Agents',
        title: 'Agents',
      },
    ]);
  });

  it('know the page for the configuration of the agents', () => {
    expect(findConfigurationPage(uis)).toBe('/sample-config');
    expect(findConfigurationPage([])).toBeUndefined();
  });
});
