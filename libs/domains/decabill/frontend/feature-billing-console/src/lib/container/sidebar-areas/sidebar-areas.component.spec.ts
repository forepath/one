import '@angular/localize/init';

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import {
  ContributorNavigationFacade,
  CustomerServicesFacade,
  type CustomerServiceListItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { BehaviorSubject, of, Subject } from 'rxjs';

import { openServiceItemId, SidebarAreasComponent } from './sidebar-areas.component';

jest.mock('../../billing-country-options', () => ({ getCountryDisplayName: (code: string) => code }));
jest.mock('ng-apexcharts', () => {
  const { NgModule } = jest.requireActual('@angular/core');

  @NgModule({})
  class NgApexchartsModule {}

  return { NgApexchartsModule };
});

const id = (index: number) => `00000000-0000-4000-8000-00000000000${index}`;
const service = (index: number, extra: Partial<CustomerServiceListItem> = {}): CustomerServiceListItem => ({
  itemId: id(index),
  subscriptionId: 'sub-1',
  displayName: null,
  defaultName: `Plan ${index}`,
  serviceKind: 'server',
  provisioningStatus: 'active',
  hasDetailPage: true,
  suspended: false,
  serverInfo: { status: 'running', metadata: { provider: 'hetzner' } } as never,
  ...extra,
});

describe('SidebarAreasComponent', () => {
  let fixture: ComponentFixture<SidebarAreasComponent>;
  let router: Router;
  const services$ = new BehaviorSubject<CustomerServiceListItem[]>([]);
  const page$ = new BehaviorSubject({ page: 1, pageCount: 1 });
  const loaded$ = new BehaviorSubject(true);
  const facade = { services$, page$, loaded$, load: jest.fn(), refresh: jest.fn() };
  const events$ = new Subject<unknown>();
  let url = '/dashboard';
  const root = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(root().querySelectorAll<HTMLAnchorElement>('[data-testid="sidebar-service"]'));
  const create = (): void => {
    TestBed.configureTestingModule({
      imports: [SidebarAreasComponent],
      providers: [
        provideRouter([]),
        { provide: CustomerServicesFacade, useValue: facade },
        { provide: ContributorNavigationFacade, useValue: { customerEntries$: of([]) } },
      ],
    });
    router = TestBed.inject(Router);
    jest.spyOn(router, 'url', 'get').mockImplementation(() => url);
    Object.defineProperty(router, 'events', { value: events$ });
    fixture = TestBed.createComponent(SidebarAreasComponent);
    fixture.detectChanges();
    TestBed.tick();
  };
  const navigate = (next: string): void => {
    url = next;
    events$.next(new NavigationEnd(1, next, next));
    fixture.detectChanges();
    TestBed.tick();
  };

  beforeEach(() => {
    localStorage.clear();
    facade.load.mockClear();
    services$.next([]);
    page$.next({ page: 1, pageCount: 1 });
    loaded$.next(true);
    url = '/dashboard';
  });

  it('hides empty sections', () => {
    create();
    expect(root().querySelector('fpc-sidebar-section')).toBeNull();
  });

  it('shows alias and plan on two lines, else the plan only, with the state as icon', () => {
    services$.next([service(1, { displayName: 'Shop' }), service(2, { suspended: true })]);
    create();

    const lines = rows().map((row) =>
      Array.from(row.querySelectorAll('.fpc-sidebar__text > span')).map((line) => line.textContent),
    );

    expect(lines).toEqual([['Shop', 'Plan 1'], ['Plan 2']]);
    expect(rows()[0].title).toBe('Shop (Plan 1): Online');
    expect(rows()[1].querySelector('fpc-badge')?.getAttribute('aria-label')).toBe('Suspended');
    expect(rows()[1].querySelector('.fpc-sidebar__state')?.textContent?.trim()).toBe('');
  });

  it('leads services without a page to the service list of the dashboard', () => {
    services$.next([service(1, { hasDetailPage: false }), service(2)]);
    create();
    expect(rows()[0].getAttribute('href')).toBe('/dashboard?tab=services');
    expect(rows()[1].getAttribute('href')).toMatch(/^\/subscriptions\/[^?]+$/);
  });

  it('never renders names as markup', () => {
    services$.next([service(1, { displayName: '<img src=x onerror=alert(1)>' })]);
    create();
    expect(rows()[0].querySelector('img')).toBeNull();
  });

  it('starts on the page of the open service, otherwise on the remembered page', () => {
    localStorage.setItem('billing-console-sidebar-services-page', '3');
    page$.next({ page: 3, pageCount: 4 });
    create();
    expect(facade.load).toHaveBeenCalledWith({ page: 3, aroundItemId: undefined });

    facade.load.mockClear();
    navigate(`/subscriptions/sub-1/services/${id(9)}/details`);
    expect(facade.load).toHaveBeenCalledWith({ page: 3, aroundItemId: id(9) });
  });

  it('keeps the page while the open service is visible and marks it', () => {
    services$.next([service(1), service(2)]);
    create();
    facade.load.mockClear();
    navigate(`/subscriptions/sub-1/services/${id(2)}`);

    expect(facade.load).not.toHaveBeenCalled();
    fixture.detectChanges();
    expect(rows().map((row) => row.getAttribute('aria-current'))).toEqual([null, 'page']);
  });

  it('loads the next page', () => {
    services$.next([service(1)]);
    page$.next({ page: 1, pageCount: 2 });
    create();
    facade.load.mockClear();
    root().querySelector<HTMLButtonElement>('[data-testid="sidebar-section-next"]')?.click();

    expect(facade.load).toHaveBeenCalledWith({ page: 2 });
  });

  it('reads the open service from the URL of the customer page only', () => {
    expect(openServiceItemId(`/subscriptions/sub-1/services/${id(1)}?from=subscriptions`)).toBe(id(1));
    expect(openServiceItemId(`/administration/subscriptions/sub-1/services/${id(1)}`)).toBeNull();
    expect(openServiceItemId('/subscriptions')).toBeNull();
  });
});
