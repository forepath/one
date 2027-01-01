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

import { volumeReasonLabels } from '../../../container-swarm-volumes.labels';
import { changeKindLabels, changeSubject, containersErrorMessage } from '../../../container-swarms.labels';
import { ContainerSwarmsService } from '../../../container-swarms.service';
import type { SwarmChange, SwarmDetail } from '../../../container-swarms.types';

/** What was changed on a swarm, when and by whom. */
@Component({
  host: { class: 'd-flex flex-column flex-grow-1 min-h-0' },
  selector: 'framework-swarm-history-tab',
  standalone: true,
  imports: [FpcDataTableComponent, FpcDatePipe, FpcEmptyStateComponent, FpcTableCellDirective],
  templateUrl: './swarm-history-tab.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SwarmHistoryTabComponent {
  private readonly service = inject(ContainerSwarmsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly swarm = input.required<SwarmDetail>();
  readonly adminMode = input(false);

  readonly changes = signal<SwarmChange[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly title = $localize`:@@featureContainerSwarm-tabHistory:History`;
  readonly empty = $localize`:@@featureContainerSwarm-noHistory:No changes yet.`;
  private readonly kinds = changeKindLabels();
  private readonly reasons: Record<string, string> = volumeReasonLabels();
  private readonly by = {
    system: $localize`:@@featureContainerSwarm-bySystem:System`,
    admin: $localize`:@@featureContainerSwarm-byAdmin:Administrator`,
    customer: $localize`:@@featureContainerSwarm-customer:Customer`,
  };
  private request?: Subscription;

  readonly columns: FpcTableColumn<SwarmChange>[] = [
    {
      id: 'state',
      label: $localize`:@@featureContainerSwarm-colState:State`,
      type: 'state',
      state: ({ status }) =>
        status === 'done'
          ? { label: $localize`:@@featureContainerSwarm-changeDone:Done`, tone: 'success' }
          : { label: $localize`:@@featureContainerSwarm-stateFailed:Failed`, tone: 'danger' },
    },
    {
      id: 'kind',
      label: $localize`:@@featureContainerSwarm-colChange:Change`,
      value: ({ kind }) => this.kinds[kind] ?? kind,
      required: true,
    },
    { id: 'subject', label: $localize`:@@featureContainerSwarm-colSubject:Affected`, value: changeSubject },
    {
      id: 'createdAt',
      label: $localize`:@@featureContainerSwarm-colDate:Date`,
      value: ({ createdAt }) => createdAt,
    },
    {
      id: 'by',
      label: $localize`:@@featureContainerSwarm-colBy:By`,
      value: ({ actorUserId, asAdmin }) => (asAdmin ? this.by.admin : actorUserId ? this.by.customer : this.by.system),
      priority: 3,
    },
    {
      id: 'error',
      label: $localize`:@@featureContainerSwarm-colError:Error`,
      value: ({ error }) => (error ? (this.reasons[error] ?? error) : ''),
    },
  ];

  constructor() {
    // Every refresh of the swarm refreshes its history.
    effect(() => this.load(this.swarm().id));
  }

  private load(swarmId: string): void {
    this.request?.unsubscribe();
    this.request = this.service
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
