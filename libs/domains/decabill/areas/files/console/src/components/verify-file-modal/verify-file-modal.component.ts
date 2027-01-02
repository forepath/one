import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';
import { showModal } from '@forepath/shared/frontend/util-modal-flow';

import { describeVerifyVerdict, VERIFY_VERDICT_VARIANTS } from '../../labels/verify-verdict.labels';
import { FileExplorerFacade } from '../../state/file-explorer/file-explorer.facade';

/** Compares a file from the computer with the registered ones. */
@Component({
  selector: 'decabill-verify-file-modal',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcSpinnerComponent,
  ],
  templateUrl: './verify-file-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VerifyFileModalComponent {
  protected readonly facade = inject(FileExplorerFacade);

  protected readonly title = $localize`:@@files-verifyModalTitle:Verify authenticity`;
  protected readonly isOpen = signal(false);
  protected readonly file = signal<File | null>(null);
  /** A new number brings a new, empty file field. */
  protected readonly inputKey = signal(0);
  protected readonly variants = VERIFY_VERDICT_VARIANTS;
  protected readonly describeVerdict = describeVerifyVerdict;

  constructor() {
    effect(() => {
      if (!this.facade.verifyResult()) return;

      this.file.set(null);
      this.inputKey.update((key) => key + 1);
    });
  }

  show(): void {
    this.reset();
    showModal(this.isOpen);
  }

  protected reset(): void {
    this.file.set(null);
    this.facade.clearVerifyResult();
  }

  protected select(files: FileList | null): void {
    this.file.set(files?.[0] ?? null);
    this.facade.clearVerifyResult();
  }

  protected verify(): void {
    const file = this.file();

    if (file) this.facade.verifyFile(file);
  }
}
