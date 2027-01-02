import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { AlertManagerFacade } from '../../state/alert-manager/alert-manager.facade';
import type { AlertDataset, AlertRule, AlertServiceOverview } from '../../types/alert-manager.types';
import { isRuleFormValid, ruleForm, ruleInput, signalDatasets } from '../../utils/alert-rule-form.utils';
import { AlertRuleFieldsComponent } from '../alert-rule-fields/alert-rule-fields.component';

/** Creates and changes an own alert of a service; predefined ones and alerts of presets are shown read-only. */
@Component({
  selector: 'decabill-alert-rule-modal',
  imports: [
    AlertRuleFieldsComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './alert-rule-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AlertRuleModalComponent {
  private readonly facade = inject(AlertManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly overview = input.required<AlertServiceOverview>();
  readonly rule = input<AlertRule | null>(null);
  readonly adminMode = input(false);
  readonly saved = output<void>();

  readonly t = {
    create: $localize`:@@alert-manager-createRule:Add alert`,
    edit: $localize`:@@alert-manager-editRule:Edit alert`,
    view: $localize`:@@alert-manager-viewRule:Alert`,
    locked: $localize`:@@alert-manager-lockedPredefined:This alert is predefined. You can switch it on or off for this service, but not change it.`,
    lockedPreset: $localize`:@@alert-manager-lockedPreset:This alert comes from a preset and is changed there. You can switch it on or off for this service.`,
    notice: $localize`:@@alert-manager-noticeText:The add-on reports this condition itself. The alert starts and ends with its report.`,
    alert: $localize`:@@alert-manager-alert:Alert`,
    enabled: $localize`:@@alert-manager-enabled:Switched on`,
    save: $localize`:@@alert-manager-save:Save`,
    savedText: $localize`:@@alert-manager-ruleSaved:The alert was saved.`,
  };

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  private readonly catalog = toSignal(this.facade.list$('datasets'));
  /** The general server values stay selectable while the service does not answer. */
  readonly datasets = computed<readonly AlertDataset[]>(() => {
    const items = this.catalog()?.items ?? [];

    return items.length > 0 ? items : signalDatasets();
  });
  form = ruleForm(null);

  readonly locked = computed(() => {
    const rule = this.rule();

    return rule !== null && rule.origin !== 'own';
  });
  readonly isNotice = computed(() => this.rule()?.condition.type === 'notice');
  readonly title = computed(() => (this.locked() ? this.t.view : this.rule() ? this.t.edit : this.t.create));

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const rule = this.rule();

      untracked(() => {
        this.error.set(null);
        this.facade.clearLists('datasets');
        this.form = ruleForm(rule?.condition.type === 'metric' ? rule : null, signalDatasets());

        if (rule?.condition.type !== 'notice') {
          this.facade.load({ kind: 'datasets', adminMode: this.adminMode(), service: this.overview() });
        }
      });
    });
  }

  canSave(): boolean {
    return isRuleFormValid(this.form);
  }

  save(): void {
    this.busy.set(true);
    this.error.set(null);
    this.facade
      .run(
        {
          type: 'saveRule',
          service: this.overview(),
          ruleId: this.rule()?.id ?? null,
          rule: ruleInput(this.form),
        },
        this.adminMode(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ error }) => {
        this.busy.set(false);
        this.error.set(error);

        if (error) return;

        this.open.set(false);
        this.notify.success(this.t.savedText);
        this.saved.emit();
      });
  }
}
