import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  AdminUpdatesFacade,
  triggerAdminUpdateCheckFailure,
  UPDATES_ADMIN_ENVIRONMENT,
  type UpdatesFullState,
} from '@forepath/shared/frontend/data-access-updates';
import { provideMockActions } from '@ngrx/effects/testing';
import { type Action } from '@ngrx/store';
import { BehaviorSubject, Subject } from 'rxjs';

import { fpcIsContainerHostname, UpdatesManagerComponent } from './updates-manager.component';

function fullState(overrides: Partial<UpdatesFullState> = {}): UpdatesFullState {
  return {
    installedVersion: '1.1.0',
    latestVersion: '1.2.0-beta.1',
    updateState: 'update_available',
    lastCheckAt: '2026-10-01T10:00:00.000Z',
    lastCheckStatus: 'success',
    instanceCount: 0,
    outdatedInstanceCount: 0,
    release: null,
    instances: [],
    scopedChangelog: { product: [], shared: [] },
    ...overrides,
  };
}

describe('UpdatesManagerComponent', () => {
  let fixture: ComponentFixture<UpdatesManagerComponent>;
  let facade: Record<string, unknown>;
  let actions$: Subject<Action>;
  let notify: { error: jest.Mock };

  beforeAll(() => {
    // jsdom has no matchMedia (the summary bar watches breakpoints).
    if (!window.matchMedia) {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: (query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          addListener: () => undefined,
          removeListener: () => undefined,
          dispatchEvent: () => false,
        }),
      });
    }
  });

  async function setup(state: UpdatesFullState) {
    facade = {
      fullState$: new BehaviorSubject(state),
      fullLoading$: new BehaviorSubject(false),
      checking$: new BehaviorSubject(false),
      error$: new BehaviorSubject(null),
      scopedChangelog$: new BehaviorSubject(state.scopedChangelog),
      instances$: new BehaviorSubject(state.instances),
      loadFull: jest.fn(),
      triggerCheck: jest.fn(),
      clearError: jest.fn(),
    };
    actions$ = new Subject<Action>();
    notify = { error: jest.fn() };

    await TestBed.configureTestingModule({
      imports: [UpdatesManagerComponent],
      providers: [
        { provide: AdminUpdatesFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
        provideMockActions(() => actions$),
        { provide: UPDATES_ADMIN_ENVIRONMENT, useValue: { apiUrl: 'https://api.example.com', updatesBasePath: 'u' } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(UpdatesManagerComponent);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;

  it('loads the full state and shows the summary cards', async () => {
    await setup(fullState({ latestVersion: '1.2.0' }));

    expect(facade['loadFull']).toHaveBeenCalled();
    expect(fixture.componentInstance.summaryCardCount()).toBe(3);
  });

  it('lists instances as a table with readable values and no raw instance id', async () => {
    await setup(
      fullState({
        instances: [
          {
            instanceId: '8f3a2c1e-0000-4000-8000-000000000001',
            serviceName: 'agent-controller',
            hostname: 'node-1',
            installedVersion: '1.1.0',
            role: 'worker',
            updateState: 'update_available',
            lastHeartbeatAt: '2026-10-01T10:00:00.000Z',
            dependencies: { redis: 'healthy', queue: 'degraded', database: 'healthy', opensearch: 'not_applicable' },
          } as never,
        ],
      }),
    );

    const table = el().querySelector('[data-testid="updates-instances-table"]');

    expect(table?.textContent).toContain('Agent controller');
    expect(table?.textContent).toContain('Worker');
    expect(table?.textContent).not.toContain('8f3a2c1e');
    expect(fixture.componentInstance.updateTableState('update_available').label).toBe('Update available');
  });

  it('shows whether each service can be reached, and names a manager after its workspace', async () => {
    await setup(
      fullState({
        instances: [
          {
            instanceId: 'm1',
            serviceName: 'agent-manager',
            role: 'all',
            label: 'Website',
            hostname: 'node-2',
            installedVersion: '1.1.0',
            state: 'unreachable',
            updateState: 'up_to_date',
            lastHeartbeatAt: '2026-10-01T10:00:00.000Z',
            dependencies: {},
          } as never,
        ],
      }),
    );

    const table = el().querySelector('[data-testid="updates-instances-table"]');

    expect(table?.textContent).toContain('Agent manager (Website)');
    expect(table?.innerHTML).toContain('Not reachable');
  });

  it('hides generated container hostnames (D11) and keeps real host names', async () => {
    await setup(fullState({ latestVersion: '1.2.0' }));
    expect(fpcIsContainerHostname('ba6e3edfade7')).toBe(true);
    expect(fpcIsContainerHostname('node-1')).toBe(false);
    expect(fixture.componentInstance.hostLabel('ba6e3edfade7')).toBe('—');
    expect(fixture.componentInstance.hostLabel('node-1')).toBe('node-1');
  });

  it('shows the changelog in its own tab with readable categories', async () => {
    await setup(
      fullState({
        scopedChangelog: { product: [{ text: 'New dashboard', scope: 'product', category: 'feat' }], shared: [] },
      }),
    );

    fixture.componentInstance.onMobilePanelTabChange('product');
    fixture.detectChanges();

    const table = el().querySelector('[data-testid="updates-changelog-product-table"]');

    expect(table?.textContent).toContain('New dashboard');
    expect(fixture.componentInstance.changelogCategoryState('feat').label).toBe('Features');
  });
  it('maps emoji-prefixed release-note sections to their category ("⚠ Breaking Changes")', () => {
    const state = fixture.componentInstance.changelogCategoryState('⚠ Breaking Changes');

    expect(state.tone).toBe('danger');
    expect(state.icon).toBe('exclamation-octagon');
  });

  it('toasts a failed "Check now" and clears it from the page error', async () => {
    await setup(fullState());

    actions$.next(triggerAdminUpdateCheckFailure({ error: 'GitHub unreachable' }));

    expect(notify.error).toHaveBeenCalledWith('GitHub unreachable');
    expect(facade['clearError']).toHaveBeenCalled();
  });
});
