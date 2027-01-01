import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { BehaviorSubject, Subject } from 'rxjs';

import { JobListComponent } from '../../components/job-list/job-list.component';
import { QueuesFacade } from '../../state/queues/queues.facade';
import { createTestJob, provideMatchMedia } from '../../testing/queues.testing';

import { QueueJobsPageComponent } from './queue-jobs-page.component';

describe('QueueJobsPageComponent', () => {
  const live = new Subject<void>();
  const watch = jest.fn(() => live);
  const create = (isIncomplete = false) => {
    provideMatchMedia();
    const params = new BehaviorSubject(convertToParamMap({ queue: 'billing' }));
    const facade = {
      jobs: signal({ items: [createTestJob()], total: 120, isIncomplete }),
      job: signal(null),
      error: signal(null),
      isLoadingJobs: signal(false),
      isStarting: signal(false),
      loadJobs: jest.fn(),
      openJob: jest.fn(),
      closeJob: jest.fn(),
      retryJob: jest.fn(),
    };

    TestBed.configureTestingModule({
      imports: [QueueJobsPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        { provide: QueuesFacade, useValue: facade },
        { provide: LiveConnection, useValue: { watch } },
      ],
    });
    const fixture = TestBed.createComponent(QueueJobsPageComponent);

    fixture.detectChanges();

    return {
      fixture,
      facade,
      params,
      list: fixture.debugElement.query(By.directive(JobListComponent)).componentInstance as JobListComponent,
      element: fixture.nativeElement as HTMLElement,
    };
  };

  it('loads the jobs of the queue in the address, and again when they change', () => {
    const { facade } = create();
    const query = { queue: 'billing', state: null, name: '', limit: 50, offset: 0 };

    expect(watch).toHaveBeenCalledWith({ area: 'queues', id: 'billing' });
    live.next();
    expect(facade.loadJobs.mock.calls).toEqual([[query], [query]]);
  });

  it('loads another page, and starts at the first one again with another filter', () => {
    const { fixture, facade, list } = create();

    list.page.set(3);
    fixture.detectChanges();
    expect(facade.loadJobs).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 100 }));

    list.state.set('failed');
    fixture.detectChanges();
    expect(facade.loadJobs).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 0, state: 'failed' }));
  });

  it('opens and retries a job of this queue', () => {
    const { facade, list } = create();

    list.opened.emit(createTestJob());
    list.retried.emit(createTestJob());

    expect(facade.openJob).toHaveBeenCalledWith('billing', 'dunning.1');
    expect(facade.retryJob).toHaveBeenCalledWith('billing', 'dunning.1');
  });

  it('says so when the search could not look at all jobs', () => {
    expect(create().element.querySelector('[data-testid="queue-jobs-incomplete"]')).toBeNull();

    TestBed.resetTestingModule();
    expect(create(true).element.querySelector('[data-testid="queue-jobs-incomplete"]')).not.toBeNull();
  });
});
