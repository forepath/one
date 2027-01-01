import { formatDate } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  LOCALE_ID,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import type { Subscription } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import { dbServerPaging, type DbPageQuery } from '../../../shared/server-paging';
import {
  alertErrorMessage,
  alertValueText,
  deliveryErrorText,
  endReasonText,
  incidentState,
  localizedRuleName,
} from '../alert-manager.labels';
import { AlertManagerService } from '../alert-manager.service';
import type { AlertIncident } from '../alert-manager.types';

/** Past and running alerts of one service (tab) or of all services (page). */
@Component({
  selector: 'framework-alert-history',
  standalone: true,
  imports: [
    BillingAdminUserSelectComponent,
    FormsModule,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
  ],
  templateUrl: './alert-history.component.html',
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AlertHistoryComponent {
  private readonly service = inject(AlertManagerService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = input(false);
  /** One service only (service tab). */
  readonly itemId = input<string | null>(null);
  /** Admin page: only this customer. */
  readonly userId = model('');

  readonly t = {
    title: $localize`:@@featureAlerts-history:History`,
    empty: $localize`:@@featureAlerts-noHistory:No alerts so far.`,
    customer: $localize`:@@featureAlerts-customer:Customer`,
    status: $localize`:@@featureAlerts-status:Status`,
    all: $localize`:@@featureAlerts-all:All`,
    firing: $localize`:@@featureAlerts-stateFiring:Active`,
    resolved: $localize`:@@featureAlerts-incidentResolved:Ended`,
    alert: $localize`:@@featureAlerts-alert:Alert`,
    service: $localize`:@@featureAlerts-service:Service`,
    started: $localize`:@@featureAlerts-started:Started`,
    ended: $localize`:@@featureAlerts-ended:Ended at`,
    value: $localize`:@@featureAlerts-value:Value`,
    threshold: $localize`:@@featureAlerts-threshold:Threshold`,
    reason: $localize`:@@featureAlerts-endReason:Reason for the end`,
    messages: $localize`:@@featureAlerts-messages:Messages`,
    messagesNone: $localize`:@@featureAlerts-messagesNone:Not sent`,
    messagesQueued: $localize`:@@featureAlerts-messagesQueued:Being sent`,
    messagesSent: $localize`:@@featureAlerts-messagesSent:Sent`,
  };

  readonly rows = signal<AlertIncident[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly filtersOpen = signal(false);
  readonly status = signal('');
  readonly showCustomer = computed(() => this.adminMode() && !this.itemId());
  readonly filtersActive = computed(() => (this.status() ? 1 : 0) + (this.showCustomer() && this.userId() ? 1 : 0));
  private request: Subscription | null = null;

  readonly paging = dbServerPaging((query) => this.load(query), {
    filters: () => [this.itemId(), this.userId(), this.status(), this.adminMode()],
  });

  readonly columns = computed<FpcTableColumn<AlertIncident>[]>(() => [
    {
      id: 'state',
      label: this.t.status,
      type: 'state',
      value: (row) => incidentState(row).label,
      state: (row) => incidentState(row),
    },
    {
      id: 'alert',
      label: this.t.alert,
      value: (row) => localizedRuleName(row.ruleName, row.ruleNameDe, this.locale),
      required: true,
    },
    ...(this.itemId()
      ? []
      : [{ id: 'service', label: this.t.service, value: (row: AlertIncident) => row.serviceName }]),
    { id: 'started', label: this.t.started, value: (row) => this.date(row.startedAt) },
    { id: 'ended', label: this.t.ended, value: (row) => this.date(row.resolvedAt) },
    { id: 'value', label: this.t.value, value: (row) => alertValueText(row.value, row.unit), align: 'end' },
    { id: 'threshold', label: this.t.threshold, value: (row) => alertValueText(row.threshold, row.unit), align: 'end' },
    { id: 'reason', label: this.t.reason, value: (row) => endReasonText(row.endReason) },
    { id: 'messages', label: this.t.messages, value: (row) => this.messagesText(row) },
  ]);

  reload(): void {
    this.paging.reload();
  }

  clearFilters(): void {
    this.status.set('');
    this.userId.set('');
  }

  /** Failures first: they are what needs attention. */
  messagesText(row: AlertIncident): string {
    const problem = row.messages.find((message) => message.status === 'failed' || message.status === 'skipped');

    if (problem) return deliveryErrorText(problem.error);

    if (row.messages.length === 0) return this.t.messagesNone;

    return row.messages.some((message) => message.status === 'queued') ? this.t.messagesQueued : this.t.messagesSent;
  }

  private load(query: DbPageQuery): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.request = this.service
      .incidents(
        {
          itemId: this.itemId(),
          userId: this.userId(),
          status: this.status(),
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
        },
        this.adminMode(),
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.loading.set(false);
          this.error.set(null);
          this.rows.set(page.items);
          this.total.set(page.total);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(alertErrorMessage(error));
        },
      });
  }

  private date(value: string | null): string {
    return value ? formatDate(value, 'medium', this.locale) : '';
  }
}
