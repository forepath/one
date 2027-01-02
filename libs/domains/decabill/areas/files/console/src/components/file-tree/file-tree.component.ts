import { ChangeDetectionStrategy, Component, inject, linkedSignal } from '@angular/core';
import type { AdminFileManagerEntry } from '@decabill/files-api';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
  FpcSpinnerComponent,
  FpcTooltipComponent,
} from '@forepath/shared/frontend/ui-components';

import { FileExplorerFacade } from '../../state/file-explorer/file-explorer.facade';
import { describeHashes, describeSignature } from '../../utils/file-details.utils';

/** The folders and files of the chosen tenant. */
@Component({
  selector: 'decabill-file-tree',
  imports: [
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcSpinnerComponent,
    FpcTooltipComponent,
  ],
  templateUrl: './file-tree.component.html',
  styleUrl: './file-tree.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex-grow-1 overflow-auto min-h-0 d-flex flex-column' },
})
export class FileTreeComponent {
  protected readonly facade = inject(FileExplorerFacade);

  protected readonly downloadLabel = $localize`:@@files-download:Download`;
  /** Stays when the folders load again, but not when another tenant is shown. */
  protected readonly selectedPath = linkedSignal<string, string | null>({
    source: () => `${this.facade.view()}|${this.facade.viewTenantId()}`,
    computation: () => null,
  });
  protected readonly describeHashes = describeHashes;
  protected readonly describeSignature = describeSignature;

  /** Selects an entry, and opens or closes it if it is a folder. */
  protected open({ path, type }: AdminFileManagerEntry): void {
    this.selectedPath.set(path);

    if (type === 'directory') this.facade.toggleFolder(path);
  }

  protected download(entry: AdminFileManagerEntry): void {
    this.selectedPath.set(entry.path);
    this.facade.download(entry);
  }
}
