import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '@forepath/identity/frontend';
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

import { BillingAdminUserSelectComponent } from '../../../../billing-admin-user-select/billing-admin-user-select.component';
import { contributorPageLink } from '../../../contributor-ui.registry';
import { CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY, CONTAINER_SWARMS_PAGE_ID } from '../../container-manager.constants';
import { containersErrorMessage, swarmStates } from '../container-swarms.labels';
import { ContainerSwarmsService } from '../container-swarms.service';
import type { Swarm, SwarmDetail } from '../container-swarms.types';
import { SwarmFormModalComponent } from '../swarm-form-modal/swarm-form-modal.component';

const POLL_MS = 15_000;

/** Every swarm of the customer (staff: of all customers), also those that are only planned. */
@Component({
  selector: 'framework-container-swarms-page',
  standalone: true,
  imports: [
    BillingAdminUserSelectComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormFieldComponent,
    FpcPageHeaderComponent,
    RouterLink,
    SwarmFormModalComponent,
  ],
  templateUrl: './swarms-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SwarmsPageComponent implements OnInit {
  private readonly service = inject(ContainerSwarmsService);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = inject(ActivatedRoute).snapshot.data?.[CONTAINER_SWARMS_ADMIN_ROUTE_DATA_KEY] === true;

  readonly t = {
    backToDashboard: $localize`:@@featureContainerSwarm-backToDashboard:Back to dashboard`,
    title: $localize`:@@featureContainerSwarm-pageTitle:Swarms`,
    search: $localize`:@@featureContainerSwarm-search:Search`,
    create: $localize`:@@featureContainerSwarm-create:Create swarm`,
    empty: $localize`:@@featureContainerSwarm-noSwarms:No swarms yet.`,
    open: $localize`:@@featureContainerSwarm-open:Open`,
    customer: $localize`:@@featureContainerSwarm-customer:Customer`,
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
      label: $localize`:@@featureContainerSwarm-colState:State`,
      type: 'state',
      state: ({ state }) => this.states[state],
    },
    {
      id: 'name',
      label: $localize`:@@featureContainerSwarm-name:Name`,
      value: ({ name }) => name,
      required: true,
    },
    {
      id: 'network',
      label: $localize`:@@featureContainerSwarm-network:Network`,
      value: ({ networkName }) => networkName ?? '-',
    },
    {
      id: 'nodes',
      label: $localize`:@@featureContainerSwarm-colNodesReady:Servers ready`,
      value: ({ readyCount, nodeCount }) => `${readyCount} / ${nodeCount}`,
      align: 'end',
    },
    {
      id: 'managers',
      label: $localize`:@@featureContainerSwarm-managers:Managers`,
      value: ({ managerCount }) => managerCount,
      align: 'end',
    },
    {
      id: 'stacks',
      label: $localize`:@@featureContainerSwarm-tabStacks:Stacks`,
      value: ({ stackCount }) => stackCount,
      align: 'end',
      priority: 2,
    },
    ...(this.adminMode
      ? [{ id: 'owner', label: this.t.customer, value: ({ userId }: Swarm) => this.owners()[userId ?? ''] ?? '' }]
      : []),
  ];
  readonly rowMenu = (): FpcMenuItem[] => [{ id: 'open', label: this.t.open, icon: 'box-arrow-up-right' }];

  constructor() {
    interval(POLL_MS)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());
  }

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
    this.request = this.service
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
      this.auth
        .getUser(userId)
        .pipe(
          catchError(() => of(null)),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((user) => {
          if (user?.email) this.owners.update((owners) => ({ ...owners, [userId]: user.email }));
        });
    }
  }
}
