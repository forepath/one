import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormFieldComponent,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { catchError, of } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../../../billing-admin-user-select/billing-admin-user-select.component';
import { toastContributorFeedback } from '../../contributor-feedback';
import { contributorPageLink } from '../../contributor-ui.registry';
import { InterconnectNetworkFormModalComponent } from '../interconnect-network-form-modal/interconnect-network-form-modal.component';
import { INTERCONNECT_ADMIN_ROUTE_DATA_KEY, INTERCONNECT_NETWORKS_PAGE_ID } from '../interconnect.constants';
import { modeLabels, transportLabels } from '../interconnect.labels';
import type { InterconnectNetwork, InterconnectNetworkDetail } from '../interconnect.types';
import { InterconnectFacade } from '../state/interconnect.facade';

/** Most networks the admin list loads at once (searched in the browser). */
const ADMIN_LIST_LIMIT = 200;

/**
 * Networks area (customer `/addons/networks`, admin `/administration/extensions/networks`): the private networks with their address
 * ranges, members, links and peerings. Customers create networks here; admins see every customer's networks.
 */
@Component({
  selector: 'framework-interconnect-networks-page',
  standalone: true,
  imports: [
    CommonModule,
    BillingAdminUserSelectComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormFieldComponent,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
    InterconnectNetworkFormModalComponent,
    RouterLink,
  ],
  templateUrl: './interconnect-networks-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectNetworksPageComponent implements OnInit {
  private readonly facade = inject(InterconnectFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = this.route.snapshot.data?.[INTERCONNECT_ADMIN_ROUTE_DATA_KEY] === true;
  readonly modeLabels = modeLabels();
  readonly transportLabels = transportLabels();

  readonly networks = toSignal(this.facade.networks$, { initialValue: [] as InterconnectNetwork[] });
  readonly limits = toSignal(this.facade.limits$, { initialValue: null });
  readonly loading = toSignal(this.facade.listLoading$, { initialValue: false });
  readonly error = toSignal(this.facade.listError$, { initialValue: null as string | null });
  readonly readOnly = toSignal(this.facade.readOnly$, { initialValue: false });
  private readonly list = toSignal(this.facade.list$, { initialValue: null });
  readonly serviceRequired = computed(() => !this.adminMode && !!this.list()?.serviceRequired);
  readonly pending = toSignal(this.facade.pending$, { initialValue: null });

  readonly t = {
    backToDashboard: $localize`:@@featureInterconnect-backToDashboard:Back to dashboard`,
    title: $localize`:@@featureInterconnect-pageTitle:Networks`,
    adminTitle: $localize`:@@featureInterconnect-adminPageTitle:Networks`,
    search: $localize`:@@featureInterconnect-search:Search`,
    create: $localize`:@@featureInterconnect-createNetwork:Create network`,
    empty: $localize`:@@featureInterconnect-noNetworks:No networks yet.`,
    readOnly: $localize`:@@featureInterconnect-readOnly:Private networks are read-only for your account.`,
    serviceRequired: $localize`:@@featureInterconnect-serviceRequired:You can already create networks. Add the Interconnect add-on to a service to connect servers and devices.`,
    limitReached: $localize`:@@featureInterconnect-networkLimitReached:You have reached the maximum number of networks.`,
    colName: $localize`:@@featureInterconnect-colName:Name`,
    colRange: $localize`:@@featureInterconnect-colRange:Address range`,
    colMode: $localize`:@@featureInterconnect-colMode:Routing`,
    colMembers: $localize`:@@featureInterconnect-colMembers:Members`,
    colLinks: $localize`:@@featureInterconnect-colLinksUp:Links up`,
    colPeerings: $localize`:@@featureInterconnect-colPeerings:Peerings`,
    colTransport: $localize`:@@featureInterconnect-colTransport:Transport`,
    colOwner: $localize`:@@featureInterconnect-colOwner:Customer`,
    open: $localize`:@@featureInterconnect-open:Open`,
    delete: $localize`:@@featureInterconnect-deleteNetwork:Delete network`,
    deleteText: $localize`:@@featureInterconnect-deleteNetworkText:Every member leaves the network and all its links, subnets, rules and peerings are removed from the servers.`,
    deleted: $localize`:@@featureInterconnect-networkDeleted:The network was deleted.`,
    created: $localize`:@@featureInterconnect-networkCreated:The network was created.`,
    filterCustomer: $localize`:@@featureInterconnect-filterCustomer:Customer`,
  };

  readonly owners = signal<Record<string, string>>({});
  readonly userFilter = signal('');
  readonly filtersOpen = signal(false);
  /** Draft of the customer filter in the filter panel. */
  userFilterDraft = '';
  readonly searchQuery = signal('');
  readonly createOpen = signal(false);
  readonly confirmOpen = signal(false);
  private deleteTarget: InterconnectNetwork | null = null;

  readonly canCreate = computed(() => {
    const limits = this.limits();

    return !this.adminMode && !this.readOnly() && (!limits || limits.maxNetworks > this.networks().length);
  });
  readonly limitReached = computed(() => {
    const limits = this.limits();

    return !this.adminMode && !!limits && this.networks().length >= limits.maxNetworks;
  });

  readonly columns: FpcTableColumn<InterconnectNetwork>[] = [
    { id: 'name', label: this.t.colName, value: (row) => row.name, required: true },
    {
      id: 'range',
      label: this.t.colRange,
      value: (row) => [row.ipv4Cidr, row.ipv6Cidr].filter(Boolean).join(', '),
      mono: true,
    },
    { id: 'mode', label: this.t.colMode, value: (row) => this.modeLabels[row.mode] ?? row.mode },
    { id: 'members', label: this.t.colMembers, value: (row) => row.memberCount, align: 'end' },
    { id: 'links', label: this.t.colLinks, value: (row) => `${row.linksUp} / ${row.linkCount}`, align: 'end' },
    { id: 'peerings', label: this.t.colPeerings, value: (row) => row.peeringCount, align: 'end', priority: 2 },
    {
      id: 'transport',
      label: this.t.colTransport,
      value: (row) => this.transportLabels[row.defaultTransport] ?? row.defaultTransport,
      hidden: true,
    },
    ...(this.adminMode
      ? [
          {
            id: 'owner',
            label: this.t.colOwner,
            value: (row: InterconnectNetwork) => this.owners()[row.userId] ?? '',
          },
        ]
      : []),
  ];

  readonly rowMenu = (row: InterconnectNetwork): FpcMenuItem[] => [
    { id: 'open', label: this.t.open, icon: 'box-arrow-up-right' },
    ...(this.adminMode || !row.readOnly
      ? [{ id: 'delete', label: this.t.delete, icon: 'trash', danger: true, dividerBefore: true }]
      : []),
  ];

  constructor() {
    toastContributorFeedback({
      notify: this.notify,
      destroyRef: this.destroyRef,
      error$: this.facade.actionError$,
      clear: () => this.facade.dismissFeedback(),
      inline: () => this.createOpen(),
    });
    this.facade.lastResult$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((last) => {
      if (last?.mutation.type === 'createNetwork') {
        this.notify.success(this.t.created);
        this.facade.dismissFeedback();
        this.createOpen.set(false);

        const detail = last.result as InterconnectNetworkDetail | null;

        if (detail?.id) void this.router.navigate(this.detailLink(detail.id));
      } else if (last?.mutation.type === 'deleteNetwork') {
        this.notify.success(this.t.deleted);
        this.facade.dismissFeedback();
      }
    });
    this.facade.networks$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((networks) => {
      if (this.adminMode) this.resolveOwners(networks);
    });
  }

  ngOnInit(): void {
    this.facade.enterNetworks(this.adminMode, this.adminMode ? { limit: ADMIN_LIST_LIMIT } : undefined);
  }

  detailLink(networkId: string): string[] {
    return [...contributorPageLink(this.adminMode ? 'admin' : 'customer', INTERCONNECT_NETWORKS_PAGE_ID), networkId];
  }

  reload(): void {
    this.facade.reloadNetworks();
  }

  /** Admin filter panel: the customer filter applies on "Apply", clears on "Reset". */
  applyFilters(): void {
    this.onUserFilter(this.userFilterDraft.trim());
    this.filtersOpen.set(false);
  }

  /** Picking (or clearing) a customer in the drawer applies at once, like the drawer's other fields. */
  onCustomerPicked(userId: string): void {
    this.userFilterDraft = userId ?? '';
    this.onUserFilter(this.userFilterDraft.trim());
  }

  clearFilters(): void {
    this.userFilterDraft = '';
    this.onUserFilter('');
  }

  onUserFilter(userId: string): void {
    this.userFilter.set(userId);
    this.facade.reloadNetworks({ limit: ADMIN_LIST_LIMIT, ...(userId ? { userId } : {}) });
  }

  openNetwork(row: InterconnectNetwork): void {
    void this.router.navigate(this.detailLink(row.id));
  }

  onRowAction(row: InterconnectNetwork, action: string): void {
    if (action === 'open') {
      this.openNetwork(row);
    } else if (action === 'delete') {
      this.deleteTarget = row;
      this.confirmOpen.set(true);
    }
  }

  confirmDelete(): void {
    const target = this.deleteTarget;

    this.confirmOpen.set(false);
    this.deleteTarget = null;

    if (target) this.facade.mutate({ type: 'deleteNetwork', networkId: target.id });
  }

  cancelDelete(): void {
    this.confirmOpen.set(false);
    this.deleteTarget = null;
  }

  /** Customer emails of the admin list (looked up once per customer). */
  private resolveOwners(networks: readonly InterconnectNetwork[]): void {
    const known = this.owners();

    for (const userId of new Set(networks.map((network) => network.userId))) {
      if (!userId || known[userId] !== undefined) continue;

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
