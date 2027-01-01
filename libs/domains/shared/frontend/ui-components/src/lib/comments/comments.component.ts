import { booleanAttribute, ChangeDetectionStrategy, Component, input, linkedSignal, output } from '@angular/core';

import { FpcButtonComponent } from '../button/button.component';
import { FpcEmptyStateComponent } from '../empty-state/empty-state.component';
import { FpcDatePipe } from '../format/format.pipes';
import { FpcItemCardComponent } from '../item-card/item-card.component';

import type { FpcComment } from './comments.types';

/** Card with the comments of a record and a field for a new one. The page sorts and saves them. */
@Component({
  selector: 'fpc-comments',
  standalone: true,
  imports: [FpcButtonComponent, FpcDatePipe, FpcEmptyStateComponent, FpcItemCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-comments d-block' },
  templateUrl: './comments.component.html',
  styleUrl: './comments.component.scss',
})
export class FpcCommentsComponent {
  readonly comments = input.required<readonly FpcComment[]>();
  /** Id of the record. Another one empties the field. */
  readonly recordId = input<string | null>(null);
  readonly canAdd = input(true, { transform: booleanAttribute });
  readonly saving = input(false, { transform: booleanAttribute });
  readonly title = input.required<string>();
  readonly placeholder = input.required<string>();
  readonly addLabel = input.required<string>();
  /** Shown if there are no comments. */
  readonly emptyText = input<string | null>(null);
  /** Explains a comment without author. */
  readonly unknownAuthorTitle = input<string | null>(null);

  /** The text without blanks around it, never empty. */
  readonly add = output<string>();

  protected readonly draft = linkedSignal({ source: this.recordId, computation: () => '' });

  protected submit(): void {
    const body = this.draft().trim();

    if (!body || this.saving()) return;

    this.draft.set('');
    this.add.emit(body);
  }
}
