import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';

import { ANTIVIRUS_WEEKDAYS, scanPathsErrorLabel } from '../../labels/antivirus.labels';
import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import { isTimeOfDay, parseScanPaths } from '../../utils/antivirus-tab.utils';
import { AntivirusTabStore } from '../antivirus-tab/antivirus-tab.store';

/** When the server scans on its own, and what. */
@Component({
  selector: 'decabill-antivirus-schedule',
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
  ],
  templateUrl: './antivirus-schedule.component.html',
  styleUrl: './antivirus-schedule.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AntivirusScheduleComponent {
  private readonly facade = inject(AntivirusFacade);

  protected readonly form = inject(AntivirusTabStore);
  protected readonly weekdays = ANTIVIRUS_WEEKDAYS;
  protected readonly pendingKey = toSignal(this.facade.pendingKey$, { initialValue: null });

  private readonly paths = computed(() =>
    this.form.scheduleTarget() === 'paths'
      ? parseScanPaths(this.form.schedulePaths())
      : { paths: [] as string[], error: null },
  );
  protected readonly pathsError = computed(() => scanPathsErrorLabel(this.paths().error));
  protected readonly isValid = computed(() => {
    if (!isTimeOfDay(this.form.scheduleTime())) return false;

    if (this.form.scheduleTarget() === 'full' || this.form.scheduleFrequency() === 'off') return true;

    return this.paths().error === null && this.paths().paths.length > 0;
  });

  protected save(): void {
    if (!this.isValid()) return;

    this.facade.run(
      {
        kind: 'schedule',
        input: {
          frequency: this.form.scheduleFrequency(),
          time: this.form.scheduleTime(),
          weekday: Number(this.form.scheduleWeekday()),
          paths: this.paths().paths,
        },
      },
      'schedule',
    );
  }
}
