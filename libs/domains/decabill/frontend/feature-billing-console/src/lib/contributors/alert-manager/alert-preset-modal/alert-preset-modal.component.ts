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
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import type { Subscription } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import { alertErrorMessage, datasetKey } from '../alert-manager.labels';
import { AlertManagerService } from '../alert-manager.service';
import type { AlertChannel, AlertDataset, AlertPreset, AlertServiceRow } from '../alert-manager.types';
import { AlertRuleFieldsComponent } from '../alert-rule-fields/alert-rule-fields.component';
import {
  isRuleFormValid,
  ruleForm,
  ruleInput,
  signalDatasets,
  unitOf,
  type AlertRuleForm,
} from '../alert-rule-form.utils';

/** The most alerts the API accepts in one preset. */
export const ALERT_PRESET_MAX_RULES = 50;

/** General server values plus everything the example service offers. */
export function mergedDatasets(catalog: readonly AlertDataset[]): AlertDataset[] {
  const known = new Set(catalog.map((entry) => datasetKey(entry.ref)));

  return [...catalog, ...signalDatasets().filter((entry) => !known.has(datasetKey(entry.ref)))];
}

/** Creates, changes and shows a preset. */
@Component({
  selector: 'framework-alert-preset-modal',
  standalone: true,
  imports: [
    AlertRuleFieldsComponent,
    BillingAdminUserSelectComponent,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './alert-preset-modal.component.html',
  // The form is a plain object the fields write to.
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AlertPresetModalComponent {
  private readonly service = inject(AlertManagerService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly preset = input<AlertPreset | null>(null);
  readonly adminMode = input(false);
  /** Customer of a new preset (admin page filter). */
  readonly defaultUserId = input('');
  readonly saved = output<void>();

  readonly t = {
    create: $localize`:@@featureAlerts-createPreset:Add preset`,
    edit: $localize`:@@featureAlerts-editPreset:Edit preset`,
    preset: $localize`:@@featureAlerts-preset:Preset`,
    readOnly: $localize`:@@featureAlerts-presetReadOnly:This preset is provided for you. You can use it on your services, but not change it.`,
    rollout: $localize`:@@featureAlerts-presetRollout:Changes are applied to all services with this preset. Services on which single alerts were switched on or off wait for your confirmation.`,
    audience: $localize`:@@featureAlerts-audience:For`,
    everyone: $localize`:@@featureAlerts-audienceEveryone:All customers`,
    oneCustomer: $localize`:@@featureAlerts-audienceCustomer:One customer`,
    customer: $localize`:@@featureAlerts-customer:Customer`,
    name: $localize`:@@featureAlerts-name:Name`,
    description: $localize`:@@featureAlerts-description:Description`,
    example: $localize`:@@featureAlerts-exampleService:Offer values of`,
    exampleNone: $localize`:@@featureAlerts-exampleNone:Any server (general values)`,
    exampleHint: $localize`:@@featureAlerts-exampleHint:Services differ in what they report. Alerts on a value that a service does not have stay quiet there.`,
    rules: $localize`:@@decabillNotifications-sourceAlerts:Alerts`,
    addRule: $localize`:@@featureAlerts-createRule:Add alert`,
    noRules: $localize`:@@featureAlerts-noRules:No alerts yet.`,
    alert: $localize`:@@featureAlerts-alert:Alert`,
    save: $localize`:@@featureAlerts-save:Save`,
    savedText: $localize`:@@featureAlerts-presetSaved:The preset was saved.`,
  };

  readonly maxRules = ALERT_PRESET_MAX_RULES;
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly services = signal<AlertServiceRow[]>([]);
  readonly channels = signal<AlertChannel[]>([]);
  readonly datasets = signal<AlertDataset[]>(signalDatasets());
  readonly readOnly = computed(() => this.preset()?.editable === false);
  readonly title = computed(() => (this.readOnly() ? this.t.preset : this.preset() ? this.t.edit : this.t.create));
  name = '';
  description = '';
  audience: 'everyone' | 'customer' = 'customer';
  userId = '';
  exampleItemId = '';
  rules: readonly AlertRuleForm[] = [];
  private choices: Subscription[] = [];
  private catalog: Subscription | null = null;

  readonly newRule = (): AlertRuleForm => ruleForm(null, this.datasets());
  readonly ruleLabel = (rule: AlertRuleForm, index: number): string =>
    rule.name.trim() || `${this.t.alert} ${index + 1}`;

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const preset = this.preset();

      untracked(() => this.reset(preset));
    });
  }

  /** Presets for everyone cannot name the channels of one customer. */
  chooseChannels(): boolean {
    const preset = this.preset();

    return preset ? !preset.provided : !this.adminMode() || (this.audience === 'customer' && !!this.userId);
  }

  setAudience(audience: string): void {
    this.audience = audience === 'everyone' ? 'everyone' : 'customer';
    this.ownerChanged();
  }

  setUser(userId: string): void {
    this.userId = userId;
    this.ownerChanged();
  }

  setExample(itemId: string): void {
    this.exampleItemId = itemId;
    this.catalog?.unsubscribe();

    const service = this.services().find((row) => row.itemId === itemId);

    if (!service) {
      this.datasets.set(signalDatasets());

      return;
    }

    this.catalog = this.service
      .datasets(service, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (catalog) => {
          this.datasets.set(mergedDatasets(catalog));

          for (const rule of this.rules) rule.unit = unitOf(rule.dataset, catalog) ?? rule.unit;
        },
        error: (error: unknown) => this.error.set(alertErrorMessage(error)),
      });
  }

  canSave(): boolean {
    const owner = !this.adminMode() || !!this.preset() || this.audience === 'everyone' || !!this.userId;

    return !!this.name.trim() && owner && this.rules.length > 0 && this.rules.every(isRuleFormValid);
  }

  save(): void {
    const preset = this.preset();
    const owner = !preset && this.adminMode() && this.audience === 'customer' ? { userId: this.userId } : {};

    this.busy.set(true);
    this.error.set(null);
    this.service
      .savePreset(
        preset?.id ?? null,
        {
          name: this.name.trim(),
          description: this.description.trim() || null,
          rules: this.rules.map(ruleInput),
          ...owner,
        },
        this.adminMode(),
      )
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

  private reset(preset: AlertPreset | null): void {
    this.error.set(null);
    this.datasets.set(signalDatasets());
    this.exampleItemId = '';
    this.name = preset?.name ?? '';
    this.description = preset?.description ?? '';
    this.userId = preset?.userId ?? this.defaultUserId();
    this.audience = preset?.provided || (!preset && !this.userId) ? 'everyone' : 'customer';
    this.rules = preset ? preset.rules.map((rule) => ruleForm(rule, this.datasets())) : [this.newRule()];

    this.loadChoices();
  }

  private ownerChanged(): void {
    // Channels of another customer must not stay selected.
    for (const rule of this.rules) {
      rule.channelIds = [];

      if (rule.receivers === 'selected') rule.receivers = 'default';
    }

    this.setExample('');
    this.loadChoices();
  }

  private loadChoices(): void {
    this.choices.forEach((request) => request.unsubscribe());
    this.choices = [];
    this.services.set([]);
    this.channels.set([]);

    const admin = this.adminMode();
    const owner = this.audience === 'customer' ? this.userId : '';

    if (this.readOnly() || (admin && this.audience === 'customer' && !owner)) return;

    this.choices.push(
      this.service
        .services(admin, owner)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ next: (rows) => this.services.set(rows), error: () => undefined }),
    );

    if (this.chooseChannels()) {
      this.choices.push(
        this.service
          .channels(admin, owner)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ next: (rows) => this.channels.set(rows), error: () => undefined }),
      );
    }
  }
}
