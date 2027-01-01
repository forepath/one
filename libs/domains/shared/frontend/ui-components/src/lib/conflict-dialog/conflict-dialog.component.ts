import {
  ChangeDetectionStrategy,
  Component,
  type EnvironmentProviders,
  inject,
  InjectionToken,
  input,
  makeEnvironmentProviders,
  output,
} from '@angular/core';

import { FpcButtonComponent } from '../button/button.component';
import { FpcButtonGroupComponent } from '../button-group/button-group.component';
import { FpcModalFooterDirective } from '../modal/modal-footer.directive';
import { FpcModalComponent } from '../modal/modal.component';

/** One line of `fpc-conflict-dialog`, with texts that are ready to show. */
export interface FpcConflictRow {
  field: string;
  label: string;
  mine: string;
  current: string;
  /** Whether the person has changed the field. Otherwise only somebody else has, and there is nothing to apply. */
  isMine: boolean;
}

export interface FpcConflictDialogLabels {
  title: string;
  text: string;
  field: string;
  mine: string;
  current: string;
  discard: string;
  apply: string;
}

const DEFAULT_LABELS: FpcConflictDialogLabels = {
  title: 'Changed in the meantime',
  text: 'Somebody else has changed this entry. Your change has not been saved yet.',
  field: 'Field',
  mine: 'Your change',
  current: 'Saved now',
  discard: 'Discard my changes',
  apply: 'Apply my changes',
};
const CONFLICT_DIALOG_LABELS = new InjectionToken<FpcConflictDialogLabels>('CONFLICT_DIALOG_LABELS', {
  providedIn: 'root',
  factory: () => DEFAULT_LABELS,
});

/** Localized texts for the whole application, in its `app.config.ts`. */
export function provideFpcConflictDialogLabels(labels: FpcConflictDialogLabels): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: CONFLICT_DIALOG_LABELS, useValue: labels }]);
}

/**
 * Shown when somebody else has changed an entry in the meantime. The form behind it keeps its input. Nothing is saved
 * here: `applied` puts the changes of the person on top of the saved entry, `discarded` shows the saved entry.
 */
@Component({
  selector: 'fpc-conflict-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcModalComponent, FpcModalFooterDirective, FpcButtonComponent, FpcButtonGroupComponent],
  templateUrl: './conflict-dialog.component.html',
})
export class FpcConflictDialogComponent {
  /** `null` keeps the dialog closed. */
  readonly rows = input<readonly FpcConflictRow[] | null>(null);

  readonly applied = output<void>();
  readonly discarded = output<void>();
  /** Back to the form, with everything as it was. */
  readonly closed = output<void>();

  protected readonly labels = inject(CONFLICT_DIALOG_LABELS);
}
