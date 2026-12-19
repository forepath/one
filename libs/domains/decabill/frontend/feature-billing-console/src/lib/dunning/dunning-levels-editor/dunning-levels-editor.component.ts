import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminDunningService,
  DUNNING_COST_REIMBURSEMENT_MAX,
  DUNNING_DAYS_MAX,
  DUNNING_LEVEL_NAME_MAX_LENGTH,
  DUNNING_MAX_LEVELS,
  DUNNING_TEXT_MAX_LENGTH,
  type DunningLevelInput,
  type DunningLevelsView,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';
import { finalize } from 'rxjs';

import { numberInputValue } from '../../optional-number-input.util';
import { dunningErrorMessage } from '../dunning.util';

/** One editable level (number inputs report strings). */
export interface DunningLevelDraft {
  name: string;
  daysAfterPrevious: string | number;
  paymentDeadlineDays: string | number;
  costReimbursement: string | number;
  introText: string;
  closingText: string;
}

function toDraft(level: DunningLevelsView['levels'][number]): DunningLevelDraft {
  return {
    name: level.name,
    daysAfterPrevious: level.daysAfterPrevious,
    paymentDeadlineDays: level.paymentDeadlineDays,
    costReimbursement: level.level === 1 ? 0 : level.costReimbursement,
    introText: level.introText ?? '',
    closingText: level.closingText ?? '',
  };
}

/**
 * Dunning levels of the tenant (1 to 9): name, timing, payment deadline, documented cost reimbursement and the texts
 * printed on the notice. While the tenant has no own levels, the built-in defaults apply.
 */
@Component({
  selector: 'framework-dunning-levels-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
  ],
  templateUrl: './dunning-levels-editor.component.html',
})
export class DunningLevelsEditorComponent implements OnInit {
  private readonly service = inject(AdminDunningService);
  private readonly destroyRef = inject(DestroyRef);

  /** After saving or resetting (the overview reloads). */
  readonly saved = output<DunningLevelsView>();

  readonly maxLevels = DUNNING_MAX_LEVELS;
  readonly maxCost = DUNNING_COST_REIMBURSEMENT_MAX;
  readonly maxDays = DUNNING_DAYS_MAX;
  readonly nameMaxLength = DUNNING_LEVEL_NAME_MAX_LENGTH;
  readonly textMaxLength = DUNNING_TEXT_MAX_LENGTH;

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly success = signal<string | null>(null);
  readonly defaults = signal(true);
  readonly levels = signal<DunningLevelDraft[]>([]);
  readonly resetConfirmOpen = signal(false);
  readonly levelsLabel = $localize`:@@featureDunningLevels-levels:Dunning levels`;
  readonly addLevelLabel = $localize`:@@featureDunningLevels-add:Add level`;
  readonly levelsEmptyText = $localize`:@@featureDunningLevels-empty:No dunning levels yet.`;
  private readonly levelWord = $localize`:@@featureDunningLevels-levelItem:Level`;
  readonly levelItemLabel = (_level: DunningLevelDraft, index: number): string => `${this.levelWord} ${index + 1}`;

  readonly resetTitle = $localize`:@@featureDunningLevels-resetTitle:Reset to the built-in levels?`;
  readonly resetMessage = $localize`:@@featureDunningLevels-resetMessage:Your own levels are deleted and the three built-in levels apply again. Notices already issued are not changed.`;
  readonly resetLabel = $localize`:@@featureDunningLevels-reset:Reset to defaults`;
  readonly firstLevelCostHint = $localize`:@@featureDunningLevels-costFirstHint:The first reminder never carries costs.`;
  readonly costHint = $localize`:@@featureDunningLevels-costHint:Only documented material and postage costs, at most 5.`;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.service
      .getLevels()
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (view) => this.apply(view),
        error: (error) => this.error.set(dunningErrorMessage(error)),
      });
  }

  addLevel(): void {
    const levels = this.levels();

    if (levels.length >= DUNNING_MAX_LEVELS) return;

    this.levels.set([
      ...levels,
      {
        name: '',
        daysAfterPrevious: 7,
        paymentDeadlineDays: 7,
        costReimbursement: 0,
        introText: '',
        closingText: '',
      },
    ]);
  }

  removeLevel(index: number): void {
    const levels = this.levels();

    if (levels.length <= 1) return;

    this.levels.set(levels.filter((_, i) => i !== index));
  }

  /** Validation message of the form, or null when it can be saved. */
  validate(): string | null {
    const levels = this.levels();

    for (const [index, level] of levels.entries()) {
      const number = index + 1;
      const days = numberInputValue(level.daysAfterPrevious);
      const deadline = numberInputValue(level.paymentDeadlineDays);
      const cost = numberInputValue(level.costReimbursement) ?? 0;

      if (!level.name.trim()) {
        return $localize`:@@featureDunningLevels-errorName:Level ${number}:level: needs a name.`;
      }

      if (!this.isDays(days) || !this.isDays(deadline)) {
        return $localize`:@@featureDunningLevels-errorDays:The days of level ${number}:level: must be whole numbers between 1 and ${DUNNING_DAYS_MAX}:max:.`;
      }

      if (cost < 0 || cost > DUNNING_COST_REIMBURSEMENT_MAX || Math.round(cost * 100) !== cost * 100) {
        return $localize`:@@featureDunningLevels-errorCost:The cost reimbursement of level ${number}:level: must be between 0 and ${DUNNING_COST_REIMBURSEMENT_MAX}:max: with at most two decimals.`;
      }
    }

    return null;
  }

  save(): void {
    const invalid = this.validate();

    if (invalid) {
      this.error.set(invalid);

      return;
    }

    const levels: DunningLevelInput[] = this.levels().map((level, index) => ({
      name: level.name.trim(),
      daysAfterPrevious: numberInputValue(level.daysAfterPrevious) ?? 1,
      paymentDeadlineDays: numberInputValue(level.paymentDeadlineDays) ?? 1,
      // Level 1 never carries costs (a first reminder is not a cost-bearing dunning notice).
      costReimbursement: index === 0 ? 0 : (numberInputValue(level.costReimbursement) ?? 0),
      introText: level.introText.trim() || null,
      closingText: level.closingText.trim() || null,
    }));

    this.saving.set(true);
    this.error.set(null);
    this.service
      .replaceLevels({ levels })
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (view) => {
          this.apply(view);
          this.success.set($localize`:@@featureDunningLevels-saved:Dunning levels saved.`);
          this.saved.emit(view);
        },
        error: (error) => this.error.set(dunningErrorMessage(error)),
      });
  }

  reset(): void {
    this.saving.set(true);
    this.error.set(null);
    this.service
      .resetLevels()
      .pipe(
        finalize(() => {
          this.saving.set(false);
          this.resetConfirmOpen.set(false);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (view) => {
          this.apply(view);
          this.success.set($localize`:@@featureDunningLevels-resetDone:The built-in levels apply again.`);
          this.saved.emit(view);
        },
        error: (error) => this.error.set(dunningErrorMessage(error)),
      });
  }

  levelHint(index: number): string {
    return index === 0
      ? $localize`:@@featureDunningLevels-daysFirstHint:Days after the invoice due date.`
      : $localize`:@@featureDunningLevels-daysNextHint:Days after the deadline of the previous notice.`;
  }

  private isDays(value: number | null): boolean {
    return value !== null && Number.isInteger(value) && value >= 1 && value <= DUNNING_DAYS_MAX;
  }

  private apply(view: DunningLevelsView): void {
    this.defaults.set(view.defaults);
    this.levels.set(view.levels.map(toDraft));
  }
}
