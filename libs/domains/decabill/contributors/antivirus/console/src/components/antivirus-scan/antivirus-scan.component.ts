import { ChangeDetectionStrategy, Component, computed, inject, LOCALE_ID, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  fpcFormatDateTime,
  type FpcKeyValueItem,
  FpcKeyValueListComponent,
  FpcListComponent,
  FpcListItemComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSpinnerComponent,
  type FpcTableState,
} from '@forepath/shared/frontend/ui-components';

import {
  ANTIVIRUS_LABELS,
  findingStateLabel,
  scanKindLabel,
  scanStateLabel,
  scanTargetLabel,
} from '../../labels/antivirus.labels';
import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import type { AntivirusConfirmation } from '../../types/antivirus-tab.types';
import type { AntivirusFinding, AntivirusFindingAction, AntivirusScan } from '../../types/antivirus.types';
import { formatCount } from '../../utils/antivirus-tab.utils';

/** One scan: facts, output while it runs, and the files it found. */
@Component({
  selector: 'decabill-antivirus-scan',
  imports: [
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcKeyValueListComponent,
    FpcListComponent,
    FpcListItemComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSpinnerComponent,
  ],
  templateUrl: './antivirus-scan.component.html',
  styleUrl: './antivirus-scan.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AntivirusScanComponent {
  private readonly facade = inject(AntivirusFacade);
  private readonly locale = inject(LOCALE_ID);

  readonly confirmationRequested = output<AntivirusConfirmation>();

  protected readonly labels = ANTIVIRUS_LABELS;
  protected readonly findingState = findingStateLabel;
  protected readonly noFindingsText = $localize`:@@antivirus-noFindings:No infected files found.`;
  protected readonly findingsPendingText = $localize`:@@antivirus-findingsPending:Findings appear once the scan is finished.`;

  protected readonly scan = toSignal(this.facade.scan$, { initialValue: null });
  protected readonly loading = toSignal(this.facade.loadingScan$, { initialValue: false });
  protected readonly pendingKey = toSignal(this.facade.pendingKey$, { initialValue: null });
  protected readonly state = computed<FpcTableState>(() =>
    scanStateLabel(this.scan() ?? { status: 'running', infectedFiles: 0 }),
  );

  protected readonly facts = computed<FpcKeyValueItem[]>(() => {
    const scan = this.scan();

    if (!scan) return [];

    return [
      { key: 'kind', label: $localize`:@@antivirus-factKind:Trigger`, value: scanKindLabel(scan) },
      { key: 'target', label: $localize`:@@antivirus-factTarget:Target`, value: scanTargetLabel(scan.paths) },
      {
        key: 'startedAt',
        label: $localize`:@@antivirus-factStartedAt:Started`,
        value: fpcFormatDateTime(scan.startedAt, this.locale, '-'),
      },
      {
        key: 'finishedAt',
        label: $localize`:@@antivirus-factFinishedAt:Finished`,
        value: fpcFormatDateTime(scan.finishedAt, this.locale, '-'),
      },
      {
        key: 'scannedFiles',
        label: $localize`:@@antivirus-factScannedFiles:Scanned files`,
        value: formatCount(scan.scannedFiles, this.locale),
        // The resident scanner (clamdscan) prints no file count.
        hint:
          scan.scannedFiles == null && scan.status !== 'running'
            ? $localize`:@@antivirus-scannedFilesUnknown:Not reported by the resident scanner`
            : null,
      },
      {
        key: 'infectedFiles',
        label: $localize`:@@antivirus-factInfectedFiles:Infected files`,
        value: formatCount(scan.infectedFiles, this.locale),
      },
    ];
  });

  protected rejectedRecordsText(count: number): string {
    return $localize`:@@antivirus-rejectedRecords:${count}:count: scanner record(s) could not be read safely (for example a file name with a line break) and are not listed. Check those files on the server directly.`;
  }

  protected cancel({ id }: AntivirusScan): void {
    this.confirmationRequested.emit({
      title: this.labels.cancelScan,
      message: $localize`:@@antivirus-cancelScanText:The scan stops right away; files scanned so far are not reported.`,
      confirmLabel: this.labels.cancelScan,
      danger: true,
      run: () => this.facade.run({ kind: 'cancelScan', scanId: id }, `cancel:${id}`),
    });
  }

  protected askFor(scanId: string, { id, path }: AntivirusFinding, action: AntivirusFindingAction): void {
    const isQuarantine = action === 'quarantine';
    const label = isQuarantine ? this.labels.quarantine : this.labels.deleteFile;

    this.confirmationRequested.emit({
      title: label,
      message: isQuarantine
        ? $localize`:@@antivirus-quarantineText:${path}:path: is moved into the quarantine on the server, where nothing can run it. It can be restored later.`
        : $localize`:@@antivirus-deleteFileText:${path}:path: is deleted from the server. This cannot be undone.`,
      confirmLabel: label,
      danger: !isQuarantine,
      run: () => this.facade.run({ kind: 'finding', scanId, findingId: id, action }, `finding:${id}`),
    });
  }
}
