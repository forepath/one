import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { clickTestId } from '../../testing/network-facades.testing';

import { NetworkIpsEnableModalComponent } from './network-ips-enable-modal.component';

describe('NetworkIpsEnableModalComponent', () => {
  let fixture: ComponentFixture<NetworkIpsEnableModalComponent>;
  let component: NetworkIpsEnableModalComponent;
  let submitted: jest.Mock;

  beforeEach(() => {
    submitted = jest.fn();
    fixture = TestBed.createComponent(NetworkIpsEnableModalComponent);
    component = fixture.componentInstance;
    component.submitted.subscribe(submitted);
    fixture.componentRef.setInput('currentMode', 'detect');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  function reopen(): void {
    component.open.set(false);
    fixture.detectChanges();
    component.open.set(true);
    fixture.detectChanges();
  }

  it('starts with the mode the service had', () => {
    expect(component['mode']()).toBe('detect');
    component['mode'].set('block');
    fixture.detectChanges();
    expect(component['mode']()).toBe('block');

    reopen();
    expect(component['mode']()).toBe('detect');
  });

  it('sends the chosen mode and shows the error', () => {
    component['mode'].set('block');
    fixture.componentRef.setInput('error', 'Not reachable');
    fixture.detectChanges();
    expect(document.body.textContent).toContain('Not reachable');
    clickTestId(fixture, 'network-ips-enable-submit');
    expect(submitted).toHaveBeenCalledWith('block');
  });
});
