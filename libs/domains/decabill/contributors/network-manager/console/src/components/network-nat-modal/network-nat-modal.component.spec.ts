import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { OVERVIEW } from '../../testing/network-manager.testing';

import { NetworkNatModalComponent } from './network-nat-modal.component';

describe('NetworkNatModalComponent', () => {
  let fixture: ComponentFixture<NetworkNatModalComponent>;
  let component: NetworkNatModalComponent;
  let submitted: jest.Mock;

  beforeEach(() => {
    submitted = jest.fn();
    fixture = TestBed.createComponent(NetworkNatModalComponent);
    component = fixture.componentInstance;
    component.submitted.subscribe(submitted);
    fixture.componentRef.setInput('overview', OVERVIEW);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  function reopen(): void {
    component.open.set(false);
    fixture.detectChanges();
    component.open.set(true);
    fixture.detectChanges();
  }

  it('proposes the primary interface', () => {
    expect(component['interfaceName']()).toBe('eth0');
    component['interfaceName'].set('enp7s0');
    component['source'].set('office');
    component['submit']();
    expect(submitted).not.toHaveBeenCalled();

    component['source'].set(' 10.0.0.0/8 ');
    component['submit']();
    expect(submitted).toHaveBeenCalledWith({ type: 'addMasquerade', interface: 'enp7s0', source: '10.0.0.0/8' });

    reopen();
    expect([component['source'](), component['interfaceName']()]).toEqual(['', 'eth0']);
  });
});
