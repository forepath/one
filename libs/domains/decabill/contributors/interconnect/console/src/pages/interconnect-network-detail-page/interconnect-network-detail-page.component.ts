import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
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
import { NOTIFY, toastContributorFeedback } from '@forepath/shared/frontend/util-contributor-ui';

import { InterconnectHistoryTabComponent } from '../../components/interconnect-history-tab/interconnect-history-tab.component';
import { InterconnectLinksTabComponent } from '../../components/interconnect-links-tab/interconnect-links-tab.component';
import { InterconnectMembersTabComponent } from '../../components/interconnect-members-tab/interconnect-members-tab.component';
import { InterconnectNetworkFormModalComponent } from '../../components/interconnect-network-form-modal/interconnect-network-form-modal.component';
import { InterconnectPeeringsTabComponent } from '../../components/interconnect-peerings-tab/interconnect-peerings-tab.component';
import { InterconnectPolicyTabComponent } from '../../components/interconnect-policy-tab/interconnect-policy-tab.component';
import { InterconnectRoutingTabComponent } from '../../components/interconnect-routing-tab/interconnect-routing-tab.component';
import { InterconnectSubnetsTabComponent } from '../../components/interconnect-subnets-tab/interconnect-subnets-tab.component';
import {
  INTERCONNECT_ADMIN_ROUTE_DATA_KEY,
  INTERCONNECT_DETAIL_TABS,
  SELF_REPORTED,
} from '../../constants/interconnect.constants';
import { interconnectWarningText } from '../../labels/interconnect-warnings.labels';
import { modeLabels } from '../../labels/interconnect.labels';
import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import type { InterconnectDetailTab } from '../../types/interconnect-views.types';
import type { InterconnectNetworkSection } from '../../types/interconnect.types';
import { networksPageLink } from '../../utils/interconnect-links.utils';

/**
 * One network: members (servers and external devices), links with their health, announced subnets, the traffic
 * policy, routing (static or OSPF / BGP), peerings with other customers' networks and the change history.
 */
@Component({
  selector: 'decabill-interconnect-network-detail-page',
  imports: [
    CommonModule,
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
  private readonly notify = inject(NOTIFY);
  private readonly destroyRef = inject(DestroyRef);

  readonly adminMode = this.route.snapshot.data?.[INTERCONNECT_ADMIN_ROUTE_DATA_KEY] === true;
  readonly listLink = networksPageLink(this.adminMode);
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

  readonly warningText = interconnectWarningText;

  readonly t = {
    back: $localize`:@@interconnect-back:Back to networks`,
    edit: $localize`:@@interconnect-editNetwork:Edit network`,
    delete: $localize`:@@interconnect-deleteNetwork:Delete network`,
    deleteText: $localize`:@@interconnect-deleteNetworkText:Every member leaves the network and all its links, subnets, rules and peerings are removed from the servers.`,
    readOnly: $localize`:@@interconnect-readOnly:Private networks are read-only for your account.`,
    serviceRequired: $localize`:@@interconnect-serviceRequired:You can already create networks. Add the Interconnect add-on to a service to connect servers and devices.`,
    saved: $localize`:@@interconnect-saved:The change was saved. The servers are updated in the background.`,
    deleted: $localize`:@@interconnect-networkDeleted:The network was deleted.`,
  };

  readonly tabLabels: Record<InterconnectDetailTab, string> = {
    members: $localize`:@@interconnect-tabMembers:Members`,
    links: $localize`:@@interconnect-tabLinks:Links`,
    subnets: $localize`:@@interconnect-tabSubnets:Subnets`,
    policy: $localize`:@@interconnect-tabPolicy:Policy`,
    routing: $localize`:@@interconnect-tabRouting:Routing`,
    peerings: $localize`:@@interconnect-tabPeerings:Peerings`,
    history: $localize`:@@interconnect-tabHistory:History`,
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
