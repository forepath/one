import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CustomerSelectDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormFieldComponent,
  type FpcMenuItem,
  FpcPageHeaderComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY, toastContributorFeedback } from '@forepath/shared/frontend/util-contributor-ui';

import { InterconnectNetworkFormModalComponent } from '../../components/interconnect-network-form-modal/interconnect-network-form-modal.component';
import { ADMIN_LIST_LIMIT, INTERCONNECT_ADMIN_ROUTE_DATA_KEY } from '../../constants/interconnect.constants';
import { modeLabels, transportLabels } from '../../labels/interconnect.labels';
import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import { InterconnectLookupsFacade } from '../../state/interconnect-lookups/interconnect-lookups.facade';
import type { InterconnectNetwork, InterconnectNetworkDetail } from '../../types/interconnect.types';
import { networksPageLink } from '../../utils/interconnect-links.utils';

/**
 * Networks area (customer `/addons/networks`, admin `/administration/extensions/networks`): the private networks with their address
 * ranges, members, links and peerings. Customers create networks here; admins see every customer's networks.
 */
@Component({
  selector: 'decabill-interconnect-networks-page',
  imports: [
    CommonModule,
    CustomerSelectDirective,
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
  private readonly lookups = inject(InterconnectLookupsFacade);
  private readonly notify = inject(NOTIFY);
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
    backToDashboard: $localize`:@@interconnect-backToDashboard:Back to dashboard`,
    title: $localize`:@@interconnect-pageTitle:Networks`,
    adminTitle: $localize`:@@interconnect-adminPageTitle:Networks`,
    search: $localize`:@@interconnect-search:Search`,
    create: $localize`:@@interconnect-createNetwork:Create network`,
    empty: $localize`:@@interconnect-noNetworks:No networks yet.`,
    readOnly: $localize`:@@interconnect-readOnly:Private networks are read-only for your account.`,
    serviceRequired: $localize`:@@interconnect-serviceRequired:You can already create networks. Add the Interconnect add-on to a service to connect servers and devices.`,
    limitReached: $localize`:@@interconnect-networkLimitReached:You have reached the maximum number of networks.`,
    colName: $localize`:@@interconnect-colName:Name`,
    colRange: $localize`:@@interconnect-colRange:Address range`,
    colMode: $localize`:@@interconnect-colMode:Routing`,
    colMembers: $localize`:@@interconnect-colMembers:Members`,
    colLinks: $localize`:@@interconnect-colLinksUp:Links up`,
    colPeerings: $localize`:@@interconnect-colPeerings:Peerings`,
    colTransport: $localize`:@@interconnect-colTransport:Transport`,
    colOwner: $localize`:@@interconnect-colOwner:Customer`,
    open: $localize`:@@interconnect-open:Open`,
    delete: $localize`:@@interconnect-deleteNetwork:Delete network`,
    deleteText: $localize`:@@interconnect-deleteNetworkText:Every member leaves the network and all its links, subnets, rules and peerings are removed from the servers.`,
    deleted: $localize`:@@interconnect-networkDeleted:The network was deleted.`,
    created: $localize`:@@interconnect-networkCreated:The network was created.`,
    filterCustomer: $localize`:@@interconnect-filterCustomer:Customer`,
  };

  readonly owners = toSignal(this.lookups.ownerEmails$, { initialValue: {} as Readonly<Record<string, string>> });
  private readonly requestedOwners = new Set<string>();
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

  readonly rowMenu = (row: InterconnectNetwork): FpcMenuItem[] => [
    { id: 'open', label: this.t.open, icon: 'box-arrow-up-right' },
    ...(this.adminMode || !row.readOnly
      ? [{ id: 'delete', label: this.t.delete, icon: 'trash', danger: true, dividerBefore: true }]
      : []),
  ];

  ngOnInit(): void {
    this.facade.enterNetworks(this.adminMode, this.adminMode ? { limit: ADMIN_LIST_LIMIT } : undefined);
  }

  detailLink(networkId: string): string[] {
    return [...networksPageLink(this.adminMode), networkId];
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
    const userIds = [...new Set(networks.map((network) => network.userId))].filter(
      (userId) => userId && !this.requestedOwners.has(userId),
    );

    if (!userIds.length) return;

    for (const userId of userIds) this.requestedOwners.add(userId);

    this.lookups.loadOwners(userIds);
  }
}
