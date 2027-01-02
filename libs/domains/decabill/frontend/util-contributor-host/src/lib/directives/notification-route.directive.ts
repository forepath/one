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

import { NOTIFICATION_ROUTE_FIELDS } from '../constants/notification-fields.tokens';

/**
 * Recipient and carbon copies of one route:
 * `<ng-container decabillNotificationRoute prefix="reference" [(route)]="route" />`.
 */
@Directive({ selector: 'ng-container[decabillNotificationRoute]' })
export class NotificationRouteDirective<Route> implements OnInit {
  private readonly component = inject(NOTIFICATION_ROUTE_FIELDS);
  private readonly container = inject(ViewContainerRef);

  /** Start of the ids of the fields. */
  readonly prefix = input.required<string>();
  readonly disabled = input(false);
  readonly label = input<string | null>(null);
  readonly hint = input<string | null>(null);
  readonly route = model.required<Route>();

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
