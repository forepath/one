import { TestBed } from '@angular/core/testing';
import type { ActivatedRouteSnapshot } from '@angular/router';
import { Router, UrlTree } from '@angular/router';
import { ContributorNavigationFacade } from '@forepath/decabill/frontend/data-access-billing-console';
import { BehaviorSubject, firstValueFrom, isObservable, of, type Observable } from 'rxjs';

import { contributorPageGuard } from './contributor-page.guard';

describe('contributorPageGuard', () => {
  const dashboardTree = { target: 'dashboard' } as unknown as UrlTree;
  const adminTree = { target: 'administration' } as unknown as UrlTree;
  const router = {
    createUrlTree: jest.fn((commands: string[]) => (commands[0] === '/administration' ? adminTree : dashboardTree)),
  };
  let loaded$: BehaviorSubject<boolean>;
  let loading$: BehaviorSubject<boolean>;
  let entries: { customer: string[]; admin: string[] };
  let facade: {
    load: jest.Mock;
    loaded$: Observable<boolean>;
    loading$: Observable<boolean>;
    hasEntry$: jest.Mock;
  };

  function run(data: Record<string, unknown>) {
    return TestBed.runInInjectionContext(() =>
      contributorPageGuard({ data } as unknown as ActivatedRouteSnapshot, {} as never),
    );
  }

  async function resolve(data: Record<string, unknown>) {
    const result = run(data);

    return isObservable(result) ? await firstValueFrom(result) : result;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    loaded$ = new BehaviorSubject(true);
    loading$ = new BehaviorSubject(false);
    entries = { customer: ['networks'], admin: [] };
    facade = {
      load: jest.fn(),
      loaded$,
      loading$,
      hasEntry$: jest.fn((area: 'customer' | 'admin', id: string) => of(entries[area].includes(id))),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ContributorNavigationFacade, useValue: facade },
        { provide: Router, useValue: router },
      ],
    });
  });

  it('allows a listed customer page after refreshing the entries', async () => {
    await expect(resolve({ contributorPageId: 'networks', contributorPageArea: 'customer' })).resolves.toBe(true);
    expect(facade.load).toHaveBeenCalled();
  });

  it('redirects an unlisted customer page to the dashboard', async () => {
    await expect(resolve({ contributorPageId: 'other', contributorPageArea: 'customer' })).resolves.toBe(dashboardTree);
  });

  it('checks admin pages against the admin entries and redirects to the administration', async () => {
    await expect(resolve({ contributorPageId: 'networks', contributorPageArea: 'admin' })).resolves.toBe(adminTree);
    expect(facade.hasEntry$).toHaveBeenCalledWith('admin', 'networks');

    entries.admin = ['networks'];
    await expect(resolve({ contributorPageId: 'networks', contributorPageArea: 'admin' })).resolves.toBe(true);
  });

  it('waits until the first load finished', async () => {
    loaded$.next(false);
    loading$.next(true);

    const pending = resolve({ contributorPageId: 'networks', contributorPageArea: 'customer' });

    loading$.next(false);
    loaded$.next(true);

    await expect(pending).resolves.toBe(true);
  });

  it('redirects routes without an entry id', async () => {
    await expect(resolve({})).resolves.toBe(dashboardTree);
    expect(facade.load).not.toHaveBeenCalled();
  });
});
