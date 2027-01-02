import { Component, input, ChangeDetectionStrategy } from '@angular/core';
import { FpcItemCardComponent } from '@forepath/shared/frontend/ui-components';

/** Read-only document note for invoice and offer details. Renders nothing without a note. */
@Component({
  selector: 'framework-document-note-summary',
  standalone: true,
  imports: [FpcItemCardComponent],
  templateUrl: './document-note-summary.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './document-note-summary.component.scss',
})
export class DocumentNoteSummaryComponent {
  readonly note = input<string | null | undefined>(null);

  get text(): string | null {
    return this.note()?.trim() || null;
  }
}
