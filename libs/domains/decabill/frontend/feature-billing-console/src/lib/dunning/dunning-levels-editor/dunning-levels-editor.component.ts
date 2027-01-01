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
  type DunningLevelTranslations,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcTabComponent,
  FpcTabGroupComponent,
} from '@forepath/shared/frontend/ui-components';
import { numberInputValue } from '@forepath/shared/frontend/util-number-input';
import { finalize } from 'rxjs';

import {
  OUTPUT_LANGUAGE_CODES,
  type OutputLanguageCode,
} from '../../document-delivery/output-language-field/output-language-field.component';
import { dunningErrorMessage } from '../dunning.util';

/** Texts of a level in one language (empty: the default text applies). */
export interface DunningLevelTranslationDraft {
  name: string;
  introText: string;
  closingText: string;
}

/** One editable level (number inputs report strings). */
export interface DunningLevelDraft {
  name: string;
  daysAfterPrevious: string | number;
  paymentDeadlineDays: string | number;
  costReimbursement: string | number;
  /** Default texts: used in every language without its own text. */
  introText: string;
  closingText: string;
  translations: Record<OutputLanguageCode, DunningLevelTranslationDraft>;
  /** Language whose texts are shown in the editor (UI state, not sent). */
  translationLanguage: OutputLanguageCode;
}

function toTranslationDrafts(
  translations: DunningLevelTranslations | null | undefined,
): Record<OutputLanguageCode, DunningLevelTranslationDraft> {
  const drafts = {} as Record<OutputLanguageCode, DunningLevelTranslationDraft>;

  for (const language of OUTPUT_LANGUAGE_CODES) {
    const texts = translations?.[language];

    drafts[language] = {
      name: texts?.name ?? '',
      introText: texts?.introText ?? '',
      closingText: texts?.closingText ?? '',
    };
  }

  return drafts;
}

function toDraft(level: DunningLevelsView['levels'][number]): DunningLevelDraft {
  return {
    name: level.name,
    daysAfterPrevious: level.daysAfterPrevious,
    paymentDeadlineDays: level.paymentDeadlineDays,
    costReimbursement: level.level === 1 ? 0 : level.costReimbursement,
    introText: level.introText ?? '',
    closingText: level.closingText ?? '',
    translations: toTranslationDrafts(level.translations),
    translationLanguage: OUTPUT_LANGUAGE_CODES[0],
  };
}

/** Filled language texts of a draft (trimmed); null when no language has its own text. */
export function translationsInput(draft: Pick<DunningLevelDraft, 'translations'>): DunningLevelTranslations | null {
  const result: DunningLevelTranslations = {};

  for (const language of OUTPUT_LANGUAGE_CODES) {
    const texts = draft.translations[language];
    const name = texts.name.trim() || null;
    const introText = texts.introText.trim() || null;
    const closingText = texts.closingText.trim() || null;

    if (name || introText || closingText) {
      result[language] = { name, introText, closingText };
    }
  }

  return Object.keys(result).length > 0 ? result : null;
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
    FpcTabComponent,
    FpcTabGroupComponent,
  ],
  templateUrl: './dunning-levels-editor.component.html',
})
export class DunningLevelsEditorComponent implements OnInit {
  private readonly service = inject(AdminDunningService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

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
  readonly languages = OUTPUT_LANGUAGE_CODES;
  readonly translationsLabel = $localize`:@@featureDunningLevels-translations:Texts per language`;
  readonly translationsHint = $localize`:@@featureDunningLevels-translationsHint:Optional. Notices in a language use its texts here; empty fields use the default texts above.`;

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
        translations: toTranslationDrafts(null),
        translationLanguage: OUTPUT_LANGUAGE_CODES[0],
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

    const levels: DunningLevelInput[] = this.levels().map((level, index) => {
      const translations = translationsInput(level);

      return {
        name: level.name.trim(),
        daysAfterPrevious: numberInputValue(level.daysAfterPrevious) ?? 1,
        paymentDeadlineDays: numberInputValue(level.paymentDeadlineDays) ?? 1,
        // Level 1 never carries costs (a first reminder is not a cost-bearing dunning notice).
        costReimbursement: index === 0 ? 0 : (numberInputValue(level.costReimbursement) ?? 0),
        introText: level.introText.trim() || null,
        closingText: level.closingText.trim() || null,
        // Without language texts the default texts apply in every language.
        ...(translations ? { translations } : {}),
      };
    });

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
          this.notify.success($localize`:@@featureDunningLevels-saved:Dunning levels saved.`);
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
          this.notify.success($localize`:@@featureDunningLevels-resetDone:The built-in levels apply again.`);
          this.saved.emit(view);
        },
        error: (error) => this.error.set(dunningErrorMessage(error)),
      });
  }

  /** Shows the texts of another language for a level. */
  selectTranslation(level: DunningLevelDraft, language: string | null): void {
    if (language && (OUTPUT_LANGUAGE_CODES as readonly string[]).includes(language)) {
      level.translationLanguage = language as OutputLanguageCode;
    }
  }

  languageLabel(language: OutputLanguageCode): string {
    switch (language) {
      case 'en':
        return $localize`:@@featureDunningLevels-languageEn:English`;
      case 'de':
        return $localize`:@@featureDunningLevels-languageDe:German`;
      default:
        return String(language).toUpperCase();
    }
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
