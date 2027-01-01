import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  LOCALE_ID,
  OnChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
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
import { type Observable, type Subscription, interval } from 'rxjs';

import { AlertHistoryComponent } from '../alert-history/alert-history.component';
import { ALERT_MUTE_MINUTES, ALERTS_POLL_MS } from '../alert-manager.constants';
import {
  alertErrorMessage,
  alertValueText,
  channelName,
  conditionText,
  durationText,
  localizedRuleName,
  originText,
  ruleState,
  severityLabels,
} from '../alert-manager.labels';
import { AlertManagerService } from '../alert-manager.service';
import type { AlertRule, AlertServiceOverview } from '../alert-manager.types';
import { AlertRuleModalComponent } from '../alert-rule-modal/alert-rule-modal.component';
import { AlertServicePresetsComponent } from '../alert-service-presets/alert-service-presets.component';

type View = 'rules' | 'presets' | 'history';

/** Service tab "Alerts": all alerts with their state, the presets in use and the history. */
@Component({
  selector: 'framework-alerts-tab',
  standalone: true,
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
export class AlertsTabComponent implements OnChanges {
  private readonly service = inject(AlertManagerService);
  private readonly notify = inject(NotifyService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  @Input() subscriptionId = '';
  @Input() itemId = '';
  @Input() adminMode = false;

  readonly t = {
    title: $localize`:@@decabillNotifications-sourceAlerts:Alerts`,
    rules: $localize`:@@decabillNotifications-sourceAlerts:Alerts`,
    presets: $localize`:@@featureAlerts-presets:Presets`,
    history: $localize`:@@featureAlerts-history:History`,
    search: $localize`:@@featureAlerts-search:Search`,
    empty: $localize`:@@featureAlerts-noRules:No alerts yet.`,
    suspended: $localize`:@@featureAlerts-suspended:The service is suspended. Alerts are paused until it is active again.`,
    noValues: $localize`:@@featureAlerts-noHostValues:There are no server values yet. The first ones arrive a few minutes after the add-on was activated.`,
    status: $localize`:@@featureAlerts-status:Status`,
    alert: $localize`:@@featureAlerts-alert:Alert`,
    severity: $localize`:@@featureAlerts-severity:Severity`,
    source: $localize`:@@featureAlerts-source:Source`,
    condition: $localize`:@@featureAlerts-condition:Condition`,
    value: $localize`:@@featureAlerts-currentValue:Current value`,
    receivers: $localize`:@@featureAlerts-receivers:Send to`,
    receiversDefault: $localize`:@@featureAlerts-receiversDefault:Default channel`,
    receiversNoneShort: $localize`:@@featureAlerts-receiversNoneShort:Nobody`,
    enabled: $localize`:@@featureAlerts-enabled:Switched on`,
    create: $localize`:@@featureAlerts-createRule:Add alert`,
    edit: $localize`:@@featureAlerts-edit:Edit`,
    view: $localize`:@@featureAlerts-view:Show`,
    mute: $localize`:@@featureAlerts-mute:Mute`,
    unmute: $localize`:@@featureAlerts-unmute:End mute`,
    muteText: $localize`:@@featureAlerts-muteText:The alert is still checked and listed in the history, but no messages are sent.`,
    muteFor: $localize`:@@featureAlerts-muteFor:Mute for`,
    mutedUntil: $localize`:@@featureAlerts-mutedUntil:Muted until`,
    delete: $localize`:@@featureAlerts-deleteRule:Delete alert`,
    deleteText: $localize`:@@featureAlerts-deleteRuleText:The alert is deleted from this service. Its history is kept.`,
    muted: $localize`:@@featureAlerts-ruleMuted:The alert is muted.`,
    unmuted: $localize`:@@featureAlerts-ruleUnmuted:The alert is no longer muted.`,
    deleted: $localize`:@@featureAlerts-ruleDeleted:The alert was deleted.`,
  };

  readonly severities = severityLabels();
  readonly duration = durationText;
  readonly muteMinutes = ALERT_MUTE_MINUTES;
  readonly view = signal<View>('rules');
  readonly overview = signal<AlertServiceOverview | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchQuery = signal('');
  readonly selected = signal<AlertRule | null>(null);
  readonly ruleOpen = signal(false);
  readonly muteOpen = signal(false);
  readonly deleteOpen = signal(false);
  muteFor: string | number = ALERT_MUTE_MINUTES[0];
  private request: Subscription | null = null;
  private enteredKey = '';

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

  constructor() {
    interval(ALERTS_POLL_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.reload());
  }

  ngOnChanges(): void {
    const key = `${this.adminMode}:${this.subscriptionId}:${this.itemId}`;

    if (!this.subscriptionId || !this.itemId || key === this.enteredKey) return;

    this.enteredKey = key;
    this.view.set('rules');
    this.overview.set(null);
    this.reload();
  }

  setView(view: string): void {
    this.view.set(view as View);

    if (view !== 'history') this.reload();
  }

  name(row: AlertRule): string {
    return localizedRuleName(row.name, row.nameDe, this.locale);
  }

  reload(): void {
    if (!this.subscriptionId || !this.itemId) return;

    this.request?.unsubscribe();
    this.loading.set(true);
    this.request = this.service
      .overview(this.ref(), this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (overview) => {
          this.loading.set(false);
          this.error.set(null);
          this.overview.set(overview);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(alertErrorMessage(error));
        },
      });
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
        this.run(this.service.muteRule(this.ref(), row.id, null, this.adminMode), this.t.unmuted);
        break;
      case 'delete':
        this.deleteOpen.set(true);
        break;
    }
  }

  setEnabled(row: AlertRule, enabled: boolean): void {
    if (row.enabled !== enabled) {
      this.run(this.service.setRuleEnabled(this.ref(), row.id, enabled, this.adminMode));
    }
  }

  mute(): void {
    const row = this.selected();

    this.muteOpen.set(false);

    if (row) {
      this.run(this.service.muteRule(this.ref(), row.id, Number(this.muteFor), this.adminMode), this.t.muted);
    }
  }

  confirmDelete(): void {
    const row = this.selected();

    this.deleteOpen.set(false);

    if (row) this.run(this.service.deleteRule(this.ref(), row.id, this.adminMode), this.t.deleted);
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

  private ref() {
    return { subscriptionId: this.subscriptionId, itemId: this.itemId };
  }

  private run(request: Observable<unknown>, message?: string): void {
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (message) this.notify.success(message);

        this.reload();
      },
      error: (error: unknown) => {
        this.notify.error(alertErrorMessage(error));
        // Puts a switch back to what is stored.
        this.overview.update((overview) =>
          overview ? { ...overview, rules: overview.rules.map((rule) => ({ ...rule })) } : overview,
        );
        this.reload();
      },
    });
  }
}
