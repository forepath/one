import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcPageHeaderComponent,
  FpcTabComponent,
  FpcTabGroupComponent,
} from '@forepath/shared/frontend/ui-components';

import { toastContributorFeedback } from '../../contributor-feedback';
import { contributorPageLink } from '../../contributor-ui.registry';
import { InterconnectNetworkFormModalComponent } from '../interconnect-network-form-modal/interconnect-network-form-modal.component';
import { INTERCONNECT_ADMIN_ROUTE_DATA_KEY, INTERCONNECT_NETWORKS_PAGE_ID } from '../interconnect.constants';
import { modeLabels } from '../interconnect.labels';
import type { InterconnectMutationType, InterconnectNetworkSection } from '../interconnect.types';
import { InterconnectWarningPipe } from '../interconnect.warnings';
import { InterconnectFacade } from '../state/interconnect.facade';

import { InterconnectHistoryTabComponent } from './tabs/interconnect-history-tab/interconnect-history-tab.component';
import { InterconnectLinksTabComponent } from './tabs/interconnect-links-tab/interconnect-links-tab.component';
import { InterconnectMembersTabComponent } from './tabs/interconnect-members-tab/interconnect-members-tab.component';
import { InterconnectPeeringsTabComponent } from './tabs/interconnect-peerings-tab/interconnect-peerings-tab.component';
import { InterconnectPolicyTabComponent } from './tabs/interconnect-policy-tab/interconnect-policy-tab.component';
import { InterconnectRoutingTabComponent } from './tabs/interconnect-routing-tab/interconnect-routing-tab.component';
import { InterconnectSubnetsTabComponent } from './tabs/interconnect-subnets-tab/interconnect-subnets-tab.component';

export type InterconnectDetailTab = 'members' | 'links' | 'subnets' | 'policy' | 'routing' | 'peerings' | 'history';

export const INTERCONNECT_DETAIL_TABS: readonly InterconnectDetailTab[] = [
  'members',
  'links',
  'subnets',
  'policy',
  'routing',
  'peerings',
  'history',
];

/** Writes whose result a tab shows itself (config download, invitation token, pre-shared key): no generic toast. */
const SELF_REPORTED: ReadonlySet<InterconnectMutationType> = new Set([
  'addExternalMember',
  'createPeering',
  'rotatePsk',
  'deleteNetwork',
  'createNetwork',
]);

/**
 * One network: members (servers and external devices), links with their health, announced subnets, the traffic
 * policy, routing (static or OSPF / BGP), peerings with other customers' networks and the change history.
 */
@Component({
  selector: 'framework-interconnect-network-detail-page',
  standalone: true,
  imports: [
    CommonModule,
    InterconnectWarningPipe,
    RouterLink,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcEmptyStateComponent,
    FpcPageHeaderComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    InterconnectHistoryTabComponent,
    InterconnectLinksTabComponent,
    InterconnectMembersTabComponent,
    InterconnectNetworkFormModalComponent,
    InterconnectPeeringsTabComponent,
    InterconnectPolicyTabComponent,
    InterconnectRoutingTabComponent,
    InterconnectSubnetsTabComponent,
  ],
  templateUrl: './interconnect-network-detail-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectNetworkDetailPageComponent {
  private readonly facade = inject(InterconnectFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = this.route.snapshot.data?.[INTERCONNECT_ADMIN_ROUTE_DATA_KEY] === true;
  readonly listLink = contributorPageLink(this.adminMode ? 'admin' : 'customer', INTERCONNECT_NETWORKS_PAGE_ID);
  readonly modeLabels = modeLabels();
  readonly tabs = INTERCONNECT_DETAIL_TABS;

  readonly detail = toSignal(this.facade.detail$, { initialValue: null });
  readonly loading = toSignal(this.facade.detailLoading$, { initialValue: false });
  readonly error = toSignal(this.facade.detailError$, { initialValue: null as string | null });
  readonly editable = toSignal(this.facade.detailEditable$, { initialValue: false });
  readonly writable = toSignal(this.facade.detailWritable$, { initialValue: false });
  readonly pending = toSignal(this.facade.pending$, { initialValue: null });
  readonly activeTab = signal<InterconnectDetailTab>('members');
  readonly editOpen = signal(false);
  readonly deleteOpen = signal(false);

  readonly t = {
    back: $localize`:@@featureInterconnect-back:Back to networks`,
    edit: $localize`:@@featureInterconnect-editNetwork:Edit network`,
    delete: $localize`:@@featureInterconnect-deleteNetwork:Delete network`,
    deleteText: $localize`:@@featureInterconnect-deleteNetworkText:Every member leaves the network and all its links, subnets, rules and peerings are removed from the servers.`,
    readOnly: $localize`:@@featureInterconnect-readOnly:Private networks are read-only for your account.`,
    serviceRequired: $localize`:@@featureInterconnect-serviceRequired:You can already create networks. Add the Interconnect add-on to a service to connect servers and devices.`,
    saved: $localize`:@@featureInterconnect-saved:The change was saved. The servers are updated in the background.`,
    deleted: $localize`:@@featureInterconnect-networkDeleted:The network was deleted.`,
  };

  readonly tabLabels: Record<InterconnectDetailTab, string> = {
    members: $localize`:@@featureInterconnect-tabMembers:Members`,
    links: $localize`:@@featureInterconnect-tabLinks:Links`,
    subnets: $localize`:@@featureInterconnect-tabSubnets:Subnets`,
    policy: $localize`:@@featureInterconnect-tabPolicy:Policy`,
    routing: $localize`:@@featureInterconnect-tabRouting:Routing`,
    peerings: $localize`:@@featureInterconnect-tabPeerings:Peerings`,
    history: $localize`:@@featureInterconnect-tabHistory:History`,
  };

  readonly linksBadge = computed(() => {
    const detail = this.detail();

    return detail ? `${detail.linksUp}/${detail.linkCount}` : null;
  });

  constructor() {
    toastContributorFeedback({
      notify: this.notify,
      destroyRef: this.destroyRef,
      error$: this.facade.actionError$,
      clear: () => this.facade.dismissFeedback(),
      inline: () => this.editOpen(),
    });
    this.facade.lastResult$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((last) => {
      if (!last) return;

      if (last.mutation.type === 'deleteNetwork') {
        this.notify.success(this.t.deleted);
        this.facade.dismissFeedback();
        void this.router.navigate(this.listLink);
      } else if (!SELF_REPORTED.has(last.mutation.type)) {
        this.notify.success(this.t.saved);
        this.facade.dismissFeedback();
      }
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const networkId = params.get('networkId');

      if (networkId) this.facade.openNetwork(networkId, this.adminMode);
    });
    this.destroyRef.onDestroy(() => this.facade.closeNetwork());
  }

  onTabChange(id: string | null): void {
    if (!id || !(INTERCONNECT_DETAIL_TABS as readonly string[]).includes(id)) return;

    const tab = id as InterconnectDetailTab;

    this.activeTab.set(tab);

    if (tab === 'policy' || tab === 'routing' || tab === 'peerings' || tab === 'history') {
      this.facade.loadSection(tab as InterconnectNetworkSection);
    }
  }

  reload(): void {
    this.facade.reloadNetwork();
  }

  confirmDelete(): void {
    const detail = this.detail();

    this.deleteOpen.set(false);

    if (detail) this.facade.mutate({ type: 'deleteNetwork', networkId: detail.id });
  }
}
