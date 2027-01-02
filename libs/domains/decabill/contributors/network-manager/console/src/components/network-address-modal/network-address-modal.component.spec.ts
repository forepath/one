import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { NetworkAddressModalComponent } from './network-address-modal.component';

describe('NetworkAddressModalComponent', () => {
  let fixture: ComponentFixture<NetworkAddressModalComponent>;
  let component: NetworkAddressModalComponent;
  let submitted: jest.Mock;

  beforeEach(() => {
    submitted = jest.fn();
    fixture = TestBed.createComponent(NetworkAddressModalComponent);
    component = fixture.componentInstance;
    component.submitted.subscribe(submitted);
    fixture.componentRef.setInput('interfaceName', 'eth0');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  function reopen(): void {
    component.open.set(false);
    fixture.detectChanges();
    component.open.set(true);
    fixture.detectChanges();
  }

  it('adds an address, and starts empty again', () => {
    component['address'].set('example.com');
    component['submit']();
    expect(submitted).not.toHaveBeenCalled();

    component['address'].set(' 10.0.0.5/24 ');
    component['submit']();
    expect(submitted).toHaveBeenCalledWith({ type: 'addAddress', interface: 'eth0', address: '10.0.0.5/24' });
    expect(component.open()).toBe(false);

    reopen();
    expect(component['address']()).toBe('');
  });
});
