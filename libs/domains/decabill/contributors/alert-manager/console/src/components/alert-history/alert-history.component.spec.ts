import { Component, input, model } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { throwError } from 'rxjs';

import { type AlertMocks, createAlertService, provideAlertManagerTesting } from '../../testing/alert-manager.testing';

import { AlertHistoryComponent } from './alert-history.component';

@Component({ selector: 'decabill-customer-select', template: '' })
class CustomerSelectComponent {
  readonly inputId = input('');
  readonly selectedUserId = model('');
}

describe('AlertHistoryComponent', () => {
  let service: AlertMocks;

  function setup(inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({
      providers: [
        ...provideAlertManagerTesting(service),
        { provide: CUSTOMER_SELECT, useValue: CustomerSelectComponent },
      ],
    });

    const fixture = TestBed.createComponent(AlertHistoryComponent);

    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();

    return { fixture, history: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => {
    service = createAlertService();
  });

  it('asks for the first page of a service', () => {
    const { element, history } = setup({ itemId: 'item-1' });

    expect(service['listIncidents']).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: 'item-1', offset: 0 }),
      false,
    );
    expect(element.textContent).toContain('CPU high');
    expect(history.total()).toBe(1);
  });

  it('shows why the history is missing', () => {
    service['listIncidents'].mockReturnValue(throwError(() => ({ error: { message: 'Nope' } })));

    const { history } = setup({ adminMode: true });

    expect(service['listIncidents']).toHaveBeenCalledWith(expect.anything(), true);
    expect([history.error(), history.rows()]).toEqual(['Nope', []]);
  });
});
