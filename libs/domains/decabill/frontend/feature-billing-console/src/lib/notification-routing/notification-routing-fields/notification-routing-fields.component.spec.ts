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

  it('renders a collapsed section with one card per group and no counter', () => {
    const { element } = setup();
    const collapse = element.querySelector('#editNotificationRouting');

    expect(collapse?.classList.contains('collapse')).toBe(true);
    expect(
      element.querySelector('[data-testid="collapsible-card-toggle"] button, [data-testid="collapsible-card-toggle"]'),
    ).toBeTruthy();
    expect(element.querySelectorAll('[data-testid^="notification-routing-group-"]')).toHaveLength(5);
    expect(element.querySelectorAll('framework-notification-route-fields')).toHaveLength(1);
    expect(element.querySelector('[data-testid="notification-routing-count"]')).toBeNull();
    expect((element.querySelector('#editRoutinginvoicingEmail') as HTMLInputElement | null)?.value).toBe(
      'ap@example.com',
    );
    expect((element.querySelector('#editRoutinginvoicingCc0') as HTMLInputElement | null)?.value).toBe(
      'controller@example.com',
    );
  });

  it('shows the fields only for groups with a route; the others offer "Set recipient" in an untitled card', () => {
    const { element } = setup();
    const invoicing = element.querySelector('[data-testid="notification-routing-group-invoicing"]') as HTMLElement;
    const payments = element.querySelector('[data-testid="notification-routing-group-payments"]') as HTMLElement;

    expect(invoicing.tagName.toLowerCase()).toBe('fpc-item-card');
    expect(invoicing.textContent).toContain('Invoices, credit notes and partial credits.');
    expect(invoicing.querySelector('fpc-list-header')).toBeNull();
    expect(invoicing.querySelector('framework-notification-route-fields')).toBeTruthy();
    expect(invoicing.querySelector('[data-testid="notification-routing-remove"]')).toBeTruthy();
    expect(payments.textContent).toContain('Payment confirmations, failed payments and dunning notices.');
    expect(payments.querySelector('framework-notification-route-fields')).toBeNull();
    expect(payments.querySelector('[data-testid="notification-routing-add"]')).toBeTruthy();
    expect(element.querySelectorAll('[data-testid="notification-routing-add"]')).toHaveLength(4);
  });

  it('writes edits of a group back to the bound routing without touching the other groups', () => {
    const { fixture, element } = setup();

    (
      element.querySelector(
        '[data-testid="notification-routing-group-payments"] [data-testid="notification-routing-add"] button',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    const input = element.querySelector('#editRoutingpaymentsEmail') as HTMLInputElement;

    input.value = 'treasury@example.com';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.componentInstance.routing.payments).toEqual({ email: 'treasury@example.com', cc: [] });
    expect(fixture.componentInstance.routing.invoicing).toEqual({
      email: 'ap@example.com',
      cc: ['controller@example.com'],
    });
  });

  it('removes a custom recipient: the route is cleared and the fields are hidden again', () => {
    const { fixture, element } = setup();

    (
      element.querySelector(
        '[data-testid="notification-routing-group-invoicing"] [data-testid="notification-routing-remove"] button',
      ) as HTMLButtonElement
    ).click();
    fixture.detectChanges();

    expect(fixture.componentInstance.routing.invoicing).toEqual({ email: '', cc: [] });
    expect(element.querySelector('#editRoutinginvoicingEmail')).toBeNull();
  });
});
