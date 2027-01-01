import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { of, throwError } from 'rxjs';

import { NETWORK_PRESETS_POLL_MS } from '../network-manager.constants';
import { NetworkPresetsService } from '../network-presets.service';
import { IPS_STATE, SERVICE_PRESET, SERVICE_REF } from '../network-presets.test-fixtures';
import type { NetworkPresetKind, NetworkServicePreset } from '../network-presets.types';

import { NetworkServicePresetsComponent } from './network-service-presets.component';

describe('NetworkServicePresetsComponent', () => {
  const available = [
    { id: 'preset-2', kind: 'firewall', name: 'Mail', description: 'Mail ports', provided: true },
    { id: 'preset-3', kind: 'ips', name: 'Strict', description: '', provided: true },
  ];
  const notify = { success: jest.fn(), error: jest.fn() };
  let service: Record<string, jest.Mock>;

  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.useRealTimers());

  function render(
    preset: NetworkServicePreset = SERVICE_PRESET,
    kind: NetworkPresetKind = 'firewall',
    writable = true,
  ) {
    service = {
      servicePresets: jest.fn(() => of({ assigned: [preset], available })),
      attachPreset: jest.fn(() => of(preset)),
      saveOverrides: jest.fn(() => of(preset)),
      updateServicePreset: jest.fn(() => of(preset)),
      detachPreset: jest.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({
      imports: [NetworkServicePresetsComponent],
      providers: [
        { provide: NetworkPresetsService, useValue: service },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(NetworkServicePresetsComponent);

    fixture.componentRef.setInput('ref', SERVICE_REF);
    fixture.componentRef.setInput('kind', kind);
    fixture.componentRef.setInput('writable', writable);
    fixture.detectChanges();
    fixture.detectChanges();

    const changed = jest.fn();

    fixture.componentInstance.changed.subscribe(changed);

    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement, changed };
  }

  it('lists the presets of its kind and applies another one', () => {
    const { component, el, changed } = render();

    expect(el.textContent).toContain('Web server');
    expect(component.available().map((preset) => preset.name)).toEqual(['Mail']);
    component.openAdd();
    expect(component.selectedDescription()).toBe('Mail ports');
    component.add();
    expect(service['attachPreset']).toHaveBeenCalledWith(SERVICE_REF, 'preset-2');
    expect(component.addOpen()).toBe(false);
    expect(notify.success).toHaveBeenCalled();
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('allows one IDS / IPS preset per service', () => {
    const { component } = render({ ...SERVICE_PRESET, kind: 'ips', rules: null, ips: IPS_STATE }, 'ips');

    expect(component.available()).toHaveLength(1);
    expect(component.canAdd()).toBe(false);
    component.openSwitches('assignment-1');
    expect(component.switches()).toEqual(['sshd', 'nginx-auth']);
  });

  it('switches single rules for this service and says which have no effect', () => {
    const { component } = render({
      ...SERVICE_PRESET,
      overrides: { 'rule-office': true },
      issues: [{ ref: 'rule-web', code: 'duplicate' }],
    });

    component.openSwitches('assignment-1');
    expect(component.switches()).toEqual(['rule-web', 'rule-office']);
    expect(component.switchItems()[0]).toEqual({
      id: 'rule-web',
      label: 'Allow 443/tcp (Web)',
      hint: 'The same rule exists on this server already',
    });
    component.switches.set(['rule-office']);
    component.saveSwitches();
    expect(service['saveOverrides']).toHaveBeenCalledWith(SERVICE_REF, 'assignment-1', {
      'rule-web': false,
      'rule-office': true,
    });
    expect(component.switchOpen()).toBe(false);
  });

  it('offers the update only when there is one', () => {
    const { component } = render();
    const ids = (preset: NetworkServicePreset) => component.rowMenu(preset).map((item) => item.id);

    expect(ids(SERVICE_PRESET)).toEqual(['switches', 'detach']);
    expect(ids({ ...SERVICE_PRESET, state: 'update_available' })).toEqual(['update', 'switches', 'detach']);
    expect(component.rowMenu({ ...SERVICE_PRESET, state: 'failed' })[0].label).toBe('Try again');
    component.onRowAction({ ...SERVICE_PRESET, state: 'update_available' }, 'update');
    expect(service['updateServicePreset']).toHaveBeenCalledWith(SERVICE_REF, 'assignment-1');
  });

  it('asks before a preset is removed', () => {
    const { component, changed } = render();

    component.onRowAction(SERVICE_PRESET, 'detach');
    expect(service['detachPreset']).not.toHaveBeenCalled();
    expect(component.detachOpen()).toBe(true);
    component.detach();
    expect(service['detachPreset']).toHaveBeenCalledWith(SERVICE_REF, 'assignment-1');
    expect(changed).toHaveBeenCalled();
  });

  it('follows a rollout until it is through', () => {
    jest.useFakeTimers();

    const { changed } = render({ ...SERVICE_PRESET, state: 'pending' });

    service['servicePresets'].mockReturnValue(of({ assigned: [SERVICE_PRESET], available }));
    jest.advanceTimersByTime(NETWORK_PRESETS_POLL_MS * 3);
    expect(service['servicePresets']).toHaveBeenCalledTimes(2);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('shows failures in the dialog, or as a message without one', () => {
    const { component } = render();

    service['attachPreset'].mockReturnValue(throwError(() => ({ error: { code: 'NETWORK_PRESET_ASSIGNED' } })));
    component.openAdd();
    component.add();
    expect(component.addOpen()).toBe(true);
    expect(component.formError()).toContain('already has this preset');
    component.addOpen.set(false);
    service['updateServicePreset'].mockReturnValue(of({ ...SERVICE_PRESET, state: 'failed', error: 'Not reachable' }));
    component.onRowAction(SERVICE_PRESET, 'update');
    expect(notify.error).toHaveBeenCalledWith('Not reachable');
  });

  it('is read-only without write access', () => {
    const { component, el } = render(SERVICE_PRESET, 'firewall', false);

    expect(el.querySelector('[data-testid="network-service-preset-add"]')).toBeNull();
    expect(component.rowMenu(SERVICE_PRESET).map((item) => item.id)).toEqual(['switches']);
  });
});
