import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import {
  NOTIFICATION_ROUTING_GROUPS,
  type NotificationRouteForm,
  type NotificationRoutingForm,
  type NotificationRoutingGroup,
  toNotificationRoutingForm,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcButtonComponent,
  FpcItemCardComponent,
  FpcCollapsibleCardComponent,
} from '@forepath/shared/frontend/ui-components';

import { NotificationRouteFieldsComponent } from '../notification-route-fields/notification-route-fields.component';

/**
 * "Custom notification routing" section of a customer profile form: a collapsed card with a recipient plus carbon
 * copies per notification group. Groups left empty keep going to the profile email (else the account email).
 */
@Component({
  selector: 'framework-notification-routing-fields',
  standalone: true,
  imports: [FpcCollapsibleCardComponent, FpcButtonComponent, FpcItemCardComponent, NotificationRouteFieldsComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './notification-routing-fields.component.html',
})
export class NotificationRoutingFieldsComponent {
  /** Unique per form (create / edit / customer), used for element ids. */
  readonly prefix = input('profile');
  readonly disabled = input(false);
  readonly routing = model<NotificationRoutingForm>(toNotificationRoutingForm(null));

  /** Groups whose fields were opened without a stored route yet ("Set recipient"). */
  private readonly openedGroups = signal<ReadonlySet<NotificationRoutingGroup>>(new Set());
  readonly groups = NOTIFICATION_ROUTING_GROUPS;
  readonly collapseId = computed(() => `${this.prefix()}NotificationRouting`);

  readonly title = $localize`:@@featureNotificationRouting-title:Custom notification routing`;
  readonly addLabel = $localize`:@@featureNotificationRouting-setRecipient:Set recipient`;
  readonly removeLabel = $localize`:@@featureNotificationRouting-removeRecipient:Remove custom recipient`;

  readonly groupHints: Record<NotificationRoutingGroup, string> = {
    invoicing: $localize`:@@featureNotificationRouting-hintInvoicing:Invoices, credit notes and partial credits.`,
    payments: $localize`:@@featureNotificationRouting-hintPayments:Payment confirmations, failed payments and dunning notices.`,
    sales: $localize`:@@featureNotificationRouting-hintSales:Offers, order confirmations and shipment notices.`,
    contracts: $localize`:@@featureNotificationRouting-hintContracts:Renewal reminders, price changes, cancellations and withdrawals.`,
    service: $localize`:@@featureNotificationRouting-hintService:Configuration changes, add-ons and access notices.`,
    documents: $localize`:@@featureNotificationRouting-hintDocuments:Signature requests, reminders, signed documents and document notices.`,
  };

  /** Fields are shown for groups with a route (or carbon copies) and for groups opened via "Set recipient". */
  isActive(group: NotificationRoutingGroup): boolean {
    const route = this.routing()[group];

    return (
      this.openedGroups().has(group) ||
      (route?.email ?? '').trim() !== '' ||
      (route?.cc ?? []).some((entry) => entry.trim() !== '')
    );
  }

  /** Collapsing the section forgets groups opened without a route (they show the "Set recipient" button again). */
  onCollapsed(): void {
    this.openedGroups.set(new Set());
  }

  activate(group: NotificationRoutingGroup): void {
    this.openedGroups.update((groups) => new Set([...groups, group]));
  }

  /** Clears the group's route (its emails go to the profile email again) and hides its fields. */
  remove(group: NotificationRoutingGroup): void {
    this.openedGroups.update((groups) => new Set([...groups].filter((entry) => entry !== group)));
    this.setRoute(group, { email: '', cc: [] });
  }

  routeOf(group: NotificationRoutingGroup): NotificationRouteForm {
    return this.routing()[group] ?? { email: '', cc: [] };
  }

  setRoute(group: NotificationRoutingGroup, route: NotificationRouteForm): void {
    this.routing.update((routing) => ({ ...routing, [group]: route }));
  }
}
