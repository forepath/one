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
import { FormsModule } from '@angular/forms';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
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
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { ALERT_PRESET_MAX_RULES } from '../../constants/alert-manager.constants';
import { AlertManagerFacade } from '../../state/alert-manager/alert-manager.facade';
import type { AlertPreset } from '../../types/alert-manager.types';
import type { AlertRuleForm } from '../../types/alert-rule-form.types';
import { isRuleFormValid, mergedDatasets, ruleForm, ruleInput, unitOf } from '../../utils/alert-rule-form.utils';
import { AlertRuleFieldsComponent } from '../alert-rule-fields/alert-rule-fields.component';

/** Creates, changes and shows a preset. */
@Component({
  selector: 'decabill-alert-preset-modal',
  imports: [
    AlertRuleFieldsComponent,
    CustomerSelectDirective,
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
  private readonly facade = inject(AlertManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly preset = input<AlertPreset | null>(null);
  readonly adminMode = input(false);
  /** Customer of a new preset (admin page filter). */
  readonly defaultUserId = input('');
  readonly saved = output<void>();

  readonly t = {
    create: $localize`:@@alert-manager-createPreset:Add preset`,
    edit: $localize`:@@alert-manager-editPreset:Edit preset`,
    preset: $localize`:@@alert-manager-preset:Preset`,
    readOnly: $localize`:@@alert-manager-presetReadOnly:This preset is provided for you. You can use it on your services, but not change it.`,
    rollout: $localize`:@@alert-manager-presetRollout:Changes are applied to all services with this preset. Services on which single alerts were switched on or off wait for your confirmation.`,
    audience: $localize`:@@alert-manager-audience:For`,
    everyone: $localize`:@@alert-manager-audienceEveryone:All customers`,
    oneCustomer: $localize`:@@alert-manager-audienceCustomer:One customer`,
    customer: $localize`:@@alert-manager-customer:Customer`,
    name: $localize`:@@alert-manager-name:Name`,
    description: $localize`:@@alert-manager-description:Description`,
    example: $localize`:@@alert-manager-exampleService:Offer values of`,
    exampleNone: $localize`:@@alert-manager-exampleNone:Any server (general values)`,
    exampleHint: $localize`:@@alert-manager-exampleHint:Services differ in what they report. Alerts on a value that a service does not have stay quiet there.`,
    rules: $localize`:@@alert-manager-displayName:Alerts`,
    addRule: $localize`:@@alert-manager-createRule:Add alert`,
    noRules: $localize`:@@alert-manager-noRules:No alerts yet.`,
    alert: $localize`:@@alert-manager-alert:Alert`,
    save: $localize`:@@alert-manager-save:Save`,
    savedText: $localize`:@@alert-manager-presetSaved:The preset was saved.`,
  };

  readonly maxRules = ALERT_PRESET_MAX_RULES;
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  private readonly serviceList = toSignal(this.facade.list$('services'));
  private readonly channelList = toSignal(this.facade.list$('channels'));
  private readonly catalog = toSignal(this.facade.list$('datasets'));
  readonly services = computed(() => this.serviceList()?.items ?? []);
  readonly channels = computed(() => this.channelList()?.items ?? []);
  readonly datasets = computed(() => mergedDatasets(this.catalog()?.items ?? []));
  readonly readOnly = computed(() => this.preset()?.editable === false);
  readonly title = computed(() => (this.readOnly() ? this.t.preset : this.preset() ? this.t.edit : this.t.create));
  name = '';
  description = '';
  audience: 'everyone' | 'customer' = 'customer';
  userId = '';
  exampleItemId = '';
  rules: readonly AlertRuleForm[] = [];

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const preset = this.preset();

      untracked(() => this.reset(preset));
    });
    this.facade
      .list$('datasets')
      .pipe(takeUntilDestroyed())
      .subscribe(({ items, error }) => {
        for (const rule of this.rules) rule.unit = unitOf(rule.dataset, items) ?? rule.unit;

        if (error) this.error.set(error);
      });
  }

  readonly newRule = (): AlertRuleForm => ruleForm(null, this.datasets());
  readonly ruleLabel = (rule: AlertRuleForm, index: number): string =>
    rule.name.trim() || `${this.t.alert} ${index + 1}`;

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
    this.facade.clearLists('datasets');

    const service = this.services().find((row) => row.itemId === itemId);

    if (service) this.facade.load({ kind: 'datasets', adminMode: this.adminMode(), service });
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
    this.facade
      .run(
        {
          type: 'savePreset',
          presetId: preset?.id ?? null,
          preset: {
            name: this.name.trim(),
            description: this.description.trim() || null,
            rules: this.rules.map(ruleInput),
            ...owner,
          },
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

  private reset(preset: AlertPreset | null): void {
    this.error.set(null);
    this.facade.clearLists('datasets');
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
    this.facade.clearLists('services', 'channels');

    const adminMode = this.adminMode();
    const userId = this.audience === 'customer' ? this.userId : '';

    if (this.readOnly() || (adminMode && this.audience === 'customer' && !userId)) return;

    this.facade.load({ kind: 'services', adminMode, userId });

    if (this.chooseChannels()) this.facade.load({ kind: 'channels', adminMode, userId });
  }
}
