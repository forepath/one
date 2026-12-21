import { TestBed } from '@angular/core/testing';
import {
  ProjectMilestonesFacade,
  ProjectMilestonesService,
  type ProjectMilestoneResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of, throwError } from 'rxjs';

import { ProjectMilestonesPanelComponent } from './project-milestones-panel.component';

const milestone = (id: string, overrides: Partial<ProjectMilestoneResponse> = {}): ProjectMilestoneResponse =>
  ({
    id,
    name: `Milestone ${id}`,
    progressPercent: 50,
    openTicketCount: 1,
    doneTicketCount: 1,
    lockedAt: null,
    ...overrides,
  }) as ProjectMilestoneResponse;

describe('ProjectMilestonesPanelComponent (data table)', () => {
  let service: { lock: jest.Mock; delete: jest.Mock };
  let facade: { load: jest.Mock } & Record<string, unknown>;
  let component: ProjectMilestonesPanelComponent;
  let notify: Record<string, jest.Mock>;
  let saving$: BehaviorSubject<boolean>;
  let mutationError$: BehaviorSubject<string | null>;

  beforeEach(() => {
    service = { lock: jest.fn(), delete: jest.fn() };
    notify = {
      success: jest.fn(),
      error: jest.fn(),
      info: jest.fn(),
      warning: jest.fn(),
      result: jest.fn(),
      notify: jest.fn(),
    };
    saving$ = new BehaviorSubject(false);
    mutationError$ = new BehaviorSubject<string | null>(null);
    facade = {
      milestones$: of([milestone('m1'), milestone('m2'), milestone('m3', { lockedAt: '2026-10-01T00:00:00Z' })]),
      loading$: of(false),
      saving$,
      error$: of(null),
      mutationError$,
      load: jest.fn(),
      lock: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ProjectMilestonesFacade, useValue: facade },
        { provide: ProjectMilestonesService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });
    component = TestBed.runInInjectionContext(() => new ProjectMilestonesPanelComponent());
    component.projectId = 'p1';
    component.isAdmin = true;
  });

  it('shows readable states (locked / in progress / completed / not started)', () => {
    const state = component.columns[0].state!;

    expect(state(milestone('a', { lockedAt: 'x' })).label).toBe('Locked');
    expect(state(milestone('b')).label).toBe('In progress');
    expect(state(milestone('c', { progressPercent: 100 })).label).toBe('Completed');
    expect(state(milestone('d', { progressPercent: 0 })).label).toBe('Not started');
  });

  it('offers row actions only on unlocked milestones for admins', () => {
    expect(component.rowMenu(milestone('a')).map((item) => item.id)).toEqual(['edit', 'lock', 'delete', 'copy-id']);
    expect(component.rowMenu(milestone('b', { lockedAt: 'x' })).map((item) => item.id)).toEqual(['copy-id']);
  });

  it('bulk Lock skips locked milestones and reports per-item results (incl. denied)', async () => {
    service.lock.mockImplementation((_: string, id: string) =>
      id === 'm2' ? throwError(() => ({ status: 403 })) : of(milestone(id)),
    );
    component.selected.set(['m1', 'm2', 'm3']);

    await component.lockSelected();

    expect(service.lock).toHaveBeenCalledTimes(2);
    expect(service.lock).toHaveBeenCalledWith('p1', 'm1');
    expect(notify['result']).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringMatching(/1 done\. 1 not allowed/) }),
    );
    expect(facade.load).toHaveBeenCalledWith('p1');
  });

  it('toasts dialog and row Lock outcomes (failures keep the dialog open)', () => {
    component.ngOnInit();

    component.editModalOpen.set(true);
    saving$.next(true);
    mutationError$.next('Saving failed');
    saving$.next(false);
    expect(notify['error']).toHaveBeenCalledWith('Saving failed');
    expect(component.editModalOpen()).toBe(true);

    saving$.next(true);
    mutationError$.next(null);
    saving$.next(false);
    expect(notify['success']).toHaveBeenLastCalledWith('Milestone saved.');
    expect(component.editModalOpen()).toBe(false);

    component.lockMilestone('m1');
    saving$.next(true);
    saving$.next(false);
    expect(notify['success']).toHaveBeenLastCalledWith('Milestone locked.');
  });
});
