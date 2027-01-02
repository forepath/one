import { ChangeDetectionStrategy, Component, computed, effect, inject, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { scanPathsErrorLabel } from '../../labels/antivirus.labels';
import { AntivirusFacade } from '../../state/antivirus/antivirus.facade';
import type { AntivirusScanTarget } from '../../types/antivirus.types';
import { parseScanPaths } from '../../utils/antivirus-tab.utils';

/** Starts a scan of the whole system or of some folders. */
@Component({
  selector: 'decabill-antivirus-scan-dialog',
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './antivirus-scan-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AntivirusScanDialogComponent {
  private readonly facade = inject(AntivirusFacade);

  readonly open = model(false);

  protected readonly target = signal<AntivirusScanTarget>('full');
  protected readonly pathsText = signal('');
  private readonly paths = computed(() => parseScanPaths(this.pathsText()));
  protected readonly pathsError = computed(() => scanPathsErrorLabel(this.paths().error));
  protected readonly isValid = computed(
    () => this.target() === 'full' || (this.paths().error === null && this.paths().paths.length > 0),
  );

  constructor() {
    // Every opening starts with the default choice.
    effect(() => {
      if (!this.open()) return;

      this.target.set('full');
      this.pathsText.set('');
    });
  }

  protected start(): void {
    if (!this.isValid()) return;

    this.open.set(false);
    this.facade.run(
      {
        kind: 'startScan',
        input: this.target() === 'full' ? { target: 'full' } : { target: 'paths', paths: this.paths().paths },
      },
      'scan',
    );
  }
}
