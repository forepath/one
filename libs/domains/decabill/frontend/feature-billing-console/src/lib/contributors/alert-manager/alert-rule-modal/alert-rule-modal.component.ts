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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { alertErrorMessage } from '../alert-manager.labels';
import { AlertManagerService } from '../alert-manager.service';
import type { AlertDataset, AlertRule, AlertServiceOverview } from '../alert-manager.types';
import { AlertRuleFieldsComponent } from '../alert-rule-fields/alert-rule-fields.component';
import { isRuleFormValid, ruleForm, ruleInput, signalDatasets } from '../alert-rule-form.utils';

/** Creates and changes an own alert of a service; predefined ones and alerts of presets are shown read-only. */
@Component({
  selector: 'framework-alert-rule-modal',
  standalone: true,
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
  private readonly service = inject(AlertManagerService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly overview = input.required<AlertServiceOverview>();
  readonly rule = input<AlertRule | null>(null);
  readonly adminMode = input(false);
  readonly saved = output<void>();

  readonly t = {
    create: $localize`:@@featureAlerts-createRule:Add alert`,
    edit: $localize`:@@featureAlerts-editRule:Edit alert`,
    view: $localize`:@@featureAlerts-viewRule:Alert`,
    locked: $localize`:@@featureAlerts-lockedPredefined:This alert is predefined. You can switch it on or off for this service, but not change it.`,
    lockedPreset: $localize`:@@featureAlerts-lockedPreset:This alert comes from a preset and is changed there. You can switch it on or off for this service.`,
    notice: $localize`:@@featureAlerts-noticeText:The add-on reports this condition itself. The alert starts and ends with its report.`,
    alert: $localize`:@@featureAlerts-alert:Alert`,
    enabled: $localize`:@@featureAlerts-enabled:Switched on`,
    save: $localize`:@@featureAlerts-save:Save`,
    savedText: $localize`:@@featureAlerts-ruleSaved:The alert was saved.`,
  };

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly datasets = signal<AlertDataset[]>([]);
  readonly loadingDatasets = signal(false);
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
        this.datasets.set(signalDatasets());
        this.form = ruleForm(rule?.condition.type === 'metric' ? rule : null, this.datasets());

        if (rule?.condition.type !== 'notice') this.loadDatasets();
      });
    });
  }

  canSave(): boolean {
    return isRuleFormValid(this.form);
  }

  save(): void {
    this.busy.set(true);
    this.error.set(null);
    this.service
      .saveRule(this.overview(), this.rule()?.id ?? null, ruleInput(this.form), this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.open.set(false);
          this.notify.success(this.t.savedText);
          this.saved.emit();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.error.set(alertErrorMessage(error));
        },
      });
  }

  private loadDatasets(): void {
    this.loadingDatasets.set(true);
    this.service
      .datasets(this.overview(), this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (datasets) => {
          this.loadingDatasets.set(false);

          if (datasets.length > 0) this.datasets.set(datasets);
        },
        // The general server values stay selectable.
        error: () => this.loadingDatasets.set(false),
      });
  }
}
