import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import type { Subscription } from 'rxjs';

import { volumeReasonLabels } from '../../labels/container-swarm-volumes.labels';
import { changeKindLabels, changeSubject, containersErrorMessage } from '../../labels/container-swarms.labels';
import { SwarmsFacade } from '../../state/swarms/swarms.facade';
import type { SwarmChange, SwarmDetail } from '../../types/container-swarms.types';

/** What was changed on a swarm, when and by whom. */
@Component({
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'decabill-swarm-history-tab',
  imports: [FpcDataTableComponent, FpcDatePipe, FpcEmptyStateComponent, FpcTableCellDirective],
  templateUrl: './swarm-history-tab.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmHistoryTabComponent {
  private readonly facade = inject(SwarmsFacade);
  private readonly destroyRef = inject(DestroyRef);

  readonly swarm = input.required<SwarmDetail>();
  readonly adminMode = input(false);

  readonly changes = signal<SwarmChange[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly title = $localize`:@@container-manager-swarm-tabHistory:History`;
  readonly empty = $localize`:@@container-manager-swarm-noHistory:No changes yet.`;
  private readonly kinds = changeKindLabels();
  private readonly reasons: Record<string, string> = volumeReasonLabels();
  private readonly by = {
    system: $localize`:@@container-manager-swarm-bySystem:System`,
    admin: $localize`:@@container-manager-swarm-byAdmin:Administrator`,
    customer: $localize`:@@container-manager-swarm-customer:Customer`,
  };
  private request?: Subscription;

  readonly columns: FpcTableColumn<SwarmChange>[] = [
    {
      id: 'state',
      label: $localize`:@@container-manager-swarm-colState:State`,
      type: 'state',
      state: ({ status }) =>
        status === 'done'
          ? { label: $localize`:@@container-manager-swarm-changeDone:Done`, tone: 'success' }
          : { label: $localize`:@@container-manager-swarm-stateFailed:Failed`, tone: 'danger' },
    },
    {
      id: 'kind',
      label: $localize`:@@container-manager-swarm-colChange:Change`,
      value: ({ kind }) => this.kinds[kind] ?? kind,
      required: true,
    },
    { id: 'subject', label: $localize`:@@container-manager-swarm-colSubject:Affected`, value: changeSubject },
    {
      id: 'createdAt',
      label: $localize`:@@container-manager-swarm-colDate:Date`,
      value: ({ createdAt }) => createdAt,
    },
    {
      id: 'by',
      label: $localize`:@@container-manager-swarm-colBy:By`,
      value: ({ actorUserId, asAdmin }) => (asAdmin ? this.by.admin : actorUserId ? this.by.customer : this.by.system),
      priority: 3,
    },
    {
      id: 'error',
      label: $localize`:@@container-manager-swarm-colError:Error`,
      value: ({ error }) => (error ? (this.reasons[error] ?? error) : ''),
    },
  ];

  constructor() {
    // Every refresh of the swarm refreshes its history.
    effect(() => this.load(this.swarm().id));
  }

  private load(swarmId: string): void {
    this.request?.unsubscribe();
    this.request = this.facade
      .history(swarmId, this.adminMode())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (changes) => {
          this.loading.set(false);
          this.error.set(null);
          this.changes.set(changes);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(containersErrorMessage(error));
        },
      });
  }
}
