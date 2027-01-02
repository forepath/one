import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { NetworkIpsAddressModalComponent } from './network-ips-address-modal.component';

describe('NetworkIpsAddressModalComponent', () => {
  let fixture: ComponentFixture<NetworkIpsAddressModalComponent>;
  let component: NetworkIpsAddressModalComponent;
  let submitted: jest.Mock;

  beforeEach(() => {
    submitted = jest.fn();
    fixture = TestBed.createComponent(NetworkIpsAddressModalComponent);
    component = fixture.componentInstance;
    component.submitted.subscribe(submitted);
    fixture.componentRef.setInput('purpose', 'block');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  function reopen(): void {
    component.open.set(false);
    fixture.detectChanges();
    component.open.set(true);
    fixture.detectChanges();
  }

  it('blocks single addresses only, but allows networks', () => {
    component['address'].set('198.51.100.0/24');
    expect(component['isValid']()).toBe(false);
    component['submit']();
    expect(submitted).not.toHaveBeenCalled();

    fixture.componentRef.setInput('purpose', 'allow');
    expect(component['isValid']()).toBe(true);
  });

  it('sends the address; it stays open until the server agrees', () => {
    component['address'].set(' 198.51.100.9 ');
    component['submit']();
    expect(submitted).toHaveBeenCalledWith('198.51.100.9');
    expect(component.open()).toBe(true);

    reopen();
    expect(component['address']()).toBe('');
  });
});
