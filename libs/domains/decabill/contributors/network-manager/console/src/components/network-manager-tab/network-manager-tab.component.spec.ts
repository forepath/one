import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { NetworkIpsFacade } from '../../state/network-ips/network-ips.facade';
import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import { NetworkServicePresetsFacade } from '../../state/network-service-presets/network-service-presets.facade';
import {
  clickTestId,
  createNetworkIpsFacade,
  createNetworkManagerFacade,
  createNetworkServicePresetsFacade,
  findByTestId,
} from '../../testing/network-facades.testing';
import { OVERVIEW } from '../../testing/network-manager.testing';
import type { NetworkManagerViewRef } from '../../types/network-manager.types';

import { NetworkManagerTabComponent } from './network-manager-tab.component';

describe('NetworkManagerTabComponent', () => {
  const notify = { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() };
  let facade: ReturnType<typeof createNetworkManagerFacade>;
  let ipsFacade: ReturnType<typeof createNetworkIpsFacade>;
  let fixture: ComponentFixture<NetworkManagerTabComponent>;

  beforeEach(() => {
    jest.clearAllMocks();
    facade = createNetworkManagerFacade();
    ipsFacade = createNetworkIpsFacade();
    TestBed.configureTestingModule({
      imports: [NetworkManagerTabComponent],
      providers: [
        { provide: NetworkManagerFacade, useValue: facade },
        { provide: NetworkIpsFacade, useValue: ipsFacade },
        { provide: NetworkServicePresetsFacade, useValue: createNetworkServicePresetsFacade() },
        { provide: NOTIFY, useValue: notify },
      ],
    });
    fixture = TestBed.createComponent(NetworkManagerTabComponent);
    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.componentRef.setInput('adminMode', true);
    fixture.detectChanges();
  });

  it('opens the service, and forgets it when the tab is left', () => {
    expect(facade.enter.mock.calls).toEqual([['sub-1', 'item-1', true]]);
    fixture.componentRef.setInput('itemId', 'item-2');
    fixture.detectChanges();
    expect(facade.enter).toHaveBeenLastCalledWith('sub-1', 'item-2', true);

    fixture.destroy();
    expect(facade.clear).toHaveBeenCalled();
  });

  it('toasts failed and finished changes; a pending rollback stays inline', () => {
    facade.actionError$.next('Rule rejected');
    fixture.detectChanges();
    expect(notify.error).toHaveBeenCalledWith('Rule rejected');

    facade.lastChange$.next({ status: 'applied' });
    fixture.detectChanges();
    expect(notify.success).toHaveBeenCalledWith('The change was applied.');

    facade.lastChange$.next({ status: 'rolled_back' });
    fixture.detectChanges();
    expect(notify.error).toHaveBeenLastCalledWith(expect.stringContaining('restored the previous state'));
    expect(facade.dismissNotice).toHaveBeenCalledTimes(3);

    facade.lastChange$.next({ status: 'rollback_pending' });
    fixture.detectChanges();
    expect(findByTestId(fixture, 'network-manager-rollback-pending')).not.toBeNull();
  });

  it.each<[NetworkManagerViewRef, string]>([
    [{ type: 'firewall' }, 'network-manager-firewall'],
    [{ type: 'ports' }, 'network-manager-ports'],
    [{ type: 'interface', id: 'eth0' }, 'network-manager-interface'],
    [{ type: 'links' }, 'network-manager-bonds'],
    [{ type: 'routes' }, 'network-manager-routes'],
    [{ type: 'policy' }, 'network-manager-policy'],
    [{ type: 'forwarding' }, 'network-manager-forwarding'],
    [{ type: 'history' }, 'network-manager-history'],
  ])('shows the view %o', (ref, testId) => {
    facade.selected$.next(ref);
    fixture.detectChanges();
    expect(findByTestId(fixture, testId)).not.toBeNull();
  });

  it('shows the IDS / IPS views in place of the panels', () => {
    facade.selected$.next({ type: 'ips-blocked' });
    fixture.detectChanges();

    expect(ipsFacade.enter).toHaveBeenCalledWith({ subscriptionId: 'sub-1', itemId: 'item-1', adminMode: true });
    expect(findByTestId(fixture, 'network-ips-blocked')).not.toBeNull();
    expect(findByTestId(fixture, 'network-manager-panels')).toBeNull();
  });

  it('leaves the list alone without tooling', () => {
    facade.overview$.next({ ...OVERVIEW, toolingInstalled: false });
    fixture.detectChanges();

    expect(findByTestId(fixture, 'network-manager-tooling-missing')).not.toBeNull();
    expect(findByTestId(fixture, 'network-manager-install')).not.toBeNull();
    expect(findByTestId(fixture, 'network-manager-firewall')).toBeNull();
  });

  it('says what hinders and what goes on', () => {
    facade.overview$.next({ ...OVERVIEW, readOnly: true });
    facade.error$.next('unreachable');
    facade.pendingChange$.next('createRule');
    fixture.detectChanges();

    expect(findByTestId(fixture, 'network-manager-read-only')).not.toBeNull();
    expect(findByTestId(fixture, 'network-manager-error')?.textContent).toContain('unreachable');
    expect(findByTestId(fixture, 'network-manager-applying')).not.toBeNull();
    // The tooling cannot be removed while the add-on is active (only when it leaves the service).
    expect(findByTestId(fixture, 'network-manager-uninstall')).toBeNull();
  });

  it('closes the list on small screens once an entry is open', () => {
    fixture.componentInstance['toggleSidebar']();
    expect(fixture.componentInstance['sidebarOpen']()).toBe(true);
    clickTestId(fixture, 'network-manager-row-routes');
    expect(facade.select).toHaveBeenCalledWith({ type: 'routes' });
    expect(fixture.componentInstance['sidebarOpen']()).toBe(false);
  });

  it('runs a change only after the confirmation', () => {
    const component = fixture.componentInstance;
    const run = jest.fn();
    const confirmation = { title: 'Remove', message: 'Sure?', confirmLabel: 'Remove', danger: true, run };

    component['ask'](confirmation);
    expect(component['confirmOpen']()).toBe(true);
    component['closeConfirmation'](false);
    expect(run).not.toHaveBeenCalled();

    component['ask'](confirmation);
    component['closeConfirmation'](true);
    component['closeConfirmation'](true);
    expect(run).toHaveBeenCalledTimes(1);
    expect(component['confirmOpen']()).toBe(false);
  });
});
