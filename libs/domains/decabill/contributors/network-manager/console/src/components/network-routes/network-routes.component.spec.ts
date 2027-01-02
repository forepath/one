import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import { clickTestId, createNetworkManagerFacade, findByTestId } from '../../testing/network-facades.testing';
import { OWNED_OVERVIEW } from '../../testing/network-manager.testing';
import type { NetworkConfirmation } from '../../types/network-manager-tab.types';
import type { NetworkRoute } from '../../types/network-manager.types';

import { NetworkRoutesComponent } from './network-routes.component';

const ROUTE: NetworkRoute = {
  destination: '10.201.0.0/24',
  gateway: null,
  device: 'dic-0a1b2c3d',
  metric: 100,
  protocol: 'boot',
  family: 'ipv4',
  managed: false,
  entryId: null,
  owner: { module: 'interconnect', label: 'Interconnect' },
};

describe('NetworkRoutesComponent', () => {
  let facade: ReturnType<typeof createNetworkManagerFacade>;
  let fixture: ComponentFixture<NetworkRoutesComponent>;
  let component: NetworkRoutesComponent;

  beforeEach(() => {
    facade = createNetworkManagerFacade();
    TestBed.configureTestingModule({
      imports: [NetworkRoutesComponent],
      providers: [{ provide: NetworkManagerFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(NetworkRoutesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });
  let asked: NetworkConfirmation[];

  beforeEach(() => {
    asked = [];
    component.confirmationRequested.subscribe((confirmation) => asked.push(confirmation));
  });

  it('locks routes of another add-on', () => {
    facade.overview$.next({ ...OWNED_OVERVIEW, routes: [ROUTE] });
    fixture.detectChanges();

    expect(findByTestId(fixture, 'network-manager-routes')).not.toBeNull();
    expect(findByTestId(fixture, 'network-manager-route-owner')?.textContent).toContain('Interconnect');
    expect(component['rowMenu'](ROUTE)).toEqual([]);
  });

  it('removes routes that were added by hand, also on such an interface', () => {
    const own = { ...ROUTE, managed: true, entryId: 'r1', owner: null };

    expect(component['rowMenu'](own)).toHaveLength(1);
    component['chooseAction'](ROUTE, 'delete');
    expect(asked).toEqual([]);
    component['chooseAction'](own, 'delete');
    asked[0].run();
    expect(facade.apply).toHaveBeenCalledWith({ type: 'removeRoute', entryId: 'r1' });

    facade.writable$.next(false);
    expect(component['rowMenu'](own)).toEqual([]);
  });

  it('shows who set a route and opens the form', () => {
    expect(component['originLabel']({ ...ROUTE, owner: null })).toBe('boot');
    expect(component['originLabel']({ ...ROUTE, owner: null, managed: true })).toBe('Decabill');
    clickTestId(fixture, 'network-manager-add-route');
    expect(component['routeOpen']()).toBe(true);
  });
});
