import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { NOTIFICATION_ROUTE_MAX_CC, type NotificationRouteForm } from '@decabill/notifications-api';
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
  selector: 'decabill-notification-route-fields',
  imports: [FpcFormControlComponent, FpcFormFieldComponent, FpcListEditorComponent, FpcListEditorItemDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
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
  readonly emailLabel = $localize`:@@notifications-routing-email:Email`;
  readonly ccLabel = $localize`:@@notifications-routing-cc:CC`;
  readonly addCcLabel = $localize`:@@notifications-routing-addCc:Add CC`;
  readonly ccEmptyText = $localize`:@@notifications-routing-ccEmpty:No carbon copies.`;
  readonly editorLabels = {
    remove: $localize`:@@notifications-routing-removeCc:Remove {label}`,
    added: $localize`:@@notifications-routing-ccAdded:{label} added`,
    removed: $localize`:@@notifications-routing-ccRemoved:{label} removed`,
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
