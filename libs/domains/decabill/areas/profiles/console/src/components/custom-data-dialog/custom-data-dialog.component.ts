import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConflictDialogComponent,
  FpcFormControlComponent,
  FpcItemCardComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';
import { applyMyChanges, type EntryDifference, findDifferences } from '@forepath/shared/frontend/util-versions';

import { customDataTexts, toCustomDataConflictRow } from '../../labels/custom-data.labels';
import type {
  CustomData,
  CustomDataChange,
  CustomDataRow,
  ProfileKind,
  StoredCustomData,
} from '../../types/custom-data.types';
import { customDataOf, withAllKeys } from '../../utils/custom-data.utils';

/** Keys and values that connect a profile with other systems. */
@Component({
  selector: 'decabill-custom-data-dialog',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConflictDialogComponent,
    FpcFormControlComponent,
    FpcItemCardComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcSpinnerComponent,
  ],
  templateUrl: './custom-data-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class CustomDataDialogComponent {
  readonly open = model(false);
  readonly kind = input.required<ProfileKind>();
  readonly name = input('');
  /** As it was loaded, `null` while it loads. */
  readonly stored = input<StoredCustomData | null>(null);
  /** What is saved now, if somebody else has changed it in the meantime. */
  readonly conflict = input<StoredCustomData | null>(null);
  readonly saving = input(false);
  readonly error = input<string | null>(null);

  readonly saved = output<CustomDataChange>();
  readonly conflictClosed = output<void>();

  readonly rows = signal<CustomDataRow[]>([]);

  protected readonly conflictRows = computed(() => this.differences()?.map(toCustomDataConflictRow) ?? null);
  protected readonly texts = computed(() => customDataTexts(this.kind()));
  protected readonly idPrefix = computed(() => (this.kind() === 'employee' ? 'employeeCustomData' : 'customData'));
  protected readonly testIds = computed(() => {
    const kind = this.kind();
    const list = kind === 'customer' ? 'admin-profiles' : `admin-${kind}-profiles`;

    return {
      error: `${list}-mutation-error`,
      owner: `admin-${kind}-custom-data-${kind}-card`,
      list: `admin-${kind}-custom-data-list`,
    };
  });

  private readonly base = linkedSignal(() => this.stored());
  private readonly differences = computed(() => {
    const conflict = this.conflict();

    return conflict && this.compare(conflict.customData);
  });

  constructor() {
    effect(() => this.show(this.stored()?.customData ?? {}));
  }

  readonly itemLabel = ({ key }: CustomDataRow, index: number): string =>
    key.trim() || `${this.texts().entry} ${index + 1}`;

  addRow(): void {
    this.rows.update((rows) => [...rows, { key: '', value: '', existingKey: false }]);
  }

  removeRow(index: number): void {
    this.rows.update((rows) => rows.filter((_, position) => position !== index));
  }

  save(): void {
    const next = customDataOf(this.rows());
    const stored = this.base();

    if (next && stored && !this.saving()) this.saved.emit({ stored, next });
  }

  applyMine(): void {
    const [conflict, differences] = [this.conflict(), this.differences()];

    if (!conflict || !differences) return;

    const merged = applyMyChanges<Record<string, string | null>>(conflict.customData, differences);

    this.continueWith(
      conflict,
      Object.fromEntries(Object.entries(merged).filter((entry) => entry[1] !== null)) as CustomData,
    );
  }

  discardMine(): void {
    const conflict = this.conflict();

    if (conflict) this.continueWith(conflict, conflict.customData);
  }

  private continueWith(conflict: StoredCustomData, data: CustomData): void {
    this.base.set(conflict);
    this.show(data);
    this.conflictClosed.emit();
  }

  /** The key of an entry that is stored stays as it is. */
  private show(data: CustomData): void {
    const stored = untracked(() => this.base()?.customData ?? {});

    this.rows.set(Object.entries(data).map(([key, value]) => ({ key, value, existingKey: key in stored })));
  }

  private compare(current: CustomData): EntryDifference<Record<string, string | null>>[] {
    const loaded = this.base()?.customData ?? {};
    const mine = customDataOf(untracked(this.rows)) ?? {};
    const keys = [...new Set([loaded, mine, current].flatMap((data) => Object.keys(data)))];
    const [before, now] = [withAllKeys(loaded, keys), withAllKeys(current, keys)];

    return findDifferences(before, withAllKeys(mine, keys), now, keys);
  }
}
