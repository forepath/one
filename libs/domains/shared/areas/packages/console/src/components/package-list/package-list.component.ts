import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import type { InstalledPackage } from '@forepath/packages-api';
import {
  FpcBadgeComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  FpcTableCellDirective,
  type FpcTableColumn,
  type FpcTableState,
} from '@forepath/shared/frontend/ui-components';

import { PACKAGE_PAGE_PROBLEMS } from '../../constants/packages.tokens';
import { packageSignatureLabel, packageStateLabel } from '../../labels/package.labels';

@Component({
  selector: 'shared-package-list',
  imports: [FpcBadgeComponent, FpcDataTableComponent, FpcEmptyStateComponent, FpcTableCellDirective],
  templateUrl: './package-list.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PackageListComponent {
  readonly packages = input.required<readonly InstalledPackage[]>();
  /** The package that the administrator wants to look at and confirm. */
  readonly confirmRequested = output<InstalledPackage>();

  private readonly pageProblems = inject(PACKAGE_PAGE_PROBLEMS);

  protected readonly title = $localize`:@@packages-title:Packages`;
  protected readonly searchPlaceholder = $localize`:@@packages-search:Search packages`;
  protected readonly signatureOf = packageSignatureLabel;
  protected readonly columns: FpcTableColumn<InstalledPackage>[] = [
    { id: 'state', label: $localize`:@@packages-colState:State`, type: 'state', state: (entry) => this.stateOf(entry) },
    {
      id: 'name',
      label: $localize`:@@packages-colName:Package`,
      value: ({ displayName }) => displayName,
      required: true,
      priority: 1,
    },
    { id: 'version', label: $localize`:@@packages-colVersion:Version`, value: ({ version }) => version, priority: 2 },
    {
      id: 'publisher',
      label: $localize`:@@packages-colPublisher:Publisher`,
      value: ({ publisher }) => publisher,
      priority: 3,
    },
    {
      id: 'signature',
      label: $localize`:@@packages-colSignature:Signature`,
      value: packageSignatureLabel,
      priority: 1,
    },
    {
      id: 'id',
      label: $localize`:@@packages-colId:Package name`,
      value: ({ name }) => name,
      mono: true,
      priority: 3,
    },
  ];

  protected readonly rowId = ({ name, checksum }: InstalledPackage): string => `${name} ${checksum}`;

  protected readonly rowMenu = ({ needsConfirmation }: InstalledPackage): FpcMenuItem[] =>
    needsConfirmation ? [{ id: 'confirm', label: $localize`:@@packages-confirm:Confirm`, icon: 'shield-check' }] : [];

  private stateOf(entry: InstalledPackage): FpcTableState {
    return packageStateLabel(entry, this.pageProblems.get(entry.key ?? ''));
  }
}
