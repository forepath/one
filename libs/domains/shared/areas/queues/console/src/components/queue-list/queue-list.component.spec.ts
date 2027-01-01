import { TestBed } from '@angular/core/testing';

import { createTestQueue, provideMatchMedia } from '../../testing/queues.testing';

import { QueueListComponent } from './queue-list.component';

describe('QueueListComponent', () => {
  const create = (queues = [createTestQueue()]) => {
    provideMatchMedia();
    const fixture = TestBed.createComponent(QueueListComponent);

    fixture.componentRef.setInput('queues', queues);
    fixture.componentRef.setInput('link', ({ name }: { name: string }) => `/queues/${name}`);
    fixture.detectChanges();

    return fixture.nativeElement as HTMLElement;
  };

  it('shows each queue with its counts, the longest wait and a link to its jobs', () => {
    const element = create([
      createTestQueue({ oldestWaitingSince: new Date(Date.now() - 300_000).toISOString(), workers: 3 }),
    ]);

    expect(element.textContent).toContain('billing');
    expect(element.textContent).toContain('5 min');
    expect(element.querySelector('a[href="/queues/billing"]')).not.toBeNull();
  });

  it('warns about a queue without a worker', () => {
    expect(create([createTestQueue({ workers: 0 })]).innerHTML).toContain('No running worker');
  });

  it('says so if there are none', () => {
    expect(create([]).textContent).toContain('There are no queues');
  });
});
