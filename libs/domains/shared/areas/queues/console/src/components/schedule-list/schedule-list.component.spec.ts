import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FpcDataTableComponent } from '@forepath/shared/frontend/ui-components';

import { createTestSchedule, provideMatchMedia } from '../../testing/queues.testing';

import { ScheduleListComponent } from './schedule-list.component';

describe('ScheduleListComponent', () => {
  const create = (schedules = [createTestSchedule()], isStarting = false) => {
    provideMatchMedia();
    const fixture = TestBed.createComponent(ScheduleListComponent);

    fixture.componentRef.setInput('schedules', schedules);
    fixture.componentRef.setInput('isStarting', isStarting);
    fixture.detectChanges();

    return {
      fixture,
      text: (fixture.nativeElement as HTMLElement).textContent,
      table: fixture.debugElement.query(By.directive(FpcDataTableComponent)).componentInstance as FpcDataTableComponent,
    };
  };

  it('shows an interval or the pattern', () => {
    const { text } = create([
      createTestSchedule(),
      createTestSchedule({ name: 'export', everyMs: null, pattern: '0 0 * * *' }),
    ]);

    expect(text).toContain('1 hr');
    expect(text).toContain('0 0 * * *');
  });

  it('runs a schedule, but not one that is switched off or while another one starts', () => {
    const { fixture, table } = create();
    const started = jest.fn();
    const schedule = createTestSchedule();
    const isDisabled = (of: typeof table, row = schedule) => of.rowMenu()?.(row)[0].disabled;

    fixture.componentInstance.started.subscribe(started);
    table.rowAction.emit({ row: schedule, item: { id: 'run', label: '' } });

    expect(started).toHaveBeenCalledWith(schedule);
    expect(isDisabled(table)).toBe(false);
    expect(isDisabled(table, createTestSchedule({ isEnabled: false }))).toBe(true);
    expect(isDisabled(create([schedule], true).table)).toBe(true);
  });
});
