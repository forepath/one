import { TestBed } from '@angular/core/testing';
import { throwError } from 'rxjs';

import {
  type AlertMocks,
  createAlertService,
  PRESET,
  provideAlertManagerTesting,
} from '../../testing/alert-manager.testing';

import { AlertPresetServicesModalComponent } from './alert-preset-services-modal.component';

describe('AlertPresetServicesModalComponent', () => {
  let service: AlertMocks;

  function setup() {
    service = createAlertService();
    TestBed.configureTestingModule({ providers: provideAlertManagerTesting(service) });

    const fixture = TestBed.createComponent(AlertPresetServicesModalComponent);

    fixture.componentRef.setInput('preset', PRESET);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return { fixture, modal: fixture.componentInstance };
  }

  it('adds and removes services in one save', () => {
    const { modal } = setup();

    expect(service['listServices']).toHaveBeenCalledWith(false, 'user-1');
    modal.selected.set(['item-2']);
    modal.keepRules.set(false);
    modal.save();
    expect(service['changePresetServices']).toHaveBeenCalledWith(
      'preset-1',
      expect.objectContaining({ added: ['item-2'], removed: ['item-1'], keepRules: false }),
      false,
    );
    expect(modal.open()).toBe(false);
  });

  it('applies a waiting update without losing the selection', () => {
    const { fixture, modal } = setup();

    modal.selected.set(['item-1', 'item-2']);
    modal.apply('item-1');
    expect(service['applyPresetUpdate']).toHaveBeenCalledWith('preset-1', 'item-1', false);
    fixture.componentRef.setInput('preset', {
      ...PRESET,
      services: [{ ...PRESET.services[0], updateAvailable: false }],
    });
    fixture.detectChanges();
    expect(modal.waiting()).toEqual([]);
    expect(modal.selected()).toEqual(['item-1', 'item-2']);
  });

  it('stays open with the reason of a failure', () => {
    const { modal } = setup();

    service['changePresetServices'].mockReturnValue(throwError(() => ({ error: { code: 'too_many_rules' } })));
    modal.selected.set(['item-1', 'item-2']);
    modal.save();
    expect(modal.open()).toBe(true);
    expect(modal.error()).toContain('maximum number of alerts');
  });
});
