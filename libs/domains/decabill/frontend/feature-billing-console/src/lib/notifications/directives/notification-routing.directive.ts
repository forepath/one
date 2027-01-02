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
import type { NotificationRoutingForm } from '@decabill/notifications-api';
import { NOTIFICATION_ROUTING_FIELDS } from '@forepath/decabill/frontend/util-contributor-host';

/**
 * The routes of a customer for all subjects:
 * `<ng-container frameworkNotificationRouting prefix="profile" [(routing)]="routing" />`.
 */
@Directive({ selector: 'ng-container[frameworkNotificationRouting]' })
export class NotificationRoutingDirective implements OnInit {
  private readonly component = inject(NOTIFICATION_ROUTING_FIELDS);
  private readonly container = inject(ViewContainerRef);

  /** Start of the ids of the fields. */
  readonly prefix = input.required<string>();
  readonly disabled = input(false);
  readonly routing = model.required<NotificationRoutingForm>();

  ngOnInit(): void {
    this.container.createComponent(this.component, {
      bindings: [
        inputBinding('prefix', this.prefix),
        inputBinding('disabled', this.disabled),
        twoWayBinding('routing', this.routing),
      ],
    });
  }
}
