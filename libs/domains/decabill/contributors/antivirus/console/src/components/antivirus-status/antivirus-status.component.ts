import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, LOCALE_ID } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  fpcFormatDateTime,
  FpcKeyValueDirective,
  type FpcKeyValueItem,
  FpcKeyValueListComponent,
  FpcListComponent,
  FpcListItemComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';

import { scannerLabel, signatureStateLabel, updaterLabel } from '../../labels/antivirus.labels';
import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import type { AntivirusSettingsInput } from '../../types/antivirus.types';
import { formatBytes, parseChecksPerDay, signatureState } from '../../utils/antivirus-tab.utils';
import { AntivirusTabStore } from '../antivirus-tab/antivirus-tab.store';

/** State of ClamAV, its signature databases and the settings of the scanner. */
@Component({
  selector: 'decabill-antivirus-status',
  imports: [
    DecimalPipe,
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcKeyValueDirective,
    FpcKeyValueListComponent,
    FpcListComponent,
    FpcListItemComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
  ],
  templateUrl: './antivirus-status.component.html',
  styleUrl: './antivirus-status.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AntivirusStatusComponent {
  private readonly facade = inject(AntivirusFacade);
  private readonly locale = inject(LOCALE_ID);
  private readonly overview = toSignal(this.facade.overview$, { initialValue: null });

  protected readonly form = inject(AntivirusTabStore);
  protected readonly pendingKey = toSignal(this.facade.pendingKey$, { initialValue: null });

  protected readonly updateSignaturesLabel = $localize`:@@antivirus-updateSignatures:Update signatures`;
  protected readonly memoryHint = $localize`:@@antivirus-memoryHint:The resident scanner keeps about 1.2 GB of signatures in memory: on servers with less than 3 GB, scan on demand.`;
  protected readonly checksError = $localize`:@@antivirus-checksError:Enter a whole number from 1 to 50.`;

  protected readonly status = computed(() => this.overview()?.status ?? null);
  protected readonly signatures = computed(() => signatureStateLabel(signatureState(this.status())));
  protected readonly checksPerDay = computed(() => parseChecksPerDay(this.form.checksPerDay()));
  protected readonly isChecksPerDayValid = computed(() => this.checksPerDay() !== null);

  protected readonly facts = computed<FpcKeyValueItem[]>(() => {
    const status = this.status();

    if (!status) return [];

    return [
      {
        key: 'engine',
        label: $localize`:@@antivirus-factEngine:ClamAV version`,
        value: status.engineVersion ?? '-',
        mono: true,
      },
      { key: 'signatures', label: $localize`:@@antivirus-factSignatures:Signatures`, value: null },
      {
        key: 'updated',
        label: $localize`:@@antivirus-factUpdated:Last signature update`,
        value: fpcFormatDateTime(status.signaturesUpdatedAt, this.locale, '-'),
      },
      {
        key: 'updater',
        label: $localize`:@@antivirus-factUpdater:Automatic updates`,
        value: updaterLabel(status),
      },
      { key: 'scanner', label: $localize`:@@antivirus-factScanner:Scanner`, value: scannerLabel(status) },
      {
        key: 'memory',
        label: $localize`:@@antivirus-factMemory:Server memory`,
        value: formatBytes(status.memoryTotalBytes),
      },
    ];
  });

  protected updateSignatures(): void {
    this.facade.run({ kind: 'updateSignatures' }, 'signatures');
  }

  protected saveSettings(): void {
    const status = this.status();
    const checksPerDay = this.checksPerDay();

    if (!status || checksPerDay === null) return;

    const scannerMode = this.form.scannerMode();
    const input: AntivirusSettingsInput = {
      ...(scannerMode !== status.scannerMode ? { scannerMode } : {}),
      ...(checksPerDay !== undefined && checksPerDay !== status.updater.checksPerDay ? { checksPerDay } : {}),
    };

    if (Object.keys(input).length > 0) this.facade.run({ kind: 'settings', input }, 'settings');
  }
}
