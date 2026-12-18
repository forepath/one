import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type NotificationRoutingForm,
  toNotificationRoutingForm,
} from '@forepath/decabill/frontend/data-access-billing-console';

import { NotificationRoutingFieldsComponent } from './notification-routing-fields.component';

@Component({
  standalone: true,
  imports: [NotificationRoutingFieldsComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<framework-notification-routing-fields prefix="edit" [(routing)]="routing" />`,
})
class HostComponent {
  routing: NotificationRoutingForm = toNotificationRoutingForm({
    invoicing: { email: 'ap@example.com', cc: ['controller@example.com'] },
  });
}

describe('NotificationRoutingFieldsComponent', () => {
  function setup() {
    TestBed.configureTestingModule({ imports: [HostComponent] });

    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();

    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('renders a collapsed section with one route per group and the count of configured groups', () => {
    const { element } = setup();
    const collapse = element.querySelector('#editNotificationRouting');

    expect(collapse?.classList.contains('collapse')).toBe(true);
    expect(
      element.querySelector(
        '[data-testid="notification-routing-toggle"] button, [data-testid="notification-routing-toggle"]',
      ),
    ).toBeTruthy();
    expect(element.querySelectorAll('framework-notification-route-fields')).toHaveLength(5);
    expect(element.querySelector('[data-testid="notification-routing-count"]')?.textContent?.trim()).toBe('1');
    expect((element.querySelector('#editRoutinginvoicingEmail') as HTMLInputElement | null)?.value).toBe(
      'ap@example.com',
    );
    expect((element.querySelector('#editRoutinginvoicingCc0') as HTMLInputElement | null)?.value).toBe(
      'controller@example.com',
    );
  });

  it('writes edits of a group back to the bound routing without touching the other groups', () => {
    const { fixture, element } = setup();
    const input = element.querySelector('#editRoutingpaymentsEmail') as HTMLInputElement;

    input.value = 'treasury@example.com';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.componentInstance.routing.payments).toEqual({ email: 'treasury@example.com', cc: [] });
    expect(fixture.componentInstance.routing.invoicing).toEqual({
      email: 'ap@example.com',
      cc: ['controller@example.com'],
    });
    expect(element.querySelector('[data-testid="notification-routing-count"]')?.textContent?.trim()).toBe('2');
  });
});
