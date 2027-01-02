import { ChangeDetectionStrategy, Component, inject, input, LOCALE_ID } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import type { BackupPlanForm } from '../../types/backup-forms.types';
import { weekdayNames } from '../../utils/backup-format.utils';

/** When a plan makes backups. The fields write into the form of the dialog. */
@Component({
  selector: 'decabill-backup-plan-schedule',
  imports: [FormsModule, FpcFormControlComponent, FpcFormFieldComponent, FpcItemCardComponent],
  templateUrl: './backup-plan-schedule.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupPlanScheduleComponent {
  readonly form = input.required<BackupPlanForm>();

  readonly t = {
    schedule: $localize`:@@backup-manager-schedule:Schedule`,
    frequency: $localize`:@@backup-manager-frequency:Frequency`,
    hourly: $localize`:@@backup-manager-hourly:Every few hours`,
    daily: $localize`:@@backup-manager-daily:Daily`,
    weekly: $localize`:@@backup-manager-weekly:Weekly`,
    monthly: $localize`:@@backup-manager-monthly:Monthly`,
    everyHours: $localize`:@@backup-manager-everyHours:Hours between backups`,
    time: $localize`:@@backup-manager-time:Time`,
    weekday: $localize`:@@backup-manager-weekday:Weekday`,
    dayOfMonth: $localize`:@@backup-manager-dayOfMonth:Day of the month`,
    timezone: $localize`:@@backup-manager-timezone:Time zone`,
  };
  readonly weekdays = weekdayNames(inject(LOCALE_ID));
  readonly hourSteps = [1, 2, 3, 4, 6, 8, 12];
}
