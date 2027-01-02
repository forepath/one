import { Component, input, model, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { NotificationRouteForm } from '@decabill/notifications-api';
import { NOTIFICATION_ROUTE_FIELDS } from '@forepath/decabill/frontend/util-contributor-host';

import { NotificationRouteDirective } from './notification-route.directive';

@Component({ selector: 'framework-fields-stub', template: `{{ prefix() }} {{ disabled() }}` })
class FieldsStubComponent {
  static shown: FieldsStubComponent;

  readonly prefix = input('');
  readonly disabled = input(false);
  readonly label = input<string | null>(null);
  readonly hint = input<string | null>(null);
  readonly route = model<NotificationRouteForm>();

  constructor() {
    FieldsStubComponent.shown = this;
  }
}

@Component({
  imports: [NotificationRouteDirective],
  template: `<ng-container frameworkNotificationRoute prefix="a" [disabled]="true" [(route)]="value" />`,
})
class HostComponent {
  readonly value = signal({ email: 'a@example.com', cc: [] } as NotificationRouteForm);
}

describe('NotificationRouteDirective', () => {
  it('shows the fields of the area and takes over their changes', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: NOTIFICATION_ROUTE_FIELDS, useValue: FieldsStubComponent }],
    });
    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();
    const { shown } = FieldsStubComponent;
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('framework-fields-stub')?.textContent).toBe('a true');
    expect(shown.route()).toEqual({ email: 'a@example.com', cc: [] });

    shown.route.set({
      email: 'b@example.com',
      cc: [],
    } as NotificationRouteForm);
    expect(fixture.componentInstance.value()).toEqual({ email: 'b@example.com', cc: [] });
  });
});
