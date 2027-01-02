import { Directive, inject, input, inputBinding, type OnInit, ViewContainerRef } from '@angular/core';
import type { DocumentTermsInput } from '@decabill/documents-api';
import { DOCUMENT_TERMS_SUMMARY } from '@forepath/decabill/frontend/util-contributor-host';

/**
 * Payment and delivery terms to read:
 * `<ng-container frameworkDocumentTermsSummary [terms]="offer" />`.
 */
@Directive({ selector: 'ng-container[frameworkDocumentTermsSummary]' })
export class DocumentTermsSummaryDirective implements OnInit {
  private readonly component = inject(DOCUMENT_TERMS_SUMMARY);
  private readonly container = inject(ViewContainerRef);

  readonly terms = input<DocumentTermsInput | null | undefined>(null);
  readonly layout = input<'card' | 'inline'>('card');

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [inputBinding('terms', this.terms), inputBinding('layout', this.layout)],
    });
  }
}
