import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { OVERVIEW } from '../../testing/network-manager.testing';

import { NetworkEnableFirewallModalComponent } from './network-enable-firewall-modal.component';

describe('NetworkEnableFirewallModalComponent', () => {
  let fixture: ComponentFixture<NetworkEnableFirewallModalComponent>;
  let component: NetworkEnableFirewallModalComponent;
  let submitted: jest.Mock;

  beforeEach(() => {
    submitted = jest.fn();
    fixture = TestBed.createComponent(NetworkEnableFirewallModalComponent);
    component = fixture.componentInstance;
    component.submitted.subscribe(submitted);
    fixture.componentRef.setInput('overview', OVERVIEW);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  it('opens the chosen ports; protected ones are always open', () => {
    component['submit']();
    expect(submitted).toHaveBeenCalledWith({
      type: 'enableFirewall',
      ports: [
        { port: 443, protocol: 'tcp' },
        { port: 51820, protocol: 'udp' },
      ],
    });
    expect(component.open()).toBe(false);
  });

  it('leaves out ports that are switched off', () => {
    const [ssh, https] = component['options']();

    component['choose'](ssh, false);
    component['choose'](https, false);
    expect(component['options']()[0].checked).toBe(true);
    component['submit']();
    expect(submitted).toHaveBeenCalledWith({
      type: 'enableFirewall',
      ports: [{ port: 51820, protocol: 'udp' }],
    });
  });
});
