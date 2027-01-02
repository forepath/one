import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { Subject } from 'rxjs';

import { QueuesFacade } from '../../state/queues/queues.facade';
import {
  createTestOverview,
  createTestQueue,
  createTestSchedule,
  provideMatchMedia,
} from '../../testing/queues.testing';
import { findProblems } from '../../utils/queue-problems.utils';

import { QueuesPageComponent } from './queues-page.component';

describe('QueuesPageComponent', () => {
  const live = new Subject<void>();
  const create = (overview: ReturnType<typeof createTestOverview> | null, error: string | null = null) => {
    provideMatchMedia();
    const facade = {
      overview: signal(overview),
      problems: signal(findProblems(overview)),
      schedules: signal([createTestSchedule()]),
      error: signal(error),
      isStarting: signal(false),
      loadOverview: jest.fn(),
      loadSchedules: jest.fn(),
      runSchedule: jest.fn(),
    };

    TestBed.configureTestingModule({
      imports: [QueuesPageComponent],
      providers: [
        provideRouter([]),
        { provide: QueuesFacade, useValue: facade },
        { provide: LiveConnection, useValue: { watch: () => live } },
      ],
    });
    const fixture = TestBed.createComponent(QueuesPageComponent);

    fixture.detectChanges();

    return { fixture, facade, element: fixture.nativeElement as HTMLElement };
  };
  const find = (element: HTMLElement, id: string) => element.querySelector(`[data-testid="${id}"]`);

  it('loads, and loads again when something has changed', () => {
    const { facade } = create(createTestOverview());

    live.next();

    expect(facade.loadOverview).toHaveBeenCalledTimes(2);
    expect(facade.loadSchedules).toHaveBeenCalledTimes(2);
  });

  it('warns when jobs wait without anyone working on them', () => {
    const healthy = create(createTestOverview()).element;

    expect(find(healthy, 'queues-no-scheduler')).toBeNull();
    expect(find(healthy, 'queues-no-worker')).toBeNull();

    TestBed.resetTestingModule();
    const { element } = create(
      createTestOverview({ isSchedulerRunning: false, queues: [createTestQueue({ name: 'emails', workers: 0 })] }),
    );

    expect(find(element, 'queues-no-scheduler')).not.toBeNull();
    expect(find(element, 'queues-no-worker')?.textContent).toContain('emails');
  });

  it('has a tab for queues, schedules and services', () => {
    const { fixture, element } = create(createTestOverview());
    const tabs = Array.from(element.querySelectorAll<HTMLElement>('[role="tab"]'));
    const open = (index: number) => {
      tabs[index].click();
      fixture.detectChanges();
    };

    expect(find(element, 'queues-table')).not.toBeNull();
    open(1);
    expect(find(element, 'queue-schedules-table')).not.toBeNull();
    open(2);
    expect(find(element, 'queue-services-table')).not.toBeNull();
  });

  it('opens the jobs of a queue', () => {
    const { element } = create(createTestOverview());
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    element.querySelector<HTMLElement>('a[href$="/billing"]')?.click();

    expect(navigate).toHaveBeenCalledWith('/billing');
  });

  it('shows why nothing could be loaded instead of loading forever', () => {
    const { element } = create(null, 'Not allowed');

    expect(element.textContent).toContain('Not allowed');
    expect(element.querySelector('fpc-spinner')).toBeNull();
    expect(element.querySelector('fpc-tab-group')).toBeNull();
  });
});
