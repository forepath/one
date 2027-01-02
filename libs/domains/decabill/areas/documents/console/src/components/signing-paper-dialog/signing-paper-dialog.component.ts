import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import type { DocumentSigningField } from '@decabill/documents-api';
import {
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import type { PaperSignatureCapture } from '../../types/paper-signature.types';
import { PaperSignatureCaptureComponent } from '../paper-signature-capture/paper-signature-capture.component';

/** Signing on paper: download, print, sign by hand, upload the scan and crop the signature. */
@Component({
  selector: 'framework-signing-paper-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    PaperSignatureCaptureComponent,
  ],
  templateUrl: './signing-paper-dialog.component.html',
})
export class SigningPaperDialogComponent {
  readonly open = model.required<boolean>();
  readonly consent = model.required<boolean>();
  readonly capture = model.required<PaperSignatureCapture | null>();
  readonly fields = input.required<DocumentSigningField[]>();
  /** Whether the document can be downloaded already. */
  readonly hasContent = input(false);
  readonly disabled = input(false);
  readonly canSubmit = input(false);
  readonly download = output<void>();
  readonly submitted = output<void>();

  readonly title = $localize`:@@documents-signing-paperTitle:Sign on paper`;
}
