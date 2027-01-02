import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CONTAINER_SWARMS_PAGE_ID } from '@decabill/container-manager-api';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import { contributorPageLink } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormFieldComponent,
  FpcPageHeaderComponent,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { catchError, interval, of, type Subscription } from 'rxjs';

import { SwarmFormModalComponent } from '../../components/swarm-form-modal/swarm-form-modal.component';
import { CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY } from '../../constants/container-manager.constants';
import { containersErrorMessage, swarmStates } from '../../labels/container-swarms.labels';
import { SwarmsFacade } from '../../state/swarms/swarms.facade';
import type { Swarm, SwarmDetail } from '../../types/container-swarms.types';

const POLL_MS = 15_000;

/** Every swarm of the customer (staff: of all customers), also those that are only planned. */
@Component({
  selector: 'decabill-container-swarms-page',
  imports: [
    CustomerSelectDirective,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormFieldComponent,
    FpcPageHeaderComponent,
    RouterLink,
    SwarmFormModalComponent,
  ],
  templateUrl: './swarms-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwarmsPageComponent implements OnInit {
  private readonly facade = inject(SwarmsFacade);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = inject(ActivatedRoute).snapshot.data?.[CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY] === true;

  readonly t = {
    backToDashboard: $localize`:@@container-manager-swarm-backToDashboard:Back to dashboard`,
    title: $localize`:@@container-manager-swarm-pageTitle:Swarms`,
    search: $localize`:@@container-manager-swarm-search:Search`,
    create: $localize`:@@container-manager-swarm-create:Create swarm`,
    empty: $localize`:@@container-manager-swarm-noSwarms:No swarms yet.`,
    open: $localize`:@@container-manager-swarm-open:Open`,
    customer: $localize`:@@container-manager-swarm-customer:Customer`,
  };

  readonly swarms = signal<Swarm[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly query = signal('');
  readonly createOpen = signal(false);
  readonly filtersOpen = signal(false);
  readonly userFilter = signal('');
  private readonly owners = signal<Record<string, string>>({});
  private request?: Subscription;
  private readonly states = swarmStates();
  readonly columns: FpcTableColumn<Swarm>[] = [
    {
      id: 'state',
      label: $localize`:@@container-manager-swarm-colState:State`,
      type: 'state',
      state: ({ state }) => this.states[state],
    },
    {
      id: 'name',
      label: $localize`:@@container-manager-swarm-name:Name`,
      value: ({ name }) => name,
      required: true,
    },
    {
      id: 'network',
      label: $localize`:@@container-manager-swarm-network:Network`,
      value: ({ networkName }) => networkName ?? '-',
    },
    {
      id: 'nodes',
      label: $localize`:@@container-manager-swarm-colNodesReady:Servers ready`,
      value: ({ readyCount, nodeCount }) => `${readyCount} / ${nodeCount}`,
      align: 'end',
    },
    {
      id: 'managers',
      label: $localize`:@@container-manager-swarm-managers:Managers`,
      value: ({ managerCount }) => managerCount,
      align: 'end',
    },
    {
      id: 'stacks',
      label: $localize`:@@container-manager-swarm-tabStacks:Stacks`,
      value: ({ stackCount }) => stackCount,
      align: 'end',
      priority: 2,
    },
    ...(this.adminMode
      ? [{ id: 'owner', label: this.t.customer, value: ({ userId }: Swarm) => this.owners()[userId ?? ''] ?? '' }]
      : []),
  ];

  constructor() {
    interval(POLL_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

  readonly rowMenu = (): FpcMenuItem[] => [{ id: 'open', label: this.t.open, icon: 'box-arrow-up-right' }];

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.load();
  }

  filterCustomer(userId: string): void {
    this.userFilter.set(userId ?? '');
    this.reload();
  }

  open(swarm: Pick<Swarm, 'id'>): void {
    void this.router.navigate([
      ...contributorPageLink(this.adminMode ? 'admin' : 'customer', CONTAINER_SWARMS_PAGE_ID),
      swarm.id,
    ]);
  }

  onCreated(swarm: SwarmDetail): void {
    this.open(swarm);
  }

  private load(): void {
    this.request?.unsubscribe();
    this.request = this.facade
      .list(this.adminMode, this.userFilter())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ items }) => {
          this.loading.set(false);
          this.error.set(null);
          this.swarms.set(items);

          if (this.adminMode) this.resolveOwners(items);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.error.set(containersErrorMessage(error));
        },
      });
  }

  /** Customer emails, looked up once each. */
  private resolveOwners(swarms: readonly Swarm[]): void {
    for (const userId of new Set(swarms.map((swarm) => swarm.userId))) {
      if (!userId || this.owners()[userId] !== undefined) continue;

      this.owners.update((owners) => ({ ...owners, [userId]: '' }));
      this.facade
        .findOwnerEmail(userId)
        .pipe(
          catchError(() => of(null)),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((email) => {
          if (email) this.owners.update((owners) => ({ ...owners, [userId]: email }));
        });
    }
  }
}
