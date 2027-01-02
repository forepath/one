import {
  Directive,
  inject,
  input,
  inputBinding,
  model,
  type OnInit,
  twoWayBinding,
  ViewContainerRef,
} from '@angular/core';
import type { NotificationRouteForm } from '@decabill/notifications-api';
import { NOTIFICATION_ROUTE_FIELDS } from '@forepath/decabill/frontend/util-contributor-host';

/**
 * Recipient and carbon copies of one route:
 * `<ng-container frameworkNotificationRoute prefix="reference" [(route)]="route" />`.
 */
@Directive({ selector: 'ng-container[frameworkNotificationRoute]' })
export class NotificationRouteDirective implements OnInit {
  private readonly component = inject(NOTIFICATION_ROUTE_FIELDS);
  private readonly container = inject(ViewContainerRef);

  /** Start of the ids of the fields. */
  readonly prefix = input.required<string>();
  readonly disabled = input(false);
  readonly label = input<string | null>(null);
  readonly hint = input<string | null>(null);
  readonly route = model.required<NotificationRouteForm>();

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [
        inputBinding('prefix', this.prefix),
        inputBinding('disabled', this.disabled),
        inputBinding('label', this.label),
        inputBinding('hint', this.hint),
        twoWayBinding('route', this.route),
      ],
    });
  }
}
