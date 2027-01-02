import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import {
  NETWORK_COLUMN_LABELS,
  NETWORK_FAMILY_LABELS,
  NETWORK_LABELS,
  NETWORK_LIST_LABELS,
  NETWORK_REMOVE_MENU,
  ownedTitle,
} from '../../labels/network-manager.labels';
import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import type { NetworkConfirmation } from '../../types/network-manager-tab.types';
import type { NetworkChangeRequest, NetworkRoute } from '../../types/network-manager.types';
import { NetworkRouteModalComponent } from '../network-route-modal/network-route-modal.component';

/** Routing table of the server. */
@Component({
  selector: 'decabill-network-routes',
  imports: [
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTableCellDirective,
    NetworkRouteModalComponent,
  ],
  templateUrl: './network-routes.component.html',
  host: { class: 'd-block h-100' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkRoutesComponent {
  private readonly facade = inject(NetworkManagerFacade);

  readonly confirmationRequested = output<NetworkConfirmation>();

  protected readonly labels = NETWORK_LABELS;
  protected readonly ownedTitle = ownedTitle;
  protected readonly title = NETWORK_LIST_LABELS.views.routes;
  protected readonly columns: FpcTableColumn<NetworkRoute>[] = [
    {
      id: 'destination',
      label: $localize`:@@network-manager-colDestination:Destination`,
      value: (route) => route.destination,
      required: true,
      mono: true,
    },
    {
      id: 'gateway',
      label: $localize`:@@network-manager-colGateway:Gateway`,
      value: (route) => route.gateway ?? '-',
      mono: true,
    },
    { id: 'device', label: NETWORK_COLUMN_LABELS.interface, value: (route) => route.device ?? '-' },
    {
      id: 'metric',
      label: $localize`:@@network-manager-colMetric:Metric`,
      value: (route) => route.metric ?? '-',
    },
    {
      id: 'family',
      label: NETWORK_COLUMN_LABELS.family,
      value: (route) => NETWORK_FAMILY_LABELS[route.family],
      priority: 2,
    },
    { id: 'origin', label: NETWORK_COLUMN_LABELS.origin, value: (route) => this.originLabel(route), priority: 2 },
  ];

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  protected readonly writable = toSignal(this.facade.writable$, { initialValue: false });
  protected readonly busy = toSignal(this.facade.busy$, { initialValue: false });
  protected readonly routeOpen = signal(false);

  protected readonly rowId = (route: NetworkRoute): string =>
    `${route.family}/${route.destination}/${route.gateway}/${route.device}/${route.metric}`;
  protected readonly rowMenu = (route: NetworkRoute): FpcMenuItem[] =>
    this.writable() && route.managed && route.entryId && !route.owner ? [...NETWORK_REMOVE_MENU] : [];

  protected apply(change: NetworkChangeRequest): void {
    this.facade.apply(change);
  }

  protected chooseAction(route: NetworkRoute, action: string): void {
    const { entryId } = route;

    if (action !== 'delete' || !entryId) return;

    this.confirmationRequested.emit({
      title: $localize`:@@network-manager-removeRouteTitle:Remove route`,
      message: $localize`:@@network-manager-removeRouteText:The route is removed from the routing table and is not restored after a reboot.`,
      confirmLabel: NETWORK_LABELS.remove,
      danger: true,
      run: () => this.apply({ type: 'removeRoute', entryId }),
    });
  }

  protected originLabel(route: NetworkRoute): string {
    if (route.owner) return route.owner.label;

    return route.managed ? NETWORK_LIST_LABELS.decabill : (route.protocol ?? '-');
  }
}
