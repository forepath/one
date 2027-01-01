import { TestBed } from '@angular/core/testing';
import type { QueueJobDetails } from '@forepath/queues-api';

import { createTestJobDetails, provideMatchMedia } from '../../testing/queues.testing';

import { JobDetailsModalComponent } from './job-details-modal.component';

describe('JobDetailsModalComponent', () => {
  const create = (job: QueueJobDetails | null) => {
    provideMatchMedia();
    const fixture = TestBed.createComponent(JobDetailsModalComponent);

    fixture.componentRef.setInput('job', job);
    fixture.detectChanges();

    return fixture;
  };
  const find = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  afterEach(() => TestBed.resetTestingModule());

  it('shows the error and who has started the job by hand', () => {
    create(createTestJobDetails({ notes: ['Retried by Jane'] }));

    expect(find('queue-job-error')?.textContent).toContain('The bank did not answer');
    expect(find('queue-job-notes')?.textContent).toContain('Retried by Jane');
  });

  it('retries a failed job', () => {
    const fixture = create(createTestJobDetails());
    const retried = jest.fn();

    fixture.componentInstance.retried.subscribe(retried);
    (find('queue-job-retry')?.querySelector('button') ?? find('queue-job-retry'))?.click();

    expect(retried).toHaveBeenCalledWith(expect.objectContaining({ id: 'dunning.1' }));
  });

  it('offers nothing for other jobs, and is closed without one', () => {
    create(createTestJobDetails({ state: 'completed', error: null }));
    expect(find('queue-job-retry')).toBeNull();
    expect(find('queue-job-error')).toBeNull();

    TestBed.resetTestingModule();
    create(null);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
