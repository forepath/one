import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
} from '@forepath/shared/frontend/ui-components';
import { NOTIFY, toastContributorFeedback } from '@forepath/shared/frontend/util-contributor-ui';

import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import type { NetworkConfirmation, NetworkIpsView } from '../../types/network-manager-tab.types';
import type { NetworkChange, NetworkManagerViewRef } from '../../types/network-manager.types';
import type { NetworkServiceRef } from '../../types/network-presets.types';
import { NetworkFirewallComponent } from '../network-firewall/network-firewall.component';
import { NetworkForwardingComponent } from '../network-forwarding/network-forwarding.component';
import { NetworkHistoryComponent } from '../network-history/network-history.component';
import { NetworkInterfaceComponent } from '../network-interface/network-interface.component';
import { NetworkIpsComponent } from '../network-ips/network-ips.component';
import { NetworkLinksComponent } from '../network-links/network-links.component';
import { NetworkManagerSidebarComponent } from '../network-manager-sidebar/network-manager-sidebar.component';
import { NetworkPolicyComponent } from '../network-policy/network-policy.component';
import { NetworkPortsComponent } from '../network-ports/network-ports.component';
import { NetworkRoutesComponent } from '../network-routes/network-routes.component';

/** Service tab: the list of everything that can be opened, and the view that is open. */
@Component({
  selector: 'decabill-network-manager-tab',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    NetworkFirewallComponent,
    NetworkForwardingComponent,
    NetworkHistoryComponent,
    NetworkInterfaceComponent,
    NetworkIpsComponent,
    NetworkLinksComponent,
    NetworkManagerSidebarComponent,
    NetworkPolicyComponent,
    NetworkPortsComponent,
    NetworkRoutesComponent,
  ],
  templateUrl: './network-manager-tab.component.html',
  styleUrl: './network-manager-tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkManagerTabComponent {
  private readonly facade = inject(NetworkManagerFacade);
  private readonly notify = inject(NOTIFY);

  readonly subscriptionId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly adminMode = input(false);

  protected readonly listTitle = $localize`:@@network-manager-listTitle:Network`;
  protected readonly showListLabel = $localize`:@@network-manager-showList:Network`;

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  protected readonly selected = toSignal(this.facade.selected$, { initialValue: null });
  protected readonly error = toSignal(this.facade.error$, { initialValue: null });
  protected readonly pendingChange = toSignal(this.facade.pendingChange$, { initialValue: null });
  protected readonly lastChange = toSignal(this.facade.lastChange$, { initialValue: null });
  protected readonly writable = toSignal(this.facade.writable$, { initialValue: false });
  protected readonly toolingMissing = toSignal(this.facade.toolingMissing$, { initialValue: false });
  /** Open IDS / IPS view; null while another entry is open. */
  protected readonly ipsView = computed<NetworkIpsView | null>(() => {
    const type = this.selected()?.type;

    return type === 'ips' || type === 'ips-blocked' || type === 'ips-allowlist' ? type : null;
  });
  /** The service of the tab, also for the views that load on their own (IDS / IPS, presets). */
  protected readonly serviceRef = computed<NetworkServiceRef>(
    () => ({ subscriptionId: this.subscriptionId(), itemId: this.itemId(), adminMode: this.adminMode() }),
    {
      equal: (a, b) => a.subscriptionId === b.subscriptionId && a.itemId === b.itemId && a.adminMode === b.adminMode,
    },
  );

  /** Mobile drawer; closed by default. Desktop always shows the list via CSS. */
  protected readonly sidebarOpen = signal(false);
  protected readonly confirmation = signal<NetworkConfirmation | null>(null);
  protected readonly confirmOpen = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);

    destroyRef.onDestroy(() => this.facade.clear());
    // Failed changes / tooling requests and finished changes are toasts; a pending rollback stays inline (state).
    toastContributorFeedback({
      notify: this.notify,
      destroyRef,
      error$: this.facade.actionError$,
      clear: () => this.dismissNotice(),
    });
    effect(() => {
      const { subscriptionId, itemId, adminMode } = this.serviceRef();

      if (subscriptionId && itemId) untracked(() => this.facade.enter(subscriptionId, itemId, adminMode));
    });
    effect(() => {
      const change = this.lastChange();

      if (change) untracked(() => this.showResult(change));
    });
  }

  protected open(ref: NetworkManagerViewRef): void {
    this.facade.select(ref);
    this.sidebarOpen.set(false);
  }

  protected toggleSidebar(): void {
    this.sidebarOpen.update((isOpen) => !isOpen);
  }

  protected dismissNotice(): void {
    this.facade.dismissNotice();
  }

  protected ask(confirmation: NetworkConfirmation): void {
    this.confirmation.set(confirmation);
    this.confirmOpen.set(true);
  }

  protected closeConfirmation(isConfirmed: boolean): void {
    const pending = this.confirmation();

    this.confirmOpen.set(false);
    this.confirmation.set(null);

    if (isConfirmed) pending?.run();
  }

  private showResult({ status }: Pick<NetworkChange, 'status'>): void {
    if (status === 'applied') {
      this.notify.success($localize`:@@network-manager-changeApplied:The change was applied.`);
      this.dismissNotice();
    } else if (status === 'rolled_back') {
      this.notify.error(
        $localize`:@@network-manager-noticeRolledBack:The server could not be reached after the change, so it restored the previous state.`,
      );
      this.dismissNotice();
    }
  }
}
