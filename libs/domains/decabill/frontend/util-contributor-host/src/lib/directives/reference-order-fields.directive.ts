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

import { REFERENCE_ORDER_FIELDS } from '../constants/profile-fields.tokens';

/**
 * The references of a customer with the signed order as a file:
 * `<ng-container decabillReferenceOrderFields prefix="accept" [(value)]="references" [(file)]="order" />`.
 */
@Directive({ selector: 'ng-container[decabillReferenceOrderFields]' })
export class ReferenceOrderFieldsDirective<Form, Scope> implements OnInit {
  private readonly component = inject(REFERENCE_ORDER_FIELDS);
  private readonly container = inject(ViewContainerRef);

  /** Start of the ids of the fields. */
  readonly prefix = input.required<string>();
  readonly disabled = input(false);
  readonly requireOrderReference = input(false);
  /** Whose references are offered again. Without it there are no suggestions. */
  readonly suggestionScope = input<Scope | null>(null);
  readonly value = model.required<Form>();
  readonly file = model<File | null>(null);

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [
        inputBinding('prefix', this.prefix),
        inputBinding('disabled', this.disabled),
        inputBinding('requireOrderReference', this.requireOrderReference),
        inputBinding('suggestionScope', this.suggestionScope),
        twoWayBinding('value', this.value),
        twoWayBinding('file', this.file),
      ],
    });
  }
}
