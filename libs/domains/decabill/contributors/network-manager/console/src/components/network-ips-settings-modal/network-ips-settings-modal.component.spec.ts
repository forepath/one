import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { findByTestId } from '../../testing/network-facades.testing';
import { IPS_STATE } from '../../testing/network-presets.testing';

import { NetworkIpsSettingsModalComponent } from './network-ips-settings-modal.component';

describe('NetworkIpsSettingsModalComponent', () => {
  let fixture: ComponentFixture<NetworkIpsSettingsModalComponent>;
  let component: NetworkIpsSettingsModalComponent;
  let submitted: jest.Mock;

  beforeEach(() => {
    submitted = jest.fn();
    fixture = TestBed.createComponent(NetworkIpsSettingsModalComponent);
    component = fixture.componentInstance;
    component.submitted.subscribe(submitted);
    fixture.componentRef.setInput('ips', IPS_STATE);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  it('saves mode, protections and allowlist', () => {
    expect(component['unavailable']()).toContain('nginx-auth');
    component['form']().mode = 'detect';
    component['save']();
    expect(submitted).toHaveBeenCalledWith(expect.objectContaining({ mode: 'detect', allowlist: ['203.0.113.0/24'] }));
  });

  it('only sends the allowlist while a preset sets the rest', () => {
    fixture.componentRef.setInput('ips', {
      ...IPS_STATE,
      preset: { assignmentId: 'a', presetId: 'p', name: 'Standard' },
    });
    fixture.detectChanges();

    expect(findByTestId(fixture, 'network-ips-preset-note')?.textContent).toContain('Standard');
    expect(findByTestId(fixture, 'network-ips-protections')).toBeNull();
    component['save']();
    expect(submitted).toHaveBeenCalledWith({ allowlist: ['203.0.113.0/24'] });
  });

  it('shows why saving failed and does not send wrong values', () => {
    fixture.componentRef.setInput('error', 'Invalid IP address');
    fixture.detectChanges();
    expect(document.body.textContent).toContain('Invalid IP address');

    component['form']().protections[0].maxRetries = 0;
    expect(component['canSave']()).toBe(false);
    component['save']();
    expect(submitted).not.toHaveBeenCalled();
  });
});
