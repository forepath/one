import { Directive, inject, input, inputBinding, type OnInit, ViewContainerRef } from '@angular/core';
import type { DocumentTermsColumns, DocumentTermsFormModel } from '@decabill/documents-api';
import { DOCUMENT_TERMS_FIELDS } from '@forepath/decabill/frontend/util-contributor-host';

/**
 * Fields for payment and delivery terms, which write into the form:
 * `<ng-container frameworkDocumentTermsFields [form]="terms" idPrefix="offer" />`.
 */
@Directive({ selector: 'ng-container[frameworkDocumentTermsFields]' })
export class DocumentTermsFieldsDirective implements OnInit {
  private readonly component = inject(DOCUMENT_TERMS_FIELDS);
  private readonly container = inject(ViewContainerRef);

  readonly form = input.required<DocumentTermsFormModel>();
  readonly idPrefix = input.required<string>();
  readonly disabled = input(false);
  readonly inherited = input<DocumentTermsColumns | null>(null);

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [
        inputBinding('form', this.form),
        inputBinding('idPrefix', this.idPrefix),
        inputBinding('disabled', this.disabled),
        inputBinding('inherited', this.inherited),
      ],
    });
  }
}
