import { Component, input, model } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';

import { findByTestId } from '../../testing/network-facades.testing';
import { FIREWALL_PRESET } from '../../testing/network-presets.testing';
import type { NetworkPreset } from '../../types/network-presets.types';
import { newPresetRule } from '../../utils/network-preset-forms.utils';

import { NetworkPresetModalComponent } from './network-preset-modal.component';

@Component({ selector: 'decabill-customer-select', template: '' })
class CustomerSelectComponent {
  readonly inputId = input('');
  readonly selectedUserId = model('');
}

const PROVIDED: NetworkPreset = { ...FIREWALL_PRESET, id: 'preset-9', userId: null, provided: true, readOnly: true };

describe('NetworkPresetModalComponent', () => {
  let submitted: jest.Mock;
  let fixture: ComponentFixture<NetworkPresetModalComponent>;

  function render(preset: NetworkPreset | null, kind = 'firewall', adminMode = false): NetworkPresetModalComponent {
    TestBed.configureTestingModule({
      providers: [{ provide: CUSTOMER_SELECT, useValue: CustomerSelectComponent }],
    });
    submitted = jest.fn();
    fixture = TestBed.createComponent(NetworkPresetModalComponent);
    fixture.componentInstance.submitted.subscribe(submitted);
    fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('preset', preset);
    fixture.componentRef.setInput('adminMode', adminMode);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('sends the version and keeps the ids of the rules', () => {
    const component = render(FIREWALL_PRESET);

    component['form']().rules.push({ ...newPresetRule(), port: '80' });
    component['save']();
    expect(submitted).toHaveBeenCalledWith({
      type: 'update',
      presetId: 'preset-1',
      input: {
        version: 3,
        name: 'Web server',
        description: 'HTTPS and the office',
        rules: [
          expect.objectContaining({ id: 'rule-web' }),
          expect.objectContaining({ id: 'rule-office', enabled: false }),
          { enabled: true, action: 'allow', protocol: 'tcp', port: '80', family: 'both' },
        ],
      },
    });
  });

  it('provides a preset to everyone unless an admin picks a customer', () => {
    const component = render(null, 'ips', true);

    expect(component['canSave']()).toBe(false);
    component['form']().name = 'Standard';
    component['save']();
    expect(submitted.mock.calls[0][0].input).not.toHaveProperty('userId');

    component['form']().userId = 'user-2';
    component['save']();
    expect(submitted.mock.calls[1][0]).toEqual({
      type: 'create',
      input: expect.objectContaining({
        kind: 'ips',
        userId: 'user-2',
        ips: expect.objectContaining({ mode: 'detect' }),
      }),
    });
  });

  it('does not save a provided preset or wrong rules', () => {
    const component = render(PROVIDED);

    expect(component['title']()).toBe('Web server');
    expect(findByTestId(fixture, 'network-preset-save')).toBeNull();
    component['save']();
    expect(submitted).not.toHaveBeenCalled();
    component['form']().rules[0].port = 'https';
    expect(component['canSave']()).toBe(false);
  });

  it('says that a change reaches services', () => {
    render(FIREWALL_PRESET);
    expect(findByTestId(fixture, 'network-preset-rollout-hint')).not.toBeNull();
    fixture.componentRef.setInput('preset', null);
    fixture.detectChanges();
    expect(findByTestId(fixture, 'network-preset-rollout-hint')).toBeNull();
  });
});
