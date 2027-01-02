import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcPageHeaderComponent,
  FpcSectionContainerComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';

import { ConfirmPackageDialogComponent } from '../../components/confirm-package-dialog/confirm-package-dialog.component';
import { PackageListComponent } from '../../components/package-list/package-list.component';
import { PackagesFacade } from '../../state/packages/packages.facade';

@Component({
  selector: 'shared-packages-page',
  imports: [
    ConfirmPackageDialogComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcPageHeaderComponent,
    FpcSectionContainerComponent,
    FpcSpinnerComponent,
    PackageListComponent,
  ],
  templateUrl: './packages-page.component.html',
  styleUrl: './packages-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PackagesPageComponent {
  protected readonly facade = inject(PackagesFacade);

  protected readonly title = $localize`:@@packages-title:Packages`;
  protected readonly reloadTitle = $localize`:@@packages-reload:Reload`;
  protected readonly selectedChecksum = signal<string | null>(null);
  /** Nothing as soon as the package is confirmed, so the dialog closes. */
  protected readonly selected = computed(
    () =>
      this.facade
        .packages()
        ?.find(({ checksum, needsConfirmation }) => needsConfirmation && checksum === this.selectedChecksum()) ?? null,
  );

  constructor() {
    this.facade.loadPackages();
  }
}
