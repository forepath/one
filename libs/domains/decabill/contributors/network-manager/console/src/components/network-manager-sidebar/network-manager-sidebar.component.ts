import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcEmptyStateComponent,
  FpcLaneHeaderComponent,
  FpcListComponent,
  FpcListHeaderComponent,
  FpcListItemComponent,
  FpcListSearchComponent,
  FpcTruncateTitleDirective,
} from '@forepath/shared/frontend/ui-components';

import { NETWORK_LIST_LABELS } from '../../labels/network-manager.labels';
import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import type { NetworkManagerViewRef } from '../../types/network-manager.types';
import { buildNetworkGroups, sameView } from '../../utils/network-manager-sidebar.utils';

/** List of everything that can be opened: firewall, IDS / IPS, interfaces, routes, forwarding and history. */
@Component({
  selector: 'decabill-network-manager-sidebar',
  imports: [
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcEmptyStateComponent,
    FpcLaneHeaderComponent,
    FpcListComponent,
    FpcListHeaderComponent,
    FpcListItemComponent,
    FpcListSearchComponent,
    FpcTruncateTitleDirective,
  ],
  templateUrl: './network-manager-sidebar.component.html',
  styleUrl: './network-manager-sidebar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkManagerSidebarComponent {
  private readonly facade = inject(NetworkManagerFacade);

  readonly opened = output<NetworkManagerViewRef>();

  protected readonly searchPlaceholder = $localize`:@@network-manager-search:Search`;
  protected readonly refreshLabel = $localize`:@@network-manager-refresh:Refresh`;
  protected readonly toolingMissingText = $localize`:@@network-manager-toolingMissing:The network tooling is not installed on this server.`;
  protected readonly toolingBusyText = $localize`:@@network-manager-toolingBusy:Installing the tooling. This can take a few minutes; the view refreshes on its own.`;

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  protected readonly loading = toSignal(this.facade.loading$, { initialValue: false });
  protected readonly toolingMissing = toSignal(this.facade.toolingMissing$, { initialValue: false });
  protected readonly toolingRequested = toSignal(this.facade.toolingRequested$, { initialValue: false });
  private readonly selected = toSignal(this.facade.selected$, { initialValue: null });

  protected readonly searchQuery = signal('');
  protected readonly groups = computed(() =>
    buildNetworkGroups(this.overview(), this.searchQuery(), NETWORK_LIST_LABELS),
  );

  protected isActive(ref: NetworkManagerViewRef): boolean {
    return sameView(this.selected(), ref);
  }

  protected refresh(): void {
    this.facade.refresh();
  }

  protected installTooling(): void {
    this.facade.installTooling();
  }
}
