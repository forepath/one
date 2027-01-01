import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { NetworkPresetsService } from '../network-presets.service';
import { IPS_STATE, SERVICE_REF } from '../network-presets.test-fixtures';
import type { NetworkIpsState } from '../network-presets.types';

import { NetworkIpsSettingsModalComponent } from './network-ips-settings-modal.component';

describe('NetworkIpsSettingsModalComponent', () => {
  const service = { saveIps: jest.fn() };

  function render(state: NetworkIpsState) {
    service.saveIps.mockReset().mockReturnValue(of({ changeId: 'c', status: 'applied' }));
    TestBed.configureTestingModule({
      imports: [NetworkIpsSettingsModalComponent],
      providers: [{ provide: NetworkPresetsService, useValue: service }],
    });

    const fixture = TestBed.createComponent(NetworkIpsSettingsModalComponent);

    fixture.componentRef.setInput('ref', SERVICE_REF);
    fixture.componentRef.setInput('state', state);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    fixture.detectChanges();

    return { fixture, component: fixture.componentInstance };
  }

  it('saves mode, protections and allowlist', () => {
    const { component } = render(IPS_STATE);
    const saved = jest.fn();

    component.saved.subscribe(saved);
    expect(component.unavailable()).toContain('nginx-auth');
    component.form().mode = 'detect';
    component.save();
    expect(service.saveIps).toHaveBeenCalledWith(
      SERVICE_REF,
      expect.objectContaining({ mode: 'detect', allowlist: ['203.0.113.0/24'] }),
    );
    expect(saved).toHaveBeenCalledWith('applied');
    expect(component.open()).toBe(false);
  });

  it('only sends the allowlist while a preset sets the rest', () => {
    const { component } = render({ ...IPS_STATE, preset: { assignmentId: 'a', presetId: 'p', name: 'Standard' } });

    expect(document.querySelector('[data-testid="network-ips-preset-note"]')?.textContent).toContain('Standard');
    expect(document.querySelector('[data-testid="network-ips-protections"]')).toBeNull();
    component.save();
    expect(service.saveIps).toHaveBeenCalledWith(SERVICE_REF, { allowlist: ['203.0.113.0/24'] });
  });

  it('stays open with the reason when saving fails', () => {
    const { component } = render(IPS_STATE);

    service.saveIps.mockReturnValue(throwError(() => ({ error: { message: 'Invalid IP address' } })));
    component.save();
    expect(component.open()).toBe(true);
    expect(component.error()).toBe('Invalid IP address');
    component.form().protections[0].maxRetries = 0;
    expect(component.canSave()).toBe(false);
  });
});
