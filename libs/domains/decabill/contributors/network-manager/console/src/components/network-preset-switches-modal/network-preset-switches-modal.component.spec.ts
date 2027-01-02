import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { clickTestId, findByTestId } from '../../testing/network-facades.testing';
import { SERVICE_PRESET } from '../../testing/network-presets.testing';

import { NetworkPresetSwitchesModalComponent } from './network-preset-switches-modal.component';

describe('NetworkPresetSwitchesModalComponent', () => {
  let fixture: ComponentFixture<NetworkPresetSwitchesModalComponent>;
  let component: NetworkPresetSwitchesModalComponent;
  let submitted: jest.Mock;

  beforeEach(() => {
    submitted = jest.fn();
    fixture = TestBed.createComponent(NetworkPresetSwitchesModalComponent);
    component = fixture.componentInstance;
    component.submitted.subscribe(submitted);
    fixture.componentRef.setInput('writable', true);
    fixture.componentRef.setInput('preset', {
      ...SERVICE_PRESET,
      overrides: { 'rule-office': true },
      issues: [{ ref: 'rule-web', code: 'duplicate' }],
    });
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  it('shows what is on here and which rules have no effect', () => {
    expect(component['switches']()).toEqual(['rule-web', 'rule-office']);
    expect(component['items']()[0]).toEqual({
      id: 'rule-web',
      label: 'Allow 443/tcp (Web)',
      hint: 'The same rule exists on this server already',
    });
  });

  it('sends the rules that are to be on', () => {
    component['switches'].set(['rule-office']);
    fixture.detectChanges();
    clickTestId(fixture, 'network-service-preset-switches-save');
    expect(submitted).toHaveBeenCalledWith(['rule-office']);
  });

  it('cannot be saved without write access', () => {
    fixture.componentRef.setInput('writable', false);
    fixture.detectChanges();
    expect(findByTestId(fixture, 'network-service-preset-switches')).not.toBeNull();
    clickTestId(fixture, 'network-service-preset-switches-save');
    expect(submitted).not.toHaveBeenCalled();
  });
});
