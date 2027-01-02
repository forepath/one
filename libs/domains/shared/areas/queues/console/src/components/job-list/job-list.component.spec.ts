import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FpcDataTableComponent } from '@forepath/shared/frontend/ui-components';

import { createTestJob, provideMatchMedia } from '../../testing/queues.testing';

import { JobListComponent } from './job-list.component';

describe('JobListComponent', () => {
  const create = (jobs = [createTestJob()]) => {
    provideMatchMedia();
    const fixture = TestBed.createComponent(JobListComponent);

    fixture.componentRef.setInput('jobs', jobs);
    fixture.componentRef.setInput('total', jobs.length);
    fixture.detectChanges();

    return {
      fixture,
      text: (fixture.nativeElement as HTMLElement).textContent,
      table: fixture.debugElement.query(By.directive(FpcDataTableComponent)).componentInstance as FpcDataTableComponent,
    };
  };

  it('shows what a job was for, its attempts, its duration and its error', () => {
    const { text } = create();

    for (const part of ['dunning', 'invoice-7', '3 / 3', '2 sec', 'The bank did not answer']) {
      expect(text).toContain(part);
    }
  });

  it('only offers to retry a failed job', () => {
    const { fixture, table } = create();
    const actions = (job = createTestJob()) =>
      table
        .rowMenu()?.(job)
        .map(({ id }) => id);
    const opened = jest.fn();
    const retried = jest.fn();

    fixture.componentInstance.opened.subscribe(opened);
    fixture.componentInstance.retried.subscribe(retried);
    table.rowAction.emit({ row: createTestJob(), item: { id: 'retry', label: '' } });
    table.rowAction.emit({ row: createTestJob(), item: { id: 'open', label: '' } });

    expect(actions()).toEqual(['open', 'retry']);
    expect(actions(createTestJob({ state: 'completed' }))).toEqual(['open']);
    expect(retried).toHaveBeenCalledTimes(1);
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('says so if there are none', () => {
    expect(create([]).text).toContain('This queue has no jobs');
  });
});
