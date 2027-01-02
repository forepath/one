import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import { createNetworkManagerFacade, findByTestId } from '../../testing/network-facades.testing';
import { OVERVIEW } from '../../testing/network-manager.testing';

import { NetworkHistoryComponent } from './network-history.component';

describe('NetworkHistoryComponent', () => {
  let facade: ReturnType<typeof createNetworkManagerFacade>;
  let fixture: ComponentFixture<NetworkHistoryComponent>;
  let component: NetworkHistoryComponent;

  beforeEach(() => {
    facade = createNetworkManagerFacade();
    TestBed.configureTestingModule({
      imports: [NetworkHistoryComponent],
      providers: [{ provide: NetworkManagerFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(NetworkHistoryComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('lists the last changes with their outcome', () => {
    const change = {
      id: 'c1',
      kind: 'firewall.enable',
      status: 'rolled_back' as const,
      details: {},
      error: 'Not reachable',
      createdAt: '2026-12-31T10:00:00.000Z',
      confirmedAt: null,
    };

    facade.overview$.next({ ...OVERVIEW, changes: [change] });
    fixture.detectChanges();

    expect(findByTestId(fixture, 'network-manager-history')?.textContent).toContain('Not reachable');
    expect(component['columns'][0].state?.(change)?.tone).toBe('danger');
  });
});
