import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcCheckPickerComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcLabelComponent,
  type FpcCheckPickerItem,
} from '@forepath/shared/frontend/ui-components';

import { ALERT_FOR_MINUTES, ALERT_REMINDER_MINUTES, ALERT_WINDOW_MINUTES } from '../alert-manager.constants';
import {
  aggregationLabels,
  alertValueText,
  channelName,
  comparatorLabels,
  datasetKey,
  datasetLabel,
  durationText,
  severityLabels,
} from '../alert-manager.labels';
import type { AlertChannel, AlertDataset } from '../alert-manager.types';
import {
  isRecoveryValid,
  thresholdUnit,
  unitOf,
  withCurrent,
  type AlertReceivers,
  type AlertRuleForm,
} from '../alert-rule-form.utils';

interface DatasetGroup {
  label: string;
  options: Array<{ key: string; label: string }>;
}

/** Fields of one alert: what is watched, when it fires and who is told. Changes the given form object. */
@Component({
  selector: 'framework-alert-rule-fields',
  standalone: true,
  imports: [FormsModule, FpcCheckPickerComponent, FpcFormControlComponent, FpcFormFieldComponent, FpcLabelComponent],
  templateUrl: './alert-rule-fields.component.html',
  // The form is a plain object the fields write to.
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AlertRuleFieldsComponent {
  readonly form = input.required<AlertRuleForm>();
  readonly idPrefix = input.required<string>();
  readonly datasets = input<readonly AlertDataset[]>([]);
  readonly channels = input<readonly AlertChannel[]>([]);
  /** Presets for every customer cannot name channels. */
  readonly chooseChannels = input(true);
  readonly disabled = input(false);

  readonly t = {
    name: $localize`:@@featureAlerts-name:Name`,
    severity: $localize`:@@featureAlerts-severity:Severity`,
    dataset: $localize`:@@featureAlerts-dataset:Value to watch`,
    server: $localize`:@@featureAlerts-groupServer:Server`,
    usage: $localize`:@@featureAlerts-groupUsage:Usage`,
    unavailable: $localize`:@@featureAlerts-groupUnavailable:Currently without values`,
    aggregation: $localize`:@@featureAlerts-aggregation:Evaluate as`,
    window: $localize`:@@featureAlerts-window:Within the last`,
    comparator: $localize`:@@featureAlerts-comparator:Alert when`,
    threshold: $localize`:@@featureAlerts-threshold:Threshold`,
    recovery: $localize`:@@featureAlerts-recovery:Ends at`,
    recoveryHint: $localize`:@@featureAlerts-recoveryHint:Empty: at the threshold. A distance avoids alerts that start and end again and again.`,
    recoveryInvalid: $localize`:@@featureAlerts-recoveryInvalid:This value must be on the normal side of the threshold.`,
    duration: $localize`:@@featureAlerts-duration:For at least`,
    atOnce: $localize`:@@featureAlerts-atOnce:At once`,
    noData: $localize`:@@featureAlerts-noData:Without values`,
    noDataIgnore: $localize`:@@featureAlerts-noDataIgnore:Keep the state`,
    noDataAlert: $localize`:@@featureAlerts-noDataAlert:Alert`,
    receivers: $localize`:@@featureAlerts-receivers:Send to`,
    receiversDefault: $localize`:@@featureAlerts-receiversDefault:Default channel`,
    receiversSelected: $localize`:@@featureAlerts-receiversSelected:Selected channels`,
    receiversNone: $localize`:@@featureAlerts-receiversNone:Nobody (only show it in the console)`,
    channels: $localize`:@@featureAlerts-channels:Channels`,
    noChannels: $localize`:@@featureAlerts-noChannels:No channels yet.`,
    reminder: $localize`:@@featureAlerts-reminder:Remind while active`,
    never: $localize`:@@featureAlerts-never:Never`,
    every: $localize`:@@featureAlerts-every:Every`,
  };

  readonly severities = Object.entries(severityLabels());
  readonly aggregations = Object.entries(aggregationLabels());
  readonly comparators = Object.entries(comparatorLabels());
  readonly duration = durationText;

  readonly groups = computed<DatasetGroup[]>(() => {
    const groups = new Map<string, DatasetGroup>();
    const add = (group: string, entry: AlertDataset): void => {
      const target = groups.get(group) ?? { label: group, options: [] };
      const current = alertValueText(entry.current, entry.unit);
      const label = datasetLabel(entry.ref, this.datasets());

      target.options.push({ key: datasetKey(entry.ref), label: current ? `${label} (${current})` : label });
      groups.set(group, target);
    };

    for (const entry of this.datasets()) {
      add(entry.group ?? (entry.ref.kind === 'meter' ? this.t.usage : this.t.server), entry);
    }

    const chosen = this.form().dataset;

    // The value of the alert stays selectable while the server does not report it.
    if (!this.datasets().some((entry) => datasetKey(entry.ref) === datasetKey(chosen))) {
      add(this.t.unavailable, { ref: chosen, label: '', group: null, unit: this.form().unit, current: null });
    }

    return [...groups.values()];
  });

  readonly channelItems = computed<FpcCheckPickerItem[]>(() =>
    this.channels().map((channel) => ({
      id: channel.id,
      label: channelName(channel),
      hint: channel.address,
    })),
  );

  selectedDataset(): string {
    return datasetKey(this.form().dataset);
  }

  setDataset(key: string): void {
    const form = this.form();
    const entry = this.datasets().find((dataset) => datasetKey(dataset.ref) === key);

    if (!entry) return;

    form.dataset = entry.ref;

    const unit = unitOf(entry.ref, this.datasets());

    // A threshold in another unit means something else.
    if (unit !== form.unit) {
      form.threshold = '';
      form.recoveryThreshold = '';
    }

    form.unit = unit;
  }

  setReceivers(value: string): void {
    this.form().receivers = value as AlertReceivers;
  }

  withUnit(label: string): string {
    const unit = thresholdUnit(this.form().unit);

    return unit ? `${label} (${unit})` : label;
  }

  recoveryValid(): boolean {
    return isRecoveryValid(this.form());
  }

  windows(): number[] {
    return withCurrent(ALERT_WINDOW_MINUTES, this.form().windowMinutes);
  }

  durations(): number[] {
    return withCurrent(ALERT_FOR_MINUTES, this.form().forMinutes);
  }

  reminders(): number[] {
    return ALERT_REMINDER_MINUTES;
  }

  same(option: string | number, value: string | number): boolean {
    return String(option) === String(value);
  }
}
