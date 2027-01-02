import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { InstalledPackage } from '@forepath/packages-api';
import { FpcAlertComponent, FpcConfirmDialogComponent } from '@forepath/shared/frontend/ui-components';

import { packageSignatureLabel } from '../../labels/package.labels';

/** Says what a yes means before foreign code may run inside the application. */
@Component({
  selector: 'shared-confirm-package-dialog',
  imports: [FpcAlertComponent, FpcConfirmDialogComponent],
  templateUrl: './confirm-package-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmPackageDialogComponent {
  readonly selected = input.required<InstalledPackage | null>();
  readonly isBusy = input(false);
  /** Checksum of the files that were shown. */
  readonly confirmed = output<string>();
  readonly closed = output<void>();

  protected readonly title = $localize`:@@packages-confirmTitle:Allow this package?`;
  protected readonly confirmLabel = $localize`:@@packages-allow:Allow package`;
  protected readonly signatureOf = packageSignatureLabel;

  protected confirm(): void {
    const checksum = this.selected()?.checksum;

    if (checksum) this.confirmed.emit(checksum);
  }
}
