import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FpcConflictDialogComponent } from '@forepath/shared/frontend/ui-components';
import { applyMyChanges, findDifferences } from '@forepath/shared/frontend/util-versions';

import { toProfileConflictRow } from '../../labels/profile-fields.labels';

/** Shows both versions when somebody else was faster. The form then continues with the values of `resolved`. */
@Component({
  selector: 'decabill-profile-conflict-dialog',
  imports: [FpcConflictDialogComponent],
  templateUrl: './profile-conflict-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileConflictDialogComponent<Entry, Values extends object> {
  /** As it was when the form was opened. */
  readonly stored = input<Entry | null>(null);
  /** As it is saved now. `null` keeps the dialog closed. */
  readonly current = input<Entry | null>(null);
  /** The entry as the form shows it. */
  readonly toValues = input.required<(entry: Entry) => Values>();
  /** What is in the form at the moment of the conflict. */
  readonly readMine = input.required<() => Values>();

  readonly resolved = output<Values>();
  readonly closed = output<void>();

  protected readonly rows = computed(() => this.differences()?.map(toProfileConflictRow) ?? null);

  private readonly differences = computed(() => {
    const [stored, current] = [this.stored(), this.current()];

    if (!stored || !current) return null;

    const now = this.toValues()(current);

    return findDifferences(
      this.toValues()(stored),
      this.readMine()(),
      now,
      Object.keys(now) as (keyof Values & string)[],
    );
  });

  protected applyMine(): void {
    const [current, differences] = [this.current(), this.differences()];

    if (current && differences) this.resolved.emit(applyMyChanges(this.toValues()(current), differences));
  }

  protected discardMine(): void {
    const current = this.current();

    if (current) this.resolved.emit(this.toValues()(current));
  }
}
