import { Component, input, model } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { of } from 'rxjs';

import { ALERTS_ADMIN_ROUTE_DATA_KEY } from '../../constants/alert-manager.constants';
import {
  type AlertMocks,
  createAlertService,
  PRESET,
  provideAlertManagerTesting,
} from '../../testing/alert-manager.testing';
import type { AlertPreset } from '../../types/alert-manager.types';

import { AlertPresetsPageComponent } from './alert-presets-page.component';

const PROVIDED: AlertPreset = {
  ...PRESET,
  id: 'preset-2',
  userId: null,
  provided: true,
  editable: false,
  name: 'Basics',
  services: [],
};

@Component({ selector: 'decabill-customer-select', template: '' })
class CustomerSelectComponent {
  readonly inputId = input('');
  readonly selectedUserId = model('');
}

describe('AlertPresetsPageComponent', () => {
  let service: AlertMocks;

  function setup(adminMode = false) {
    service = createAlertService({ listPresets: jest.fn(() => of([PRESET, PROVIDED])) });
    TestBed.configureTestingModule({
      providers: [
        ...provideAlertManagerTesting(service),
        { provide: CUSTOMER_SELECT, useValue: CustomerSelectComponent },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: adminMode ? { [ALERTS_ADMIN_ROUTE_DATA_KEY]: true } : {} } },
        },
      ],
    });

    const fixture = TestBed.createComponent(AlertPresetsPageComponent);

    fixture.detectChanges();

    return { page: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('lists own and provided presets; provided ones are read-only', () => {
    const { page, element } = setup();

    expect(element.textContent).toContain('Web server');
    expect(element.textContent).toContain('Provided for you');
    expect(page.rowMenu(PRESET).map((item) => item.id)).toEqual(['edit', 'services', 'delete']);
    expect(page.rowMenu(PROVIDED).map((item) => item.id)).toEqual(['view', 'services']);
  });

  it('deletes a preset and keeps its alerts when asked to', () => {
    const { page } = setup();

    page.onRowAction(PRESET, 'delete');
    expect(page.deleteOpen()).toBe(true);
    page.confirmDelete(true);
    expect(service['deletePreset']).toHaveBeenCalledWith('preset-1', true, false);
    expect(service['listPresets']).toHaveBeenCalledTimes(2);
  });

  it('admins filter by customer', () => {
    const { page, element } = setup(true);

    expect(element.textContent).toContain('All customers');
    page.filterCustomer('user-1');
    expect(service['listPresets']).toHaveBeenLastCalledWith(true, 'user-1');
  });
});
