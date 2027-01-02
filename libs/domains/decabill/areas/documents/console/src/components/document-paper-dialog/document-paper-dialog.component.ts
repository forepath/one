import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import type { AdminDocumentDetail, AdminDocumentParty, DocumentSigningField } from '@decabill/documents-api';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import type { PaperSignatureCapture } from '../../types/paper-signature.types';
import { PaperSignatureCaptureComponent } from '../paper-signature-capture/paper-signature-capture.component';

/** Staff upload the scan of a party that signed on paper. */
@Component({
  selector: 'framework-document-paper-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    PaperSignatureCaptureComponent,
  ],
  templateUrl: './document-paper-dialog.component.html',
})
export class DocumentPaperDialogComponent {
  readonly open = model.required<boolean>();
  /** Who signed. */
  readonly party = input.required<AdminDocumentParty | null>();
  readonly documentFields = input.required<AdminDocumentDetail['fields']>();
  readonly error = input<string | null>(null);
  readonly submitting = input(false);
  readonly submitted = output<PaperSignatureCapture>();

  readonly capture = signal<PaperSignatureCapture | null>(null);
  readonly fields = computed<DocumentSigningField[]>(() => {
    const party = this.party();

    return this.documentFields().map((field) => ({
      key: field.fieldKey,
      type: field.type,
      roleKey: field.roleKey,
      required: field.required,
      areas: field.areas,
      value: null,
      own: !!party && field.roleKey === party.roleKey,
    }));
  });

  readonly title = $localize`:@@documents-admin-uploadPaper:Upload paper signature`;

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.capture.set(null));
    });
  }

  submit(): void {
    const capture = this.capture();

    if (capture) this.submitted.emit(capture);
  }
}
