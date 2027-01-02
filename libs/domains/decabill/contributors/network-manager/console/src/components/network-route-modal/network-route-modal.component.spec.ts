import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { OWNED_OVERVIEW } from '../../testing/network-manager.testing';

import { NetworkRouteModalComponent } from './network-route-modal.component';

describe('NetworkRouteModalComponent', () => {
  let fixture: ComponentFixture<NetworkRouteModalComponent>;
  let component: NetworkRouteModalComponent;
  let submitted: jest.Mock;

  beforeEach(() => {
    submitted = jest.fn();
    fixture = TestBed.createComponent(NetworkRouteModalComponent);
    component = fixture.componentInstance;
    component.submitted.subscribe(submitted);
    fixture.componentRef.setInput('overview', OWNED_OVERVIEW);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  it('does not offer interfaces of another add-on', () => {
    const options = [...document.querySelectorAll('#nmRouteInterface option')].map((option) =>
      option.textContent?.trim(),
    );

    expect(options).toContain('enp7s0');
    expect(options).not.toContain('dic-0a1b2c3d');
  });

  it('adds a route once it is complete', () => {
    component['submit']();
    expect(submitted).not.toHaveBeenCalled();

    Object.assign(component['form'](), { destination: '10.9.0.0/16', gateway: '10.0.0.1' });
    component['submit']();
    expect(submitted).toHaveBeenCalledWith({
      type: 'addRoute',
      route: { destination: '10.9.0.0/16', gateway: '10.0.0.1' },
    });
    expect(component.open()).toBe(false);
  });
});
