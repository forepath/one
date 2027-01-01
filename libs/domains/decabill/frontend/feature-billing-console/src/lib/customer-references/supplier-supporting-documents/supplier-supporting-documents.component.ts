import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AdminSupplierInvoicesService,
  REFERENCE_DOCUMENT_ACCEPT,
  type ReferenceDocument,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { DB_DL_DELETE, DB_DL_DOWNLOAD } from '@forepath/decabill/frontend/ui-texts';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcEmptyStateComponent,
} from '@forepath/shared/frontend/ui-components';
import { saveFile } from '@forepath/shared/frontend/util-download';
import type { Observable } from 'rxjs';

import { formatFileSize } from '../../vehicles/vehicles-ui';
import { referencesErrorMessage } from '../customer-references.util';

/** Supporting documents of a supplier invoice (delivery note, our purchase order) next to the invoice document. */
@Component({
  selector: 'framework-supplier-supporting-documents',
  standalone: true,
  imports: [
    FpcEmptyStateComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './supplier-supporting-documents.component.html',
})
export class SupplierSupportingDocumentsComponent {
  readonly invoiceId = input.required<string>();

  private readonly service = inject(AdminSupplierInvoicesService);
  private readonly destroyRef = inject(DestroyRef);

  readonly accept = REFERENCE_DOCUMENT_ACCEPT;
  readonly downloadLabel = DB_DL_DOWNLOAD;
  readonly deleteLabel = DB_DL_DELETE;
  readonly documents = signal<ReferenceDocument[]>([]);
  readonly file = signal<File | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const id = this.invoiceId();

      untracked(() => this.load(id));
    });
  }

  size(bytes: number): string {
    return formatFileSize(bytes);
  }

  upload(): void {
    const file = this.file();

    if (!file) return;

    this.run(this.service.uploadSupportingDocument(this.invoiceId(), file), () => {
      this.file.set(null);
      this.load(this.invoiceId());
    });
  }

  download(document: ReferenceDocument): void {
    this.run(this.service.downloadSupportingDocument(this.invoiceId(), document.id), (blob) =>
      saveFile(blob, document.fileName),
    );
  }

  remove(document: ReferenceDocument): void {
    this.run(this.service.deleteSupportingDocument(this.invoiceId(), document.id), () => this.load(this.invoiceId()));
  }

  private load(id: string): void {
    if (!id) return;

    this.run(this.service.listSupportingDocuments(id), (documents) => this.documents.set(documents));
  }

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    this.busy.set(true);
    this.error.set(null);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.busy.set(false);
        done(result);
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.error.set(referencesErrorMessage(error));
      },
    });
  }
}
