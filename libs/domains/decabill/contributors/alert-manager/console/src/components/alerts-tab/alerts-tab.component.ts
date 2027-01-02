import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcLaneHeaderComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcTabComponent,
  FpcTabGroupComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { ALERT_MUTE_MINUTES } from '../../constants/alert-manager.constants';
import {
  channelName,
  conditionText,
  durationText,
  originText,
  severityLabels,
} from '../../labels/alert-manager.labels';
import { ruleState } from '../../labels/alert-states.labels';
import { AlertManagerFacade } from '../../state/alert-manager/alert-manager.facade';
import type { AlertMutation } from '../../types/alert-manager-state.types';
import type { AlertRule, AlertServiceRef } from '../../types/alert-manager.types';
import { localizedRuleName } from '../../utils/alert-rule-name.utils';
import { alertValueText } from '../../utils/alert-values.utils';
import { AlertHistoryComponent } from '../alert-history/alert-history.component';
import { AlertRuleModalComponent } from '../alert-rule-modal/alert-rule-modal.component';
import { AlertServicePresetsComponent } from '../alert-service-presets/alert-service-presets.component';

type View = 'rules' | 'presets' | 'history';

/** Service tab "Alerts": all alerts with their state, the presets in use and the history. */
@Component({
  selector: 'decabill-alerts-tab',
  imports: [
    AlertHistoryComponent,
    AlertRuleModalComponent,
    AlertServicePresetsComponent,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcLaneHeaderComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './alerts-tab.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AlertsTabComponent {
  private readonly facade = inject(AlertManagerFacade);
  private readonly notify = inject(NOTIFY);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly subscriptionId = input('');
  readonly itemId = input('');
  readonly adminMode = input(false);

  readonly t = {
    title: $localize`:@@alert-manager-displayName:Alerts`,
    rules: $localize`:@@alert-manager-displayName:Alerts`,
    presets: $localize`:@@alert-manager-presets:Presets`,
    history: $localize`:@@alert-manager-history:History`,
    search: $localize`:@@alert-manager-search:Search`,
    empty: $localize`:@@alert-manager-noRules:No alerts yet.`,
    suspended: $localize`:@@alert-manager-suspended:The service is suspended. Alerts are paused until it is active again.`,
    noValues: $localize`:@@alert-manager-noHostValues:There are no server values yet. The first ones arrive a few minutes after the add-on was activated.`,
    status: $localize`:@@alert-manager-status:Status`,
    alert: $localize`:@@alert-manager-alert:Alert`,
    severity: $localize`:@@alert-manager-severity:Severity`,
    source: $localize`:@@alert-manager-source:Source`,
    condition: $localize`:@@alert-manager-condition:Condition`,
    value: $localize`:@@alert-manager-currentValue:Current value`,
    receivers: $localize`:@@alert-manager-receivers:Send to`,
    receiversDefault: $localize`:@@alert-manager-receiversDefault:Default channel`,
    receiversNoneShort: $localize`:@@alert-manager-receiversNoneShort:Nobody`,
    enabled: $localize`:@@alert-manager-enabled:Switched on`,
    create: $localize`:@@alert-manager-createRule:Add alert`,
    edit: $localize`:@@alert-manager-edit:Edit`,
    view: $localize`:@@alert-manager-view:Show`,
    mute: $localize`:@@alert-manager-mute:Mute`,
    unmute: $localize`:@@alert-manager-unmute:End mute`,
    muteText: $localize`:@@alert-manager-muteText:The alert is still checked and listed in the history, but no messages are sent.`,
    muteFor: $localize`:@@alert-manager-muteFor:Mute for`,
    mutedUntil: $localize`:@@alert-manager-mutedUntil:Muted until`,
    delete: $localize`:@@alert-manager-deleteRule:Delete alert`,
    deleteText: $localize`:@@alert-manager-deleteRuleText:The alert is deleted from this service. Its history is kept.`,
    muted: $localize`:@@alert-manager-ruleMuted:The alert is muted.`,
    unmuted: $localize`:@@alert-manager-ruleUnmuted:The alert is no longer muted.`,
    deleted: $localize`:@@alert-manager-ruleDeleted:The alert was deleted.`,
  };

  readonly severities = severityLabels();
  readonly duration = durationText;
  readonly muteMinutes = ALERT_MUTE_MINUTES;
  readonly view = signal<View>('rules');
  readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  readonly loading = toSignal(this.facade.overviewLoading$, { initialValue: false });
  readonly error = toSignal(this.facade.overviewError$, { initialValue: null });
  readonly searchQuery = signal('');
  readonly selected = signal<AlertRule | null>(null);
  readonly ruleOpen = signal(false);
  readonly muteOpen = signal(false);
  readonly deleteOpen = signal(false);
  muteFor: string | number = ALERT_MUTE_MINUTES[0];

  private readonly service = computed<AlertServiceRef>(
    () => ({ subscriptionId: this.subscriptionId(), itemId: this.itemId() }),
    { equal: (a, b) => a.subscriptionId === b.subscriptionId && a.itemId === b.itemId },
  );
  readonly rules = computed(() => this.overview()?.rules ?? []);
  readonly suspended = computed(() => !!this.overview()?.suspended);

  readonly columns: FpcTableColumn<AlertRule>[] = [
    {
      id: 'state',
      label: this.t.status,
      type: 'state',
      value: (row) => ruleState(row, this.suspended()).label,
      state: (row) => {
        const state = ruleState(row, this.suspended());

        return row.mutedUntil ? { ...state, label: `${state.label} (${this.t.mutedUntil} ${this.date(row)})` } : state;
      },
    },
    { id: 'name', label: this.t.alert, value: (row) => this.name(row), required: true },
    { id: 'condition', label: this.t.condition, value: (row) => conditionText(row.condition, row.unit) },
    { id: 'value', label: this.t.value, value: (row) => alertValueText(row.lastValue, row.unit), align: 'end' },
    { id: 'severity', label: this.t.severity, value: (row) => this.severities[row.severity] },
    { id: 'source', label: this.t.source, value: (row) => originText(row) },
    { id: 'receivers', label: this.t.receivers, value: (row) => this.receivers(row) },
    { id: 'enabled', label: this.t.enabled, value: (row) => (row.enabled ? 0 : 1), align: 'end', required: true },
  ];

  constructor() {
    this.destroyRef.onDestroy(() => this.facade.clear());
    effect(() => {
      const [service, adminMode] = [this.service(), this.adminMode()];

      if (!service.subscriptionId || !service.itemId) return;

      untracked(() => {
        this.view.set('rules');
        this.facade.enterService(service, adminMode);
      });
    });
  }

  readonly rowMenu = (row: AlertRule): FpcMenuItem[] => {
    const disabled = this.suspended();

    return [
      row.origin === 'own'
        ? { id: 'edit', label: this.t.edit, icon: 'pencil', disabled }
        : { id: 'view', label: this.t.view, icon: 'info-circle' },
      row.mutedUntil
        ? { id: 'unmute', label: this.t.unmute, icon: 'bell', disabled }
        : { id: 'mute', label: this.t.mute, icon: 'bell-slash', disabled },
      ...(row.origin === 'own'
        ? [{ id: 'delete', label: this.t.delete, icon: 'trash', danger: true, dividerBefore: true, disabled }]
        : []),
    ];
  };

  setView(view: string): void {
    this.view.set(view as View);

    if (view !== 'history') this.reload();
  }

  name(row: AlertRule): string {
    return localizedRuleName(row.name, row.nameDe, this.locale);
  }

  reload(): void {
    if (this.subscriptionId() && this.itemId()) this.facade.reloadOverview();
  }

  openRule(rule: AlertRule | null): void {
    if (rule?.origin !== 'own' && rule !== null) {
      this.selected.set(rule);
      this.ruleOpen.set(true);

      return;
    }

    if (this.suspended()) return;

    this.selected.set(rule);
    this.ruleOpen.set(true);
  }

  onRowAction(row: AlertRule, action: string): void {
    this.selected.set(row);

    switch (action) {
      case 'edit':
      case 'view':
        this.openRule(row);
        break;
      case 'mute':
        this.muteFor = ALERT_MUTE_MINUTES[0];
        this.muteOpen.set(true);
        break;
      case 'unmute':
        this.run({ type: 'muteRule', service: this.service(), ruleId: row.id, minutes: null }, this.t.unmuted);
        break;
      case 'delete':
        this.deleteOpen.set(true);
        break;
    }
  }

  setEnabled(row: AlertRule, enabled: boolean): void {
    if (row.enabled !== enabled) {
      this.run({ type: 'setRuleEnabled', service: this.service(), ruleId: row.id, enabled });
    }
  }

  mute(): void {
    const row = this.selected();

    this.muteOpen.set(false);

    if (row) {
      this.run(
        { type: 'muteRule', service: this.service(), ruleId: row.id, minutes: Number(this.muteFor) },
        this.t.muted,
      );
    }
  }

  confirmDelete(): void {
    const row = this.selected();

    this.deleteOpen.set(false);

    if (row) this.run({ type: 'deleteRule', service: this.service(), ruleId: row.id }, this.t.deleted);
  }

  private receivers(row: AlertRule): string {
    if (!row.channelIds) return this.t.receiversDefault;

    const channels = this.overview()?.channels ?? [];
    const names = row.channelIds.flatMap((id) => {
      const channel = channels.find((entry) => entry.id === id);

      return channel ? channelName(channel) : [];
    });

    return names.length > 0 ? names.join(', ') : this.t.receiversNoneShort;
  }

  private date(row: AlertRule): string {
    return row.mutedUntil ? formatDate(row.mutedUntil, 'short', this.locale) : '';
  }

  private run(mutation: AlertMutation, message?: string): void {
    this.facade
      .run(mutation, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ error }) => {
        if (error) this.notify.error(error);
        else if (message) this.notify.success(message);

        this.reload();
      });
  }
}
