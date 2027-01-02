import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcButtonComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcListComponent,
  FpcListItemComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';

import { ANTIVIRUS_LABELS } from '../../labels/antivirus.labels';
import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import type { AntivirusConfirmation } from '../../types/antivirus-tab.types';
import type { AntivirusQuarantineAction, AntivirusQuarantineEntry } from '../../types/antivirus.types';
import { formatBytes } from '../../utils/antivirus-tab.utils';

/** Files that were moved away. They can be restored or deleted. */
@Component({
  selector: 'decabill-antivirus-quarantine',
  imports: [
    FpcButtonComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcListComponent,
    FpcListItemComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
  ],
  templateUrl: './antivirus-quarantine.component.html',
  styleUrl: './antivirus-quarantine.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AntivirusQuarantineComponent {
  private readonly facade = inject(AntivirusFacade);

  readonly confirmationRequested = output<AntivirusConfirmation>();

  protected readonly labels = ANTIVIRUS_LABELS;
  protected readonly formatBytes = formatBytes;
  protected readonly entries = toSignal(this.facade.quarantine$, { initialValue: null });
  protected readonly loading = toSignal(this.facade.loadingQuarantine$, { initialValue: false });
  protected readonly pendingKey = toSignal(this.facade.pendingKey$, { initialValue: null });

  protected askFor({ id, path }: AntivirusQuarantineEntry, action: AntivirusQuarantineAction): void {
    const isRestore = action === 'restore';
    const label = isRestore ? this.labels.restore : this.labels.deleteFile;

    this.confirmationRequested.emit({
      title: label,
      message: isRestore
        ? $localize`:@@antivirus-restoreText:${path}:path: is put back in its original place. Only restore files you are sure are safe.`
        : $localize`:@@antivirus-deleteQuarantinedText:${path}:path: is deleted from the quarantine. This cannot be undone.`,
      confirmLabel: label,
      danger: true,
      run: () => this.facade.run({ kind: 'quarantine', entryId: id, action }, `quarantine:${id}`),
    });
  }
}
