import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { NetworkPresetServicesFacade } from '../../state/network-preset-services/network-preset-services.facade';
import { clickTestId, createNetworkPresetServicesFacade, findByTestId } from '../../testing/network-facades.testing';
import { PRESET_DETAIL, SERVICE_PRESET } from '../../testing/network-presets.testing';
import type { NetworkPresetService } from '../../types/network-presets.types';

import { NetworkPresetServicesModalComponent } from './network-preset-services-modal.component';

const SERVICES: NetworkPresetService[] = [
  { subscriptionId: 'sub-1', itemId: 'item-1', name: 'web-1', subscriptionNumber: 'SUB-1', presetIds: [] },
  { subscriptionId: 'sub-2', itemId: 'item-2', name: 'web-2', subscriptionNumber: 'SUB-2', presetIds: [] },
];

describe('NetworkPresetServicesModalComponent', () => {
  const notify = { success: jest.fn(), error: jest.fn(), warning: jest.fn() };
  let facade: ReturnType<typeof createNetworkPresetServicesFacade>;
  let fixture: ComponentFixture<NetworkPresetServicesModalComponent>;
  let component: NetworkPresetServicesModalComponent;

  beforeEach(() => {
    jest.clearAllMocks();
    facade = createNetworkPresetServicesFacade();
    facade.services$.next(SERVICES);
    TestBed.configureTestingModule({
      imports: [NetworkPresetServicesModalComponent],
      providers: [
        { provide: NetworkPresetServicesFacade, useValue: facade },
        { provide: NOTIFY, useValue: notify },
      ],
    });
    fixture = TestBed.createComponent(NetworkPresetServicesModalComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('presetId', 'preset-1');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
  });

  it('follows the preset while it is open', () => {
    expect(facade.open.mock.calls).toEqual([['preset-1', false]]);
    component.open.set(false);
    fixture.detectChanges();
    expect(facade.close).toHaveBeenCalledTimes(1);
  });

  it('applies the preset to the chosen services', () => {
    expect(component['assignments']()).toEqual([SERVICE_PRESET]);
    expect(component['serviceItems']()).toEqual([
      { id: 'item-1', label: 'web-1', hint: 'SUB-1' },
      { id: 'item-2', label: 'web-2', hint: 'SUB-2' },
    ]);
    component['assign']();
    expect(facade.assign).not.toHaveBeenCalled();

    component['selected'].set(['item-2']);
    component['assign']();
    expect(facade.assign).toHaveBeenCalledWith([SERVICES[1]]);
  });

  it('says how it ended and which services were left out', () => {
    component['selected'].set(['item-2']);
    facade.outcome$.next({ type: 'assigned', assigned: 1, skipped: 0 });
    fixture.detectChanges();
    expect(notify.success).toHaveBeenCalledTimes(1);
    expect(notify.warning).not.toHaveBeenCalled();
    expect(component['selected']()).toEqual([]);
    expect(facade.dismissOutcome).toHaveBeenCalled();

    facade.outcome$.next({ type: 'assigned', assigned: 0, skipped: 2 });
    fixture.detectChanges();
    expect(notify.success).toHaveBeenCalledTimes(1);
    expect(notify.warning).toHaveBeenCalledWith(expect.stringMatching(/: 2$/));
  });

  it('lets admins choose the customer of a provided preset first', () => {
    component['selected'].set(['item-1']);
    component['chooseCustomer']('user-2');
    expect(facade.chooseCustomer).toHaveBeenCalledWith('user-2');
    expect(component['selected']()).toEqual([]);
  });

  it('goes on after a failed service', () => {
    facade.preset$.next({
      ...PRESET_DETAIL,
      rolloutState: 'halted',
      assignments: [{ ...SERVICE_PRESET, state: 'failed', error: 'Not reachable' }],
    });
    facade.canResume$.next(true);
    fixture.detectChanges();

    expect(findByTestId(fixture, 'network-preset-halted')).not.toBeNull();
    clickTestId(fixture, 'network-preset-resume');
    expect(facade.resume).toHaveBeenCalled();

    facade.outcome$.next({ type: 'resumed' });
    fixture.detectChanges();
    expect(notify.success).toHaveBeenCalledWith('The rollout goes on.');
  });

  it('tells admins that only the customers with a failed service wait', () => {
    facade.preset$.next({ ...PRESET_DETAIL, rolloutState: 'halted' });
    fixture.componentRef.setInput('adminMode', true);
    fixture.detectChanges();
    expect(findByTestId(fixture, 'network-preset-halted')?.textContent).toContain('other customers are not affected');
  });

  it('notes what is switched on a server', () => {
    expect(component['note'](SERVICE_PRESET)).toBeNull();
    expect(component['note']({ ...SERVICE_PRESET, overrides: { a: true, b: false } })).toBe(
      'Switched on this server: 2',
    );
  });
});
