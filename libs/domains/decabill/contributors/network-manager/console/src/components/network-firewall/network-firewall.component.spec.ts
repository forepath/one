import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import { NetworkServicePresetsFacade } from '../../state/network-service-presets/network-service-presets.facade';
import {
  clickTestId,
  createNetworkManagerFacade,
  createNetworkServicePresetsFacade,
  findByTestId,
} from '../../testing/network-facades.testing';
import { OVERVIEW, OWNED_OVERVIEW } from '../../testing/network-manager.testing';
import { SERVICE_PRESET, SERVICE_REF } from '../../testing/network-presets.testing';
import type { NetworkConfirmation } from '../../types/network-manager-tab.types';
import type { NetworkManagerOverview } from '../../types/network-manager.types';

import { NetworkFirewallComponent } from './network-firewall.component';

describe('NetworkFirewallComponent', () => {
  const [protectedRule, rule, foreignRule] = OVERVIEW.firewall.rules;
  let facade: ReturnType<typeof createNetworkManagerFacade>;
  let fixture: ComponentFixture<NetworkFirewallComponent>;
  let component: NetworkFirewallComponent;
  let asked: NetworkConfirmation[];

  beforeEach(() => {
    asked = [];
    facade = createNetworkManagerFacade();
    TestBed.configureTestingModule({
      imports: [NetworkFirewallComponent],
      providers: [
        { provide: NetworkManagerFacade, useValue: facade },
        { provide: NetworkServicePresetsFacade, useValue: createNetworkServicePresetsFacade([SERVICE_PRESET]) },
        { provide: NOTIFY, useValue: { success: jest.fn(), error: jest.fn() } },
      ],
    });
    fixture = TestBed.createComponent(NetworkFirewallComponent);
    component = fixture.componentInstance;
    component.confirmationRequested.subscribe((confirmation) => asked.push(confirmation));
    fixture.componentRef.setInput('ref', SERVICE_REF);
    fixture.detectChanges();
  });

  function show(overview: NetworkManagerOverview): void {
    facade.overview$.next(overview);
    fixture.detectChanges();
  }

  const withFirewall = (change: Partial<NetworkManagerOverview['firewall']>): NetworkManagerOverview => ({
    ...OVERVIEW,
    firewall: { ...OVERVIEW.firewall, ...change },
  });

  it('shows the firewall and its rules; header actions are icons', () => {
    expect(findByTestId(fixture, 'network-manager-firewall')).not.toBeNull();
    expect(findByTestId(fixture, 'network-manager-rules')).not.toBeNull();
    expect(findByTestId(fixture, 'network-manager-disable-firewall')).not.toBeNull();

    for (const button of Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('fpc-button'))) {
      expect(button.textContent?.trim()).toBe('');
    }
  });

  it('asks before it removes a rule; protected and foreign rules stay', () => {
    expect(component['rowMenu'](protectedRule)).toEqual([]);
    expect(component['rowMenu'](foreignRule)).toEqual([]);
    expect(component['rowMenu'](rule)).toEqual([expect.objectContaining({ id: 'delete' })]);

    component['chooseAction'](rule, 'delete');
    expect(facade.apply).not.toHaveBeenCalled();
    asked[0].run();
    expect(facade.apply).toHaveBeenCalledWith({ type: 'deleteRule', ruleId: 'rule-2' });
  });

  it('asks before the firewall is disabled', () => {
    clickTestId(fixture, 'network-manager-disable-firewall');
    expect(facade.apply).not.toHaveBeenCalled();
    asked[0].run();
    expect(facade.apply).toHaveBeenCalledWith({ type: 'disableFirewall' });
  });

  it('locks rules of a preset and opens the switches of the preset instead', () => {
    const preset = { assignmentId: 'assignment-1', presetId: 'preset-1', name: 'Web server', ruleId: 'rule-web' };
    const fromPreset = { ...rule, preset };

    show(withFirewall({ rules: [protectedRule, fromPreset, foreignRule] }));
    expect(findByTestId(fixture, 'network-manager-rule-preset')?.textContent).toContain('Web server');
    expect(component['rowMenu'](fromPreset).map((item) => item.id)).toEqual(['preset']);

    component['chooseAction'](fromPreset, 'preset');
    fixture.detectChanges();
    expect(findByTestId(fixture, 'network-service-preset-switches')).not.toBeNull();
    expect(facade.apply).not.toHaveBeenCalled();
  });

  it('locks rules of another add-on', () => {
    const owned = OWNED_OVERVIEW.firewall.rules[3];
    const column = (id: string): (typeof component)['columns'][number] | undefined =>
      component['columns'].find((candidate) => candidate.id === id);

    show(OWNED_OVERVIEW);
    expect(component['rowMenu'](owned)).toEqual([]);
    expect(component['columns'][0].state?.(owned)).toEqual({
      label: 'Managed by Interconnect',
      tone: 'info',
      icon: 'lock',
    });
    expect(column('interface')?.value?.(owned)).toBe('dic-* > dic-*');
    expect(column('chain')?.hidden).toBe(true);
    expect(findByTestId(fixture, 'network-manager-rule-owner')?.textContent).toContain('Interconnect');
  });

  it('hides writes without write access', () => {
    facade.writable$.next(false);
    fixture.detectChanges();

    expect(findByTestId(fixture, 'network-manager-disable-firewall')).toBeNull();
    expect(findByTestId(fixture, 'network-manager-add-rule')).toBeNull();
    expect(component['rowMenu'](rule)).toEqual([]);
  });

  it('manages rules while the firewall is off', () => {
    show(withFirewall({ active: null, rules: OVERVIEW.firewall.rules.map((row) => ({ ...row, inEffect: false })) }));

    expect(findByTestId(fixture, 'network-manager-rules-staged')).not.toBeNull();
    expect(findByTestId(fixture, 'network-manager-add-rule')).not.toBeNull();
    expect(findByTestId(fixture, 'network-manager-enable-firewall')).not.toBeNull();
    expect(component['rowMenu']({ ...rule, inEffect: false })).toEqual([expect.objectContaining({ id: 'delete' })]);
  });

  it('hides rule actions without any firewall tooling', () => {
    show(withFirewall({ active: null, rulesBackend: null, rules: [] }));

    expect(findByTestId(fixture, 'network-manager-add-rule')).toBeNull();
    expect(findByTestId(fixture, 'network-manager-rules-staged')).toBeNull();
  });

  it('warns about Docker and a missing firewall, and opens the dialogs', () => {
    show({ ...withFirewall({ active: null }), dockerDetected: true });

    expect(findByTestId(fixture, 'network-manager-docker-caveat')).not.toBeNull();
    expect(findByTestId(fixture, 'network-manager-firewall-inactive')).not.toBeNull();
    clickTestId(fixture, 'network-manager-enable-firewall');
    expect(component['enableOpen']()).toBe(true);
    clickTestId(fixture, 'network-manager-add-rule');
    expect(component['ruleOpen']()).toBe(true);
  });
});
