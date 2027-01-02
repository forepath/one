import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { findByTestId } from '../../testing/network-facades.testing';
import { FIREWALL_PRESET } from '../../testing/network-presets.testing';
import { presetForm } from '../../utils/network-preset-forms.utils';

import { NetworkPresetRulesComponent } from './network-preset-rules.component';

describe('NetworkPresetRulesComponent', () => {
  let fixture: ComponentFixture<NetworkPresetRulesComponent>;

  beforeEach(() => {
    fixture = TestBed.createComponent(NetworkPresetRulesComponent);
    fixture.componentRef.setInput('form', presetForm(FIREWALL_PRESET));
    fixture.detectChanges();
  });

  it('names rules by what they do', () => {
    const component = fixture.componentInstance;

    expect(component['ruleLabel'](component.form().rules[0])).toBe('Allow 443/tcp (Web)');
    expect(component['newRule']()).toMatchObject({ enabled: true, action: 'allow', protocol: 'tcp' });
    expect(component['actions'].map(([action]) => action)).toContain('deny');
    expect(component['protocols'].map(([protocol]) => protocol)).toContain('gre');
  });

  it('cannot be changed in a provided preset', () => {
    const buttons = (): number => (fixture.nativeElement as HTMLElement).querySelectorAll('button').length;
    const before = buttons();

    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();
    expect(findByTestId(fixture, 'network-preset-rules')).not.toBeNull();
    expect(buttons()).toBeLessThan(before);
  });
});
