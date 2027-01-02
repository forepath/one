import { Component, input, model, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { NOTIFICATION_ROUTING_FIELDS } from '../constants/notification-fields.tokens';

import { NotificationRoutingDirective } from './notification-routing.directive';

type NotificationRoutingForm = Record<string, { email: string; cc: string[] }>;

@Component({ selector: 'decabill-fields-stub', template: `{{ prefix() }} {{ disabled() }}` })
class FieldsStubComponent {
  static shown: FieldsStubComponent;

  readonly prefix = input('');
  readonly disabled = input(false);
  readonly routing = model<NotificationRoutingForm>();

  constructor() {
    FieldsStubComponent.shown = this;
  }
}

@Component({
  imports: [NotificationRoutingDirective],
  template: `<ng-container decabillNotificationRouting prefix="a" [disabled]="true" [(routing)]="value" />`,
})
class HostComponent {
  readonly value = signal({ sales: { email: 'a@example.com', cc: [] } } as NotificationRoutingForm);
}

describe('NotificationRoutingDirective', () => {
  it('shows the fields of the area and takes over their changes', () => {
    TestBed.configureTestingModule({
      providers: [{ provide: NOTIFICATION_ROUTING_FIELDS, useValue: FieldsStubComponent }],
    });
    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();
    const { shown } = FieldsStubComponent;
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('decabill-fields-stub')?.textContent).toBe('a true');
    expect(shown.routing()).toEqual({
      sales: { email: 'a@example.com', cc: [] },
    });

    shown.routing.set({
      sales: { email: 'b@example.com', cc: [] },
    } as NotificationRoutingForm);
    expect(fixture.componentInstance.value()).toEqual({ sales: { email: 'b@example.com', cc: [] } });
  });
});
