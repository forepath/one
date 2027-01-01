import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { NETWORK_PRESETS_POLL_MS } from '../network-manager.constants';
import { NetworkPresetsService } from '../network-presets.service';
import { IPS_STATE, SERVICE_REF } from '../network-presets.test-fixtures';
import type { NetworkIpsState } from '../network-presets.types';

import { NetworkIpsComponent, type NetworkIpsView } from './network-ips.component';

describe('NetworkIpsComponent', () => {
  let service: Record<string, jest.Mock>;
  const notify = { success: jest.fn(), error: jest.fn(), warning: jest.fn() };

  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.useRealTimers());

  function render(state: NetworkIpsState = IPS_STATE, view: NetworkIpsView = 'ips', writable = true) {
    service = {
      ips: jest.fn(() => of(state)),
      servicePresets: jest.fn(() => of({ assigned: [], available: [] })),
      enableIps: jest.fn(() => of({ started: true })),
      disableIps: jest.fn(() => of({ started: true })),
      saveIps: jest.fn(() => of({ changeId: 'c', status: 'applied' })),
      blockAddress: jest.fn(() => of({ address: '198.51.100.9' })),
      unblockAddress: jest.fn(() => of({ address: '198.51.100.7' })),
    };
    TestBed.configureTestingModule({
      imports: [NetworkIpsComponent],
      providers: [
        { provide: NetworkPresetsService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(NetworkIpsComponent);

    fixture.componentRef.setInput('ref', SERVICE_REF);
    fixture.componentRef.setInput('view', view);
    fixture.componentRef.setInput('writable', writable);
    fixture.detectChanges();
    fixture.detectChanges();

    const changed = jest.fn();

    fixture.componentInstance.changed.subscribe(changed);

    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement, changed };
  }

  const testId = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`);

  it('shows state, protections and the rules of an existing Fail2Ban setup', () => {
    const { el } = render();

    expect(testId(el, 'network-ips')?.textContent).toContain('Detect and block');
    expect(testId(el, 'network-ips-foreign')?.textContent).toContain('postfix-own');
    expect(testId(el, 'network-ips-protection-list')?.textContent).toContain('SSH logins');
    expect(testId(el, 'network-ips-disable')).not.toBeNull();
    expect(testId(el, 'network-ips-enable')).toBeNull();
  });

  it('is turned on with the chosen mode', () => {
    const { fixture, component, el, changed } = render({ ...IPS_STATE, status: 'off', mode: 'detect', live: null });

    expect(testId(el, 'network-ips-notice-off')).not.toBeNull();
    component.openEnable();
    fixture.detectChanges();
    expect(component.enableMode).toBe('detect');
    component.enableMode = 'block';
    component.enable();
    expect(service['enableIps']).toHaveBeenCalledWith(SERVICE_REF, 'block');
    expect(component.enableOpen()).toBe(false);
    expect(changed).toHaveBeenCalled();
  });

  it('refreshes on its own while it is set up and offers no action meanwhile', () => {
    jest.useFakeTimers();

    const { el, fixture, changed } = render({ ...IPS_STATE, status: 'installing', live: null });

    expect(testId(el, 'network-ips-enable')).toBeNull();
    service['ips'].mockReturnValue(of(IPS_STATE));
    jest.advanceTimersByTime(NETWORK_PRESETS_POLL_MS);
    fixture.detectChanges();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(testId(el, 'network-ips-edit')).not.toBeNull();
    jest.advanceTimersByTime(NETWORK_PRESETS_POLL_MS * 3);
    expect(service['ips']).toHaveBeenCalledTimes(2);
  });

  it('says why the setup failed and when Fail2Ban does not run', () => {
    const { component } = render({ ...IPS_STATE, status: 'failed', error: 'No package source.', live: null });

    expect(component.notice()).toEqual({
      id: 'failed',
      variant: 'danger',
      message: 'IDS / IPS could not be set up. No package source.',
    });
    component.state.set({ ...IPS_STATE, live: { ...IPS_STATE.live!, running: false } });
    expect(component.notice()?.id).toBe('stopped');
  });

  it('blocks and unblocks single addresses', () => {
    const { fixture, component, el } = render(IPS_STATE, 'ips-blocked');

    expect(testId(el, 'network-ips-blocked')?.textContent).toContain('198.51.100.7');
    expect(testId(el, 'network-ips-blocked')?.textContent).toContain('Until unblocked');
    component.openAddress('block');
    component.address = '198.51.100.0/24';
    expect(component.addressValid()).toBe(false);
    component.address = ' 198.51.100.9 ';
    component.submitAddress();
    expect(service['blockAddress']).toHaveBeenCalledWith(SERVICE_REF, '198.51.100.9');
    expect(component.addressOpen()).toBe(false);

    component.unblock('198.51.100.7');
    fixture.detectChanges();
    expect(service['unblockAddress']).toHaveBeenCalledWith(SERVICE_REF, '198.51.100.7');
  });

  it('keeps the dialog open with the reason when an address must not be blocked', () => {
    const { component } = render(IPS_STATE, 'ips-blocked');

    service['blockAddress'].mockReturnValue(throwError(() => ({ error: { code: 'NETWORK_IPS_PROTECTED_ADDRESS' } })));
    component.openAddress('block');
    component.address = '203.0.113.1';
    component.submitAddress();
    expect(component.addressOpen()).toBe(true);
    expect(component.formError()).toContain('cannot be blocked');
    expect(notify.error).not.toHaveBeenCalled();
  });

  it('adds and removes own allowed addresses only', () => {
    const { component } = render(IPS_STATE, 'ips-allowlist');
    const [own, builtin] = component.allowed();

    expect(component.allowedMenu(own)).toHaveLength(1);
    expect(component.allowedMenu(builtin)).toEqual([]);
    expect(builtin.origin).toBe('The server itself');

    component.openAddress('allow');
    component.address = '192.0.2.0/24';
    component.submitAddress();
    expect(service['saveIps']).toHaveBeenCalledWith(SERVICE_REF, { allowlist: ['203.0.113.0/24', '192.0.2.0/24'] });
    component.removeAllowed('203.0.113.0/24');
    expect(service['saveIps']).toHaveBeenLastCalledWith(SERVICE_REF, { allowlist: [] });
  });

  it('warns when a change was not confirmed', () => {
    const { component } = render();

    component.onSaved('rollback_pending');
    expect(notify.warning).toHaveBeenCalled();
    expect(notify.success).not.toHaveBeenCalled();
  });

  it('offers nothing to change without write access', () => {
    const { el, component } = render(IPS_STATE, 'ips', false);

    expect(testId(el, 'network-ips-edit')).toBeNull();
    expect(testId(el, 'network-ips-disable')).toBeNull();
    expect(component.blockedMenu()).toEqual([]);
  });
});
