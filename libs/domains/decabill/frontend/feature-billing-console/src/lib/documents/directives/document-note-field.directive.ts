import {
  Directive,
  inject,
  input,
  inputBinding,
  model,
  type OnInit,
  twoWayBinding,
  ViewContainerRef,
} from '@angular/core';
import { DOCUMENT_NOTE_FIELD } from '@forepath/decabill/frontend/util-contributor-host';

/**
 * Field for the note of an invoice or offer:
 * `<ng-container frameworkDocumentNoteField controlId="offerNote" [(value)]="note" />`.
 */
@Directive({ selector: 'ng-container[frameworkDocumentNoteField]' })
export class DocumentNoteFieldDirective implements OnInit {
  private readonly component = inject(DOCUMENT_NOTE_FIELD);
  private readonly container = inject(ViewContainerRef);

  readonly controlId = input.required<string>();
  /** Without one the field names itself. */
  readonly label = input<string>();
  readonly value = model('');

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [
        inputBinding('controlId', this.controlId),
        ...(this.label() === undefined ? [] : [inputBinding('label', this.label)]),
        twoWayBinding('value', this.value),
      ],
    });
  }
}
