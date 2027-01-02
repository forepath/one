import { TestBed } from '@angular/core/testing';
import { throwError } from 'rxjs';

import {
  type AlertMocks,
  createAlertService,
  OVERVIEW,
  provideAlertManagerTesting,
} from '../../testing/alert-manager.testing';

import { AlertServicePresetsComponent } from './alert-service-presets.component';

describe('AlertServicePresetsComponent', () => {
  let service: AlertMocks;
  let notify: { success: jest.Mock; error: jest.Mock };
  let changed: jest.Mock;

  function setup() {
    service = createAlertService();
    notify = { success: jest.fn(), error: jest.fn() };
    changed = jest.fn();
    TestBed.configureTestingModule({ providers: provideAlertManagerTesting(service, { notify }) });

    const fixture = TestBed.createComponent(AlertServicePresetsComponent);

    fixture.componentInstance.changed.subscribe(changed);
    fixture.componentRef.setInput('overview', OVERVIEW);
    fixture.detectChanges();

    return { presets: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
  }

  it('applies, adds and removes presets', () => {
    const { presets, element } = setup();

    expect(element.querySelector('[data-testid="alert-preset-update-available"]')).not.toBeNull();
    presets.onRowAction(OVERVIEW.presets[0], 'apply');
    expect(service['applyPresetUpdate']).toHaveBeenCalledWith('preset-1', 'item-1', false);
    presets.onRowAction(OVERVIEW.presets[0], 'remove');
    presets.remove(false);
    expect(service['detachPreset']).toHaveBeenCalledWith('preset-1', 'item-1', false, false);
    presets.openAdd();
    presets.add();
    expect(service['assignPreset']).toHaveBeenCalledWith('preset-2', ['item-1'], false);
    expect(changed).toHaveBeenCalledTimes(3);
  });

  it('says why a preset could not be used', () => {
    const { presets } = setup();
    const failure = throwError(() => ({ error: { code: 'too_many_rules' } }));

    service['assignPreset'].mockReturnValue(failure);
    service['applyPresetUpdate'].mockReturnValue(failure);
    presets.openAdd();
    presets.add();
    expect(presets.addOpen()).toBe(true);
    expect(presets.error()).toContain('maximum number of alerts');
    presets.onRowAction(OVERVIEW.presets[0], 'apply');
    expect(notify.error).toHaveBeenCalledWith(expect.stringContaining('maximum number of alerts'));
    expect(changed).not.toHaveBeenCalled();
  });
});
