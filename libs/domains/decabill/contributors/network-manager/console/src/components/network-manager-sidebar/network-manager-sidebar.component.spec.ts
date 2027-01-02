import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import { clickTestId, createNetworkManagerFacade, findByTestId } from '../../testing/network-facades.testing';
import { OVERVIEW, OWNED_OVERVIEW } from '../../testing/network-manager.testing';

import { NetworkManagerSidebarComponent } from './network-manager-sidebar.component';

describe('NetworkManagerSidebarComponent', () => {
  let facade: ReturnType<typeof createNetworkManagerFacade>;
  let fixture: ComponentFixture<NetworkManagerSidebarComponent>;
  let component: NetworkManagerSidebarComponent;

  beforeEach(() => {
    facade = createNetworkManagerFacade();
    TestBed.configureTestingModule({
      imports: [NetworkManagerSidebarComponent],
      providers: [{ provide: NetworkManagerFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(NetworkManagerSidebarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('groups the entries and counts at the end of the row', () => {
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('[data-testid^="network-manager-group-"]')).toHaveLength(6);
    expect(element.querySelectorAll('[data-testid="network-manager-row-interface"]')).toHaveLength(3);
    expect(
      findByTestId(fixture, 'network-manager-row-firewall')
        ?.querySelector('[data-testid="fpc-list-item-count"]')
        ?.textContent?.trim(),
    ).toBe('3');
  });

  it('shows the owner of an interface and searches', () => {
    facade.overview$.next(OWNED_OVERVIEW);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[aria-label="Interconnect"]')).not.toBeNull();

    component['searchQuery'].set('enp7');
    expect(component['groups']().map((group) => group.type)).toEqual(['interfaces']);
  });

  it('opens entries and marks the open one', () => {
    const opened = jest.fn();

    component.opened.subscribe(opened);
    clickTestId(fixture, 'network-manager-row-firewall');
    expect(opened).toHaveBeenCalledWith({ type: 'firewall' });
    expect(component['isActive']({ type: 'firewall' })).toBe(true);
    expect(component['isActive']({ type: 'routes' })).toBe(false);
  });

  it('reads again, and offers to install missing tooling', () => {
    clickTestId(fixture, 'network-manager-refresh');
    expect(facade.refresh).toHaveBeenCalled();
    expect(findByTestId(fixture, 'network-manager-install')).toBeNull();

    facade.overview$.next({ ...OVERVIEW, toolingInstalled: false });
    fixture.detectChanges();
    expect(findByTestId(fixture, 'network-manager-tooling-missing')).not.toBeNull();
    clickTestId(fixture, 'network-manager-install');
    expect(facade.installTooling).toHaveBeenCalled();
  });
});
