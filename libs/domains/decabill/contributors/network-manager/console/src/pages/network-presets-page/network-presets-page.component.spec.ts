import { Component, input, model } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { CUSTOMER_SELECT } from '@forepath/decabill/frontend/util-contributor-host';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import {
  NETWORK_ADMIN_ROUTE_DATA_KEY,
  NETWORK_PRESET_KIND_ROUTE_DATA_KEY,
} from '../../constants/network-manager.constants';
import { NetworkPresetServicesFacade } from '../../state/network-preset-services/network-preset-services.facade';
import { NetworkPresetsFacade } from '../../state/network-presets/network-presets.facade';
import {
  clickTestId,
  createNetworkPresetServicesFacade,
  createNetworkPresetsFacade,
} from '../../testing/network-facades.testing';
import { FIREWALL_PRESET } from '../../testing/network-presets.testing';
import type { NetworkPreset } from '../../types/network-presets.types';

import { NetworkPresetsPageComponent } from './network-presets-page.component';

@Component({ selector: 'decabill-customer-select', template: '' })
class CustomerSelectComponent {
  readonly inputId = input('');
  readonly selectedUserId = model('');
}

const PROVIDED: NetworkPreset = { ...FIREWALL_PRESET, id: 'preset-9', userId: null, provided: true, readOnly: true };

describe('NetworkPresetsPageComponent', () => {
  const notify = { success: jest.fn(), error: jest.fn(), warning: jest.fn() };
  let facade: ReturnType<typeof createNetworkPresetsFacade>;
  let fixture: ComponentFixture<NetworkPresetsPageComponent>;

  beforeEach(() => jest.clearAllMocks());

  function render(data: Record<string, unknown> = {}): NetworkPresetsPageComponent {
    facade = createNetworkPresetsFacade([FIREWALL_PRESET, PROVIDED]);
    TestBed.configureTestingModule({
      imports: [NetworkPresetsPageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data } } },
        { provide: NetworkPresetsFacade, useValue: facade },
        { provide: NetworkPresetServicesFacade, useValue: createNetworkPresetServicesFacade() },
        { provide: NOTIFY, useValue: notify },
        { provide: CUSTOMER_SELECT, useValue: CustomerSelectComponent },
      ],
    });
    fixture = TestBed.createComponent(NetworkPresetsPageComponent);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  it('shows own and provided presets; provided ones are read-only', () => {
    const page = render();

    expect(facade.enter).toHaveBeenCalledWith('firewall', false);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Web server');
    expect(page['rowMenu'](FIREWALL_PRESET).map((item) => item.id)).toEqual(['edit', 'services', 'delete']);
    // In use: it has to be removed from its services first.
    expect(page['rowMenu'](FIREWALL_PRESET)[2].disabled).toBe(true);
    expect(page['rowMenu'](PROVIDED).map((item) => item.label)).toEqual(['View', 'Services']);
  });

  it('takes kind and area from the route', () => {
    const page = render({ [NETWORK_PRESET_KIND_ROUTE_DATA_KEY]: 'ips', [NETWORK_ADMIN_ROUTE_DATA_KEY]: true });

    expect(facade.enter).toHaveBeenCalledWith('ips', true);
    page['userId'].set('user-2');
    // Another customer sees the provided preset only.
    expect(page['visibleRows']().map((row) => row.id)).toEqual(['preset-9']);
  });

  it('goes on with a stopped rollout', () => {
    const page = render();
    const halted: NetworkPreset = {
      ...FIREWALL_PRESET,
      rolloutState: 'halted',
      assignmentCounts: { pending: 2, sync: 0, update_available: 0, failed: 1 },
    };

    expect(page['rowMenu'](halted).map((item) => item.id)).toContain('resume');
    page['chooseAction'](halted, 'resume');
    expect(facade.change).toHaveBeenCalledWith({ type: 'resume', presetId: 'preset-1' });
    facade.outcome$.next('resume');
    fixture.detectChanges();
    expect(notify.success).toHaveBeenCalledWith('The rollout goes on.');
  });

  it('asks before it deletes, and explains why it cannot', () => {
    const page = render();

    page['chooseAction'](FIREWALL_PRESET, 'delete');
    expect(facade.change).not.toHaveBeenCalled();
    page['confirmDelete']();
    expect(facade.change).toHaveBeenCalledWith({ type: 'delete', presetId: 'preset-1' });

    facade.failure$.next({ type: 'delete', error: 'Services use this preset.' });
    fixture.detectChanges();
    expect(notify.error).toHaveBeenCalledWith('Services use this preset.');
  });

  it('keeps the form open with the error until it is saved', () => {
    const page = render();

    clickTestId(fixture, 'network-preset-create');
    expect(page['formOpen']()).toBe(true);
    expect(page['selected']()).toBeNull();

    facade.failure$.next({ type: 'create', error: 'The name is taken.' });
    fixture.detectChanges();
    expect(page['formError']()).toBe('The name is taken.');
    expect(notify.error).not.toHaveBeenCalled();
    expect(page['formOpen']()).toBe(true);

    facade.outcome$.next('create');
    fixture.detectChanges();
    expect(page['formOpen']()).toBe(false);
    expect(notify.success).toHaveBeenCalledWith('The preset was saved.');
  });

  it('opens a preset and its services', () => {
    const page = render();

    page['chooseAction'](FIREWALL_PRESET, 'edit');
    expect(page['selected']()).toBe(FIREWALL_PRESET);
    page['chooseAction'](PROVIDED, 'services');
    expect(page['servicesOpen']()).toBe(true);
    expect(page['selected']()).toBe(PROVIDED);

    fixture.destroy();
    expect(facade.clear).toHaveBeenCalled();
  });
});
