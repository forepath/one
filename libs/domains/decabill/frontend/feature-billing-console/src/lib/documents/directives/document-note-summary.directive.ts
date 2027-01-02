import { Directive, inject, input, inputBinding, type OnInit, ViewContainerRef } from '@angular/core';
import { DOCUMENT_NOTE_SUMMARY } from '@forepath/decabill/frontend/util-contributor-host';

/**
 * Note of an invoice or offer to read:
 * `<ng-container frameworkDocumentNoteSummary [note]="offer.note" />`.
 */
@Directive({ selector: 'ng-container[frameworkDocumentNoteSummary]' })
export class DocumentNoteSummaryDirective implements OnInit {
  private readonly component = inject(DOCUMENT_NOTE_SUMMARY);
  private readonly container = inject(ViewContainerRef);

  readonly note = input<string | null | undefined>(null);

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [inputBinding('note', this.note)],
    });
  }
}
