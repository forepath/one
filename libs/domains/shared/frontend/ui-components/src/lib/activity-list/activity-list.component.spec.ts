import { TestBed } from '@angular/core/testing';

import { FpcActivityListComponent } from './activity-list.component';

describe('FpcActivityListComponent', () => {
  it('shows action, time and person', () => {
    const fixture = TestBed.createComponent(FpcActivityListComponent);
    const inputs = {
      entries: [
        { id: '1', at: '2026-10-29T10:05:00Z', label: 'Created', tone: 'success', actor: 'anna@example.com' },
        { id: '2', at: '2026-10-30T10:05:00Z', label: 'Deleted', tone: 'danger' },
      ],
      title: 'Activity',
      actionLabel: 'Action',
      timeLabel: 'Time',
      actorLabel: 'Actor',
    };

    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    for (const part of [
      'Activity',
      'Action',
      'Time',
      'Actor',
      'Created',
      'Deleted',
      'anna@example.com',
      'Oct 29, 2026',
    ])
      expect(text).toContain(part);
  });
});
