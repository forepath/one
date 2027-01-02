import { TestBed } from '@angular/core/testing';

import type { BackupFrequency } from '../../types/backup-manager.types';
import { planForm } from '../../utils/backup-plan-form.utils';

import { BackupPlanScheduleComponent } from './backup-plan-schedule.component';

describe('BackupPlanScheduleComponent', () => {
  it.each<[BackupFrequency, string[]]>([
    ['hourly', ['backupPlanHours']],
    ['daily', []],
    ['weekly', ['backupPlanWeekday']],
    ['monthly', ['backupPlanDay']],
  ])('asks for what a %s backup needs', (frequency, ids) => {
    const fixture = TestBed.createComponent(BackupPlanScheduleComponent);

    fixture.componentRef.setInput('form', { ...planForm(null), frequency });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect([...element.querySelectorAll('input, select')].map(({ id }) => id)).toEqual([
      'backupPlanFrequency',
      ...ids,
      'backupPlanTime',
      'backupPlanTimezone',
    ]);
  });

  it('writes into the form of the dialog', () => {
    const fixture = TestBed.createComponent(BackupPlanScheduleComponent);
    const form = planForm(null);

    fixture.componentRef.setInput('form', form);
    fixture.detectChanges();

    const time = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#backupPlanTime')!;

    time.value = '04:30';
    time.dispatchEvent(new Event('input'));
    expect(form.time).toBe('04:30');
  });
});
