import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import {
  NOTIFICATION_ROUTE_MAX_CC,
  type NotificationRouteForm,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';

/**
 * One notification route: the recipient and any number of carbon-copy addresses (up to the API limit). Controlled
 * through `[(route)]`; used per group in the profile routing section and for customer references.
 */
@Component({
  selector: 'framework-notification-route-fields',
  standalone: true,
  imports: [FpcFormControlComponent, FpcFormFieldComponent, FpcListEditorComponent, FpcListEditorItemDirective],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './notification-route-fields.component.html',
})
export class NotificationRouteFieldsComponent {
  readonly prefix = input('notificationRoute');
  readonly disabled = input(false);
  /** Label of the recipient field (e.g. the group name). */
  readonly label = input<string | null>(null);
  readonly hint = input<string | null>(null);
  readonly route = model<NotificationRouteForm>({ email: '', cc: [] });

  readonly maxCc = NOTIFICATION_ROUTE_MAX_CC;
  readonly emailLabel = $localize`:@@featureNotificationRouting-email:Email`;
  readonly ccLabel = $localize`:@@featureNotificationRouting-cc:CC`;
  readonly addCcLabel = $localize`:@@featureNotificationRouting-addCc:Add CC`;
  readonly ccEmptyText = $localize`:@@featureNotificationRouting-ccEmpty:No carbon copies.`;
  readonly editorLabels = {
    remove: $localize`:@@featureNotificationRouting-removeCc:Remove {label}`,
    added: $localize`:@@featureNotificationRouting-ccAdded:{label} added`,
    removed: $localize`:@@featureNotificationRouting-ccRemoved:{label} removed`,
  };

  readonly newCc = (): string => '';
  readonly ccRowLabel = (value: string, index: number): string => value.trim() || `CC ${index + 1}`;

  setEmail(email: string): void {
    this.route.update((route) => ({ ...route, email }));
  }

  setCcList(cc: readonly string[]): void {
    this.route.update((route) => ({ ...route, cc: [...cc] }));
  }

  setCc(index: number, value: string): void {
    this.route.update((route) => ({ ...route, cc: route.cc.map((entry, i) => (i === index ? value : entry)) }));
  }

  ccAt(index: number): string {
    return this.route().cc[index] ?? '';
  }
}
