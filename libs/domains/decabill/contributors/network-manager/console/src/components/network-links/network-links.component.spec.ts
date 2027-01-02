import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import { clickTestId, createNetworkManagerFacade, findByTestId } from '../../testing/network-facades.testing';
import { LINKS_OVERVIEW } from '../../testing/network-manager.testing';
import type { NetworkConfirmation } from '../../types/network-manager-tab.types';

import { NetworkLinksComponent } from './network-links.component';

describe('NetworkLinksComponent', () => {
  let facade: ReturnType<typeof createNetworkManagerFacade>;
  let fixture: ComponentFixture<NetworkLinksComponent>;
  let component: NetworkLinksComponent;

  beforeEach(() => {
    facade = createNetworkManagerFacade();
    TestBed.configureTestingModule({
      imports: [NetworkLinksComponent],
      providers: [{ provide: NetworkManagerFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(NetworkLinksComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });
  let asked: NetworkConfirmation[];

  beforeEach(() => {
    asked = [];
    component.confirmationRequested.subscribe((confirmation) => asked.push(confirmation));
  });

  const [systemBond, decabillBond] = LINKS_OVERVIEW.bonds ?? [];
  const [systemVlan, decabillVlan, waitingVlan] = LINKS_OVERVIEW.vlans ?? [];

  beforeEach(() => {
    facade.overview$.next(LINKS_OVERVIEW);
    fixture.detectChanges();
  });

  it('lists bonds and VLANs; only those of Decabill can be edited and deleted', () => {
    expect(findByTestId(fixture, 'network-manager-bonds')?.textContent).toContain('bond0');
    expect(findByTestId(fixture, 'network-manager-vlans')?.textContent).toContain('tenant5');
    expect(component['rowMenu'](systemBond)).toEqual([]);
    expect(component['rowMenu'](decabillBond).map((item) => item.id)).toEqual(['edit', 'delete']);
    expect(component['rowMenu'](systemVlan)).toEqual([]);
    expect(component['rowMenu'](decabillVlan).map((item) => item.id)).toEqual(['edit', 'delete']);
  });

  it('shows where a link comes from and what it waits for', () => {
    const [bondState, vlanState] = [component['bondColumns'][0].state, component['vlanColumns'][0].state];

    expect(bondState?.(systemBond)).toMatchObject({ label: 'System', tone: 'neutral' });
    expect(bondState?.(decabillBond)).toMatchObject({ label: 'Decabill', tone: 'success' });
    expect(bondState?.({ ...decabillBond, status: 'missing' })?.tone).toBe('warning');
    expect(vlanState?.(decabillVlan)?.label).toBe('Decabill');
    expect(vlanState?.(waitingVlan)?.label).toBe('Waiting for the parent interface');
    expect(vlanState?.({ ...waitingVlan, status: 'parent_unsupported' })?.label).toContain('Layer 3');
  });

  it('asks before it removes a link; system links are locked even when an action arrives', () => {
    component['chooseBondAction'](systemBond, 'delete');
    component['chooseVlanAction'](systemVlan, 'delete');
    expect(asked).toEqual([]);

    component['chooseBondAction'](decabillBond, 'delete');
    component['chooseVlanAction'](decabillVlan, 'delete');
    asked.forEach((confirmation) => confirmation.run());
    expect(facade.apply.mock.calls).toEqual([
      [{ type: 'deleteBond', entryId: 'bond-entry-1' }],
      [{ type: 'deleteVlan', entryId: 'vlan-entry-1' }],
    ]);
  });

  it('opens the forms to edit and to create', () => {
    component['chooseVlanAction'](decabillVlan, 'edit');
    expect(component['vlanOpen']()).toBe(true);
    expect(component['editedVlan']()).toBe(decabillVlan);

    component['chooseBondAction'](decabillBond, 'edit');
    expect(component['editedBond']()).toBe(decabillBond);
    clickTestId(fixture, 'network-manager-create-bond');
    expect(component['editedBond']()).toBeNull();
    clickTestId(fixture, 'network-manager-create-vlan');
    expect(component['editedVlan']()).toBeNull();
  });

  it('offers nothing to change without write access', () => {
    facade.writable$.next(false);
    fixture.detectChanges();

    expect(findByTestId(fixture, 'network-manager-create-bond')).toBeNull();
    expect(findByTestId(fixture, 'network-manager-create-vlan')).toBeNull();
    expect(component['rowMenu'](decabillBond)).toEqual([]);
  });
});
