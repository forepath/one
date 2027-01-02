import { Component, input, model } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { of } from 'rxjs';

import {
  type AlertMocks,
  createAlertService,
  PRESET,
  provideAlertManagerTesting,
  SERVICES,
} from '../../testing/alert-manager.testing';
import type { AlertPreset } from '../../types/alert-manager.types';

import { AlertPresetModalComponent } from './alert-preset-modal.component';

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

describe('AlertPresetModalComponent', () => {
  let service: AlertMocks;

  function setup(preset: AlertPreset | null, adminMode = false) {
    service = createAlertService();
    TestBed.configureTestingModule({
      providers: [
        ...provideAlertManagerTesting(service),
        { provide: CUSTOMER_SELECT, useValue: CustomerSelectComponent },
      ],
    });

    const fixture = TestBed.createComponent(AlertPresetModalComponent);

    fixture.componentRef.setInput('preset', preset);
    fixture.componentRef.setInput('adminMode', adminMode);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('keeps the ids of existing alerts and adds new ones', () => {
    const modal = setup(PRESET);

    modal.rules = [...modal.rules, { ...modal.newRule(), name: 'Load', threshold: 4 }];
    expect(modal.canSave()).toBe(true);
    modal.save();

    const [id, input, admin] = service['savePreset'].mock.calls[0];

    expect([id, admin]).toEqual(['preset-1', false]);
    expect(input.rules.map((rule: { id?: string }) => rule.id)).toEqual(['preset-rule-1', undefined]);
    expect(input).not.toHaveProperty('userId');
    expect(modal.open()).toBe(false);
  });

  it('offers the values of an example service', () => {
    const ref = { kind: 'meter', meterKey: 'traffic', measure: 'value' } as const;
    const modal = setup(null);

    service['listDatasets'].mockReturnValue(of([{ ref, label: 'Traffic', group: null, unit: 'GB', current: 1 }]));
    modal.setExample('item-1');
    expect(service['listDatasets']).toHaveBeenCalledWith(SERVICES[0], false);
    expect(modal.datasets()).toHaveLength(9);
    modal.setExample('');
    expect(modal.datasets()).toHaveLength(8);
  });

  it('admins create presets for everyone without channels, or for one customer', () => {
    const modal = setup(null, true);

    expect(modal.audience).toBe('everyone');
    expect(modal.chooseChannels()).toBe(false);
    expect(service['listChannels']).not.toHaveBeenCalled();
    modal.name = 'Basics';
    Object.assign(modal.rules[0], { name: 'CPU', threshold: 90 });
    modal.setAudience('customer');
    expect(modal.canSave()).toBe(false);
    modal.setUser('user-2');
    expect(service['listChannels']).toHaveBeenCalledWith(true, 'user-2');
    expect(modal.canSave()).toBe(true);
    modal.save();
    expect(service['savePreset']).toHaveBeenCalledWith(null, expect.objectContaining({ userId: 'user-2' }), true);
  });

  it('drops channels of the previous customer', () => {
    const modal = setup(null, true);

    modal.setAudience('customer');
    modal.setUser('user-1');
    Object.assign(modal.rules[0], { receivers: 'selected', channelIds: ['channel-1'] });
    modal.setUser('user-2');
    expect(modal.rules[0]).toMatchObject({ receivers: 'default', channelIds: [] });
  });

  it('shows provided presets read-only', () => {
    const modal = setup(PROVIDED);

    expect(modal.readOnly()).toBe(true);
    expect(document.querySelector('[data-testid="alert-preset-save"]')).toBeNull();
  });
});
