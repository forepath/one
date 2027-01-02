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
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  type FpcPageQuery,
  fpcServerPaging,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { deliveryErrorText } from '../../labels/alert-errors.labels';
import { endReasonText } from '../../labels/alert-manager.labels';
import { incidentState } from '../../labels/alert-states.labels';
import { AlertManagerFacade } from '../../state/alert-manager/alert-manager.facade';
import type { AlertIncident } from '../../types/alert-manager.types';
import { localizedRuleName } from '../../utils/alert-rule-name.utils';
import { alertValueText } from '../../utils/alert-values.utils';

/** Past and running alerts of one service (tab) or of all services (page). */
@Component({
  selector: 'decabill-alert-history',
  imports: [
    CustomerSelectDirective,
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
  private readonly facade = inject(AlertManagerFacade);
  private readonly locale = inject(LOCALE_ID);

  readonly adminMode = input(false);
  /** One service only (service tab). */
  readonly itemId = input<string | null>(null);
  /** Admin page: only this customer. */
  readonly userId = model('');

  readonly t = {
    title: $localize`:@@alert-manager-history:History`,
    empty: $localize`:@@alert-manager-noHistory:No alerts so far.`,
    customer: $localize`:@@alert-manager-customer:Customer`,
    status: $localize`:@@alert-manager-status:Status`,
    all: $localize`:@@alert-manager-all:All`,
    firing: $localize`:@@alert-manager-stateFiring:Active`,
    resolved: $localize`:@@alert-manager-incidentResolved:Ended`,
    alert: $localize`:@@alert-manager-alert:Alert`,
    service: $localize`:@@alert-manager-service:Service`,
    started: $localize`:@@alert-manager-started:Started`,
    ended: $localize`:@@alert-manager-ended:Ended at`,
    value: $localize`:@@alert-manager-value:Value`,
    threshold: $localize`:@@alert-manager-threshold:Threshold`,
    reason: $localize`:@@alert-manager-endReason:Reason for the end`,
    messages: $localize`:@@alert-manager-messages:Messages`,
    messagesNone: $localize`:@@alert-manager-messagesNone:Not sent`,
    messagesQueued: $localize`:@@alert-manager-messagesQueued:Being sent`,
    messagesSent: $localize`:@@alert-manager-messagesSent:Sent`,
  };

  private readonly incidents = toSignal(this.facade.list$('incidents'));
  readonly rows = computed(() => this.incidents()?.items ?? []);
  readonly total = computed(() => this.incidents()?.total ?? 0);
  readonly loading = computed(() => this.incidents()?.isLoading ?? false);
  readonly error = computed(() => this.incidents()?.error ?? null);
  readonly filtersOpen = signal(false);
  readonly status = signal('');
  readonly showCustomer = computed(() => this.adminMode() && !this.itemId());
  readonly filtersActive = computed(() => (this.status() ? 1 : 0) + (this.showCustomer() && this.userId() ? 1 : 0));

  readonly paging = fpcServerPaging((query) => this.load(query), {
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

  constructor() {
    inject(DestroyRef).onDestroy(() => this.facade.clearLists('incidents'));
  }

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

  private load(query: FpcPageQuery): void {
    this.facade.load({
      kind: 'incidents',
      adminMode: this.adminMode(),
      query: {
        itemId: this.itemId(),
        userId: this.userId(),
        status: this.status(),
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      },
    });
  }

  private date(value: string | null): string {
    return value ? formatDate(value, 'medium', this.locale) : '';
  }
}
