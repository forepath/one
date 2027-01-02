import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { NetworkIpsFacade } from '../../state/network-ips/network-ips.facade';
import { NetworkServicePresetsFacade } from '../../state/network-service-presets/network-service-presets.facade';
import {
  clickTestId,
  createNetworkIpsFacade,
  createNetworkServicePresetsFacade,
  findByTestId,
} from '../../testing/network-facades.testing';
import { IPS_STATE, SERVICE_REF } from '../../testing/network-presets.testing';
import type { NetworkIpsView } from '../../types/network-manager-tab.types';
import type { NetworkIpsState } from '../../types/network-presets.types';

import { NetworkIpsComponent } from './network-ips.component';

describe('NetworkIpsComponent', () => {
  const notify = { success: jest.fn(), error: jest.fn(), warning: jest.fn() };
  let facade: ReturnType<typeof createNetworkIpsFacade>;
  let fixture: ComponentFixture<NetworkIpsComponent>;
  let component: NetworkIpsComponent;

  beforeEach(() => jest.clearAllMocks());

  function render(ips: NetworkIpsState = IPS_STATE, view: NetworkIpsView = 'ips', writable = true): void {
    facade = createNetworkIpsFacade(ips);
    TestBed.configureTestingModule({
      imports: [NetworkIpsComponent],
      providers: [
        { provide: NetworkIpsFacade, useValue: facade },
        { provide: NetworkServicePresetsFacade, useValue: createNetworkServicePresetsFacade() },
        { provide: NOTIFY, useValue: notify },
      ],
    });
    fixture = TestBed.createComponent(NetworkIpsComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('ref', SERVICE_REF);
    fixture.componentRef.setInput('view', view);
    fixture.componentRef.setInput('writable', writable);
    fixture.detectChanges();
  }

  it('shows state, protections and the rules of an existing Fail2Ban setup', () => {
    render();

    expect(facade.enter).toHaveBeenCalledWith(SERVICE_REF);
    expect(findByTestId(fixture, 'network-ips')?.textContent).toContain('Detect and block');
    expect(findByTestId(fixture, 'network-ips-foreign')?.textContent).toContain('postfix-own');
    expect(findByTestId(fixture, 'network-ips-protection-list')?.textContent).toContain('SSH logins');
    expect(findByTestId(fixture, 'network-ips-disable')).not.toBeNull();
    expect(findByTestId(fixture, 'network-ips-enable')).toBeNull();
  });

  it('is turned on with the chosen mode', () => {
    render({ ...IPS_STATE, status: 'off', mode: 'detect', live: null });

    expect(findByTestId(fixture, 'network-ips-notice-off')).not.toBeNull();
    clickTestId(fixture, 'network-ips-enable');
    clickTestId(fixture, 'network-ips-enable-submit');
    expect(facade.change).toHaveBeenCalledWith({ type: 'enable', mode: 'detect' });

    facade.outcome$.next({ type: 'enable', isConfirmed: true });
    fixture.detectChanges();
    expect(component['enableOpen']()).toBe(false);
    expect(notify.success).not.toHaveBeenCalled();
  });

  it('offers no action while it is set up', () => {
    render({ ...IPS_STATE, status: 'installing', live: null });
    expect(findByTestId(fixture, 'network-ips-enable')).toBeNull();

    facade.ips$.next(IPS_STATE);
    facade.transitional$.next(false);
    fixture.detectChanges();
    expect(findByTestId(fixture, 'network-ips-edit')).not.toBeNull();
  });

  it('asks before it is turned off', () => {
    render();
    clickTestId(fixture, 'network-ips-disable');
    expect(facade.change).not.toHaveBeenCalled();
    component['disable']();
    expect(facade.change).toHaveBeenCalledWith({ type: 'disable' });
    expect(component['disableOpen']()).toBe(false);
  });

  it('blocks and unblocks single addresses', () => {
    render(IPS_STATE, 'ips-blocked');

    const list = findByTestId(fixture, 'network-ips-blocked')?.textContent;

    expect(list).toContain('198.51.100.7');
    expect(list).toContain('Until unblocked');

    component['openAddress']('block');
    component['saveAddress']('198.51.100.9');
    expect(facade.change).toHaveBeenCalledWith({ type: 'block', address: '198.51.100.9' });
    facade.outcome$.next({ type: 'block', isConfirmed: true });
    fixture.detectChanges();
    expect(component['addressOpen']()).toBe(false);
    facade.outcome$.next({ type: 'unblock', isConfirmed: true });
    fixture.detectChanges();
    expect(notify.success).toHaveBeenCalledTimes(2);
  });

  it('keeps the dialog open with the reason when an address must not be blocked', () => {
    render(IPS_STATE, 'ips-blocked');
    component['openAddress']('block');
    facade.actionError$.next('The address cannot be blocked.');
    fixture.detectChanges();

    expect(component['addressOpen']()).toBe(true);
    expect(document.body.textContent).toContain('cannot be blocked');
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('shows errors as a message without a dialog', () => {
    render();
    facade.actionError$.next('unreachable');
    expect(notify.error).toHaveBeenCalledWith('unreachable');
  });

  it('adds and removes own allowed addresses only', () => {
    render(IPS_STATE, 'ips-allowlist');

    const [own, builtin] = component['allowed']();

    expect(component['allowedMenu'](own)).toHaveLength(1);
    expect(component['allowedMenu'](builtin)).toEqual([]);

    component['openAddress']('allow');
    component['saveAddress']('192.0.2.0/24');
    expect(facade.change).toHaveBeenCalledWith({
      type: 'saveSettings',
      settings: { allowlist: ['203.0.113.0/24', '192.0.2.0/24'] },
    });
    component['removeAllowed']('203.0.113.0/24');
    expect(facade.change).toHaveBeenLastCalledWith({ type: 'saveSettings', settings: { allowlist: [] } });
  });

  it('warns when a change was not confirmed', () => {
    render();
    facade.outcome$.next({ type: 'saveSettings', isConfirmed: false });
    fixture.detectChanges();
    expect(notify.warning).toHaveBeenCalled();
    expect(notify.success).not.toHaveBeenCalled();

    facade.outcome$.next({ type: 'saveSettings', isConfirmed: true });
    fixture.detectChanges();
    expect(notify.success).toHaveBeenCalledTimes(1);
  });

  it('offers nothing to change without write access', () => {
    render(IPS_STATE, 'ips', false);

    expect(findByTestId(fixture, 'network-ips-edit')).toBeNull();
    expect(findByTestId(fixture, 'network-ips-disable')).toBeNull();
    expect(component['blockedMenu']()).toEqual([]);
  });
});
