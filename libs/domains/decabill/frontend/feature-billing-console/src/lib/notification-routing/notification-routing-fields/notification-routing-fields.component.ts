import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import {
  countNotificationRoutes,
  NOTIFICATION_ROUTING_GROUPS,
  type NotificationRouteForm,
  type NotificationRoutingForm,
  type NotificationRoutingGroup,
  toNotificationRoutingForm,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcBadgeComponent, FpcButtonComponent, FpcItemCardComponent } from '@forepath/shared/frontend/ui-components';

import { NotificationRouteFieldsComponent } from '../notification-route-fields/notification-route-fields.component';

/**
 * "Custom notification routing" section of a customer profile form: a collapsed card with a recipient plus carbon
 * copies per notification group. Groups left empty keep going to the profile email (else the account email).
 */
@Component({
  selector: 'framework-notification-routing-fields',
  standalone: true,
  imports: [FpcBadgeComponent, FpcButtonComponent, FpcItemCardComponent, NotificationRouteFieldsComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './notification-routing-fields.component.html',
})
export class NotificationRoutingFieldsComponent {
  /** Unique per form (create / edit / customer), used for element ids. */
  readonly prefix = input('profile');
  readonly disabled = input(false);
  readonly routing = model<NotificationRoutingForm>(toNotificationRoutingForm(null));

  readonly expanded = signal(false);
  readonly groups = NOTIFICATION_ROUTING_GROUPS;
  readonly configuredCount = computed(() => countNotificationRoutes(this.routing()));
  readonly collapseId = computed(() => `${this.prefix()}NotificationRouting`);

  readonly title = $localize`:@@featureNotificationRouting-title:Custom notification routing`;
  readonly showLabel = $localize`:@@featureNotificationRouting-show:Show`;
  readonly hideLabel = $localize`:@@featureNotificationRouting-hide:Hide`;

  readonly groupLabels: Record<NotificationRoutingGroup, string> = {
    invoicing: $localize`:@@featureNotificationRouting-groupInvoicing:Invoices and credit notes`,
    payments: $localize`:@@featureNotificationRouting-groupPayments:Payments and dunning notices`,
    sales: $localize`:@@featureNotificationRouting-groupSales:Offers and orders`,
    contracts: $localize`:@@featureNotificationRouting-groupContracts:Contracts`,
    service: $localize`:@@featureNotificationRouting-groupService:Service and technical notices`,
  };

  readonly groupHints: Record<NotificationRoutingGroup, string> = {
    invoicing: $localize`:@@featureNotificationRouting-hintInvoicing:Invoices, credit notes and partial credits.`,
    payments: $localize`:@@featureNotificationRouting-hintPayments:Payment confirmations, failed payments and dunning notices.`,
    sales: $localize`:@@featureNotificationRouting-hintSales:Offers, order confirmations and shipment notices.`,
    contracts: $localize`:@@featureNotificationRouting-hintContracts:Renewal reminders, price changes, cancellations and withdrawals.`,
    service: $localize`:@@featureNotificationRouting-hintService:Configuration changes, add-ons and access notices.`,
  };

  routeOf(group: NotificationRoutingGroup): NotificationRouteForm {
    return this.routing()[group] ?? { email: '', cc: [] };
  }

  setRoute(group: NotificationRoutingGroup, route: NotificationRouteForm): void {
    this.routing.update((routing) => ({ ...routing, [group]: route }));
  }
}
