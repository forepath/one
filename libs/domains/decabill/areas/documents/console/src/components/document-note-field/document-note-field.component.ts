import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DOCUMENT_NOTE_MAX_LENGTH } from '@decabill/documents-api';
import { FpcFormControlComponent, FpcFormFieldComponent } from '@forepath/shared/frontend/ui-components';

/**
 * Optional free-text document note for invoice, credit note and offer forms. The note is printed on the PDF and
 * embedded in the e-invoice XML (EN 16931 invoice note, BT-22).
 */
@Component({
  selector: 'framework-document-note-field',
  standalone: true,
  imports: [FormsModule, FpcFormFieldComponent, FpcFormControlComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './document-note-field.component.html',
})
export class DocumentNoteFieldComponent {
  readonly value = model('');
  /** Control id (unique per page). */
  readonly controlId = input('documentNote');
  readonly label = input($localize`:@@documents-note-label:Note (optional)`);
  readonly hint = input($localize`:@@documents-note-hint:Printed on the document and embedded in its e-invoice data.`);
  readonly disabled = input(false);
  readonly rows = input(3);

  readonly maxLength = DOCUMENT_NOTE_MAX_LENGTH;
}
