import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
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

import { FileExplorerFacade } from '../../state/file-explorer/file-explorer.facade';
import { isDocumentId } from '../../utils/document-id.utils';

/** Downloads the file whose document id is printed on a document. */
@Component({
  selector: 'decabill-document-id-modal',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcSpinnerComponent,
  ],
  templateUrl: './document-id-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentIdModalComponent {
  protected readonly facade = inject(FileExplorerFacade);

  protected readonly title = $localize`:@@files-searchModalTitle:Find by document ID`;
  protected readonly isOpen = signal(false);
  protected readonly documentId = signal('');
  protected readonly isValid = computed(() => isDocumentId(this.documentId()));

  show(): void {
    this.reset();
    showModal(this.isOpen);
  }

  protected reset(): void {
    this.change('');
  }

  protected change(documentId: string): void {
    this.documentId.set(documentId);
    this.facade.clearDocumentIdLookup();
  }

  protected download(): void {
    this.facade.downloadByDocumentId(this.documentId().trim());
  }
}
