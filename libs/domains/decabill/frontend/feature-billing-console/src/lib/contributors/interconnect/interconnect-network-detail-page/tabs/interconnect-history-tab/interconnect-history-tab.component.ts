import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { changeKindLabels, changeStatusBadge } from '../../../interconnect.labels';
import type { InterconnectChange, InterconnectNetworkDetail } from '../../../interconnect.types';
import { memberNames } from '../../../interconnect.utils';
import { InterconnectFacade } from '../../../state/interconnect.facade';

/** Change history of a network (configuration changes and host syncs). */
@Component({
  // Flex child of the tab body: the table fills the tab, so its empty state centres vertically.
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'framework-interconnect-history-tab',
  standalone: true,
  imports: [
    CommonModule,
    FpcAlertComponent,
    FpcDataTableComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './interconnect-history-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectHistoryTabComponent {
  private readonly facade = inject(InterconnectFacade);

  readonly detail = input.required<InterconnectNetworkDetail>();

  readonly sections = toSignal(this.facade.sections$, { initialValue: null });
  readonly sectionLoading = toSignal(this.facade.sectionLoading$, { initialValue: null });
  readonly sectionErrors = toSignal(this.facade.sectionErrors$, { initialValue: {} });
  readonly kindLabels = changeKindLabels();

  readonly t = {
    title: $localize`:@@featureInterconnect-tabHistory:History`,
    empty: $localize`:@@featureInterconnect-noChanges:No changes yet.`,
    colState: $localize`:@@featureInterconnect-colState:State`,
    colChange: $localize`:@@featureInterconnect-colChange:Change`,
    colMember: $localize`:@@featureInterconnect-colMember:Member`,
    colDate: $localize`:@@featureInterconnect-colDate:Date`,
    colBy: $localize`:@@featureInterconnect-colBy:By`,
    colError: $localize`:@@featureInterconnect-colError:Error`,
    admin: $localize`:@@featureInterconnect-byAdmin:Administrator`,
    customer: $localize`:@@featureInterconnect-byCustomer:Customer or system`,
  };

  readonly changes = computed(() => this.sections()?.history ?? []);
  readonly loading = computed(() => !!this.sectionLoading()?.history && !this.sections()?.history);
  readonly error = computed(() => (this.sectionErrors() as Record<string, string | undefined>)['history'] ?? null);
  readonly names = computed(() => memberNames(this.detail().members));

  readonly columns: FpcTableColumn<InterconnectChange>[] = [
    { id: 'state', label: this.t.colState, type: 'state', state: (change) => changeStatusBadge(change.status) },
    {
      id: 'kind',
      label: this.t.colChange,
      value: (change) => this.kindLabels[change.kind] ?? change.kind,
      required: true,
    },
    {
      id: 'member',
      label: this.t.colMember,
      value: (change) => (change.memberId ? (this.names().get(change.memberId) ?? '-') : ''),
      priority: 2,
    },
    { id: 'createdAt', label: this.t.colDate, value: (change) => change.createdAt },
    {
      id: 'by',
      label: this.t.colBy,
      value: (change) => (change.asAdmin ? this.t.admin : this.t.customer),
      priority: 3,
    },
    { id: 'error', label: this.t.colError, value: (change) => change.error ?? '', priority: 2 },
  ];
}
