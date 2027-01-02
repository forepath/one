import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { NetworkServicePresetsFacade } from '../../state/network-service-presets/network-service-presets.facade';
import { clickTestId, createNetworkServicePresetsFacade, findByTestId } from '../../testing/network-facades.testing';
import { SERVICE_PRESET, SERVICE_REF } from '../../testing/network-presets.testing';
import type { NetworkServicePreset } from '../../types/network-presets.types';

import { NetworkServicePresetsComponent } from './network-service-presets.component';

describe('NetworkServicePresetsComponent', () => {
  const notify = { success: jest.fn(), error: jest.fn() };
  let facade: ReturnType<typeof createNetworkServicePresetsFacade>;
  let fixture: ComponentFixture<NetworkServicePresetsComponent>;
  let component: NetworkServicePresetsComponent;

  beforeEach(() => {
    jest.clearAllMocks();
    facade = createNetworkServicePresetsFacade([SERVICE_PRESET]);
    facade.canAdd$.next(true);
    TestBed.configureTestingModule({
      imports: [NetworkServicePresetsComponent],
      providers: [
        { provide: NetworkServicePresetsFacade, useValue: facade },
        { provide: NOTIFY, useValue: notify },
      ],
    });
    fixture = TestBed.createComponent(NetworkServicePresetsComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('ref', SERVICE_REF);
    fixture.componentRef.setInput('kind', 'firewall');
    fixture.componentRef.setInput('writable', true);
    fixture.detectChanges();
  });

  const idsOf = (preset: NetworkServicePreset): string[] => component['rowMenu'](preset).map((item) => item.id);

  it('lists the presets and applies another one', () => {
    expect(facade.enter).toHaveBeenCalledWith(SERVICE_REF, 'firewall');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Web server');

    clickTestId(fixture, 'network-service-preset-add');
    expect(component['addOpen']()).toBe(true);
    facade.outcome$.next({ type: 'attach', state: 'sync', error: null });
    fixture.detectChanges();
    expect(component['addOpen']()).toBe(false);
    expect(notify.success).toHaveBeenCalledTimes(1);
    expect(facade.dismissOutcome).toHaveBeenCalled();
  });

  it('offers no further preset when none fits', () => {
    facade.canAdd$.next(false);
    fixture.detectChanges();
    expect(findByTestId(fixture, 'network-service-preset-add')).toBeNull();
  });

  it('switches single rules for this service', () => {
    component.openSwitches('unknown');
    expect(component['switchOpen']()).toBe(false);

    component.openSwitches('assignment-1');
    expect(component['switchOpen']()).toBe(true);
    component['saveSwitches'](['rule-office']);
    expect(facade.change).toHaveBeenCalledWith({
      type: 'saveOverrides',
      assignmentId: 'assignment-1',
      overrides: { 'rule-web': false, 'rule-office': true },
    });
  });

  it('offers the update only when there is one', () => {
    const outdated: NetworkServicePreset = { ...SERVICE_PRESET, state: 'update_available' };

    expect(idsOf(SERVICE_PRESET)).toEqual(['switches', 'detach']);
    expect(idsOf(outdated)).toEqual(['update', 'switches', 'detach']);
    expect(component['rowMenu']({ ...SERVICE_PRESET, state: 'failed' })[0].label).toBe('Try again');
    component['chooseAction'](outdated, 'update');
    expect(facade.change).toHaveBeenCalledWith({ type: 'update', assignmentId: 'assignment-1' });
  });

  it('asks before a preset is removed', () => {
    component['chooseAction'](SERVICE_PRESET, 'detach');
    expect(facade.change).not.toHaveBeenCalled();
    expect(component['detachOpen']()).toBe(true);
    component['detach']();
    expect(facade.change).toHaveBeenCalledWith({ type: 'detach', assignmentId: 'assignment-1' });
    expect(component['detachOpen']()).toBe(false);
  });

  it('says nothing yet while a preset waits, and why one failed', () => {
    facade.outcome$.next({ type: 'attach', state: 'pending', error: null });
    fixture.detectChanges();
    expect(notify.success).not.toHaveBeenCalled();
    expect(notify.error).not.toHaveBeenCalled();

    facade.outcome$.next({ type: 'update', state: 'failed', error: 'Not reachable' });
    fixture.detectChanges();
    expect(notify.error).toHaveBeenCalledWith('Not reachable');
  });

  it('shows failures in the dialog, or as a message without one', () => {
    component['openAdd']();
    facade.actionError$.next('The service already has this preset.');
    fixture.detectChanges();
    expect(component['addOpen']()).toBe(true);
    expect(document.body.textContent).toContain('already has this preset');
    expect(notify.error).not.toHaveBeenCalled();

    component['addOpen'].set(false);
    facade.actionError$.next('unreachable');
    expect(notify.error).toHaveBeenCalledWith('unreachable');
  });

  it('is read-only without write access', () => {
    fixture.componentRef.setInput('writable', false);
    fixture.detectChanges();
    expect(findByTestId(fixture, 'network-service-preset-add')).toBeNull();
    expect(idsOf(SERVICE_PRESET)).toEqual(['switches']);
  });
});
