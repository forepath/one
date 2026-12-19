import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { NotificationRouteForm } from '@forepath/decabill/frontend/data-access-billing-console';

import { NotificationRouteFieldsComponent } from './notification-route-fields.component';

@Component({
  standalone: true,
  imports: [NotificationRouteFieldsComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `<framework-notification-route-fields prefix="ref" label="Invoice emails" [(route)]="route" />`,
})
class HostComponent {
  route: NotificationRouteForm = { email: '', cc: [] };
}

describe('NotificationRouteFieldsComponent', () => {
  it('edits the recipient and adds / edits / removes carbon copies', () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });

    const fixture = TestBed.createComponent(HostComponent);
    const element = fixture.nativeElement as HTMLElement;

    fixture.detectChanges();

    const email = element.querySelector('#refEmail') as HTMLInputElement;

    email.value = 'po@example.com';
    email.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.componentInstance.route).toEqual({ email: 'po@example.com', cc: [] });

    const component = fixture.debugElement.children[0].componentInstance as NotificationRouteFieldsComponent;

    component.setCcList(['', 'b@example.com']);
    component.setCc(0, 'a@example.com');
    fixture.detectChanges();
    expect(fixture.componentInstance.route.cc).toEqual(['a@example.com', 'b@example.com']);
    expect((element.querySelector('#refCc1') as HTMLInputElement).value).toBe('b@example.com');

    component.setCcList(['a@example.com']);
    fixture.detectChanges();
    expect(fixture.componentInstance.route.cc).toEqual(['a@example.com']);
    expect(component.ccRowLabel('', 1)).toBe('CC 2');
  });
});
