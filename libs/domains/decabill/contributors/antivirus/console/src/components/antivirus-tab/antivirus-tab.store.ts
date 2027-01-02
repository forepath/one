import { effect, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import type {
  AntivirusScannerMode,
  AntivirusScanTarget,
  AntivirusScheduleFrequency,
} from '../../types/antivirus.types';

/** What the person is typing into the settings and schedule forms. It stays while another section is open. */
@Injectable()
export class AntivirusTabStore {
  private readonly facade = inject(AntivirusFacade);
  private readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  private readonly pendingKey = toSignal(this.facade.pendingKey$, { initialValue: null });
  private filledAt: string | null = null;

  readonly scannerMode = signal<AntivirusScannerMode>('on-demand');
  readonly checksPerDay = signal('');

  readonly scheduleFrequency = signal<AntivirusScheduleFrequency>('off');
  readonly scheduleTime = signal('03:00');
  readonly scheduleWeekday = signal('1');
  readonly scheduleTarget = signal<AntivirusScanTarget>('full');
  readonly schedulePaths = signal('');

  constructor() {
    // Once per collected status, and never while a change is being saved.
    effect(() => {
      const status = this.overview()?.status;
      const isSaving = this.pendingKey() !== null;

      if (!status || this.filledAt === status.collectedAt || (this.filledAt !== null && isSaving)) return;

      this.filledAt = status.collectedAt;
      this.scannerMode.set(status.scannerMode ?? (status.daemonRecommended ? 'daemon' : 'on-demand'));
      this.checksPerDay.set(status.updater.checksPerDay != null ? String(status.updater.checksPerDay) : '');
      this.scheduleFrequency.set(status.schedule.frequency);
      this.scheduleTime.set(status.schedule.time);
      this.scheduleWeekday.set(String(status.schedule.weekday));
      this.scheduleTarget.set(status.schedule.paths.length > 0 ? 'paths' : 'full');
      this.schedulePaths.set(status.schedule.paths.join('\n'));
    });
  }
}
