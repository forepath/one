import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { findByTestId } from '../../testing/network-facades.testing';
import { OVERVIEW, OWNED_OVERVIEW } from '../../testing/network-manager.testing';
import type { NetworkRuleForm } from '../../types/network-manager-tab.types';

import { NetworkRuleModalComponent } from './network-rule-modal.component';

describe('NetworkRuleModalComponent', () => {
  let fixture: ComponentFixture<NetworkRuleModalComponent>;
  let component: NetworkRuleModalComponent;
  let submitted: jest.Mock;

  beforeEach(() => {
    submitted = jest.fn();
    fixture = TestBed.createComponent(NetworkRuleModalComponent);
    component = fixture.componentInstance;
    component.submitted.subscribe(submitted);
    fixture.componentRef.setInput('overview', OWNED_OVERVIEW);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  function reopen(): void {
    component.open.set(false);
    fixture.detectChanges();
    component.open.set(true);
    fixture.detectChanges();
  }

  function fill(change: Partial<NetworkRuleForm>): void {
    Object.assign(component['form'](), change);
  }

  it('creates a rule from what is filled in, and starts empty again', () => {
    fill({ port: '8000-8100', source: '203.0.113.0/24', comment: 'Range' });
    component['submit']();
    expect(submitted).toHaveBeenCalledWith({
      type: 'createRule',
      rule: { action: 'allow', protocol: 'tcp', port: '8000-8100', source: '203.0.113.0/24', comment: 'Range' },
    });
    expect(component.open()).toBe(false);

    reopen();
    expect(component['form']().port).toBe('');
  });

  it('offers interfaces that no other add-on owns, and GRE / ESP', () => {
    expect(findByTestId(fixture, 'network-manager-rule-interface')).not.toBeNull();
    expect(component['interfaces']()).toEqual(['enp7s0', 'eth0']);
    expect(component['protocolOptions'].map((option) => option.value)).toEqual([
      'tcp',
      'udp',
      'icmp',
      'gre',
      'esp',
      'any',
    ]);

    fill({ port: '5432', source: '10.0.0.0/16', destination: '10.0.0.2', inInterface: 'enp7s0' });
    component['submit']();
    expect(submitted).toHaveBeenLastCalledWith({
      type: 'createRule',
      rule: {
        action: 'allow',
        protocol: 'tcp',
        port: '5432',
        source: '10.0.0.0/16',
        destination: '10.0.0.2',
        inInterface: 'enp7s0',
      },
    });
  });

  it('refuses a port with GRE and interfaces of other add-ons', () => {
    fill({ protocol: 'gre', port: '47' });
    expect(component['isValid']()).toBe(false);
    fill({ port: '', inInterface: 'dic-0a1b2c3d' });
    expect(component['isValid']()).toBe(false);
    component['submit']();
    expect(submitted).not.toHaveBeenCalled();

    fill({ inInterface: '' });
    component['submit']();
    expect(submitted).toHaveBeenLastCalledWith({
      type: 'createRule',
      rule: { action: 'allow', protocol: 'gre', family: 'both' },
    });
  });

  it('has no interface on firewalld', () => {
    fixture.componentRef.setInput('overview', {
      ...OVERVIEW,
      firewall: { ...OVERVIEW.firewall, active: 'firewalld', rulesBackend: 'firewalld' },
    });
    fixture.detectChanges();
    expect(findByTestId(fixture, 'network-manager-rule-interface')).toBeNull();

    fill({ inInterface: 'enp7s0' });
    component['submit']();
    expect(submitted).toHaveBeenLastCalledWith({
      type: 'createRule',
      rule: { action: 'allow', protocol: 'tcp', family: 'both' },
    });
  });
});
