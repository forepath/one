import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import { createNetworkManagerFacade, findByTestId } from '../../testing/network-facades.testing';
import { OVERVIEW } from '../../testing/network-manager.testing';

import { NetworkPortsComponent } from './network-ports.component';

describe('NetworkPortsComponent', () => {
  let facade: ReturnType<typeof createNetworkManagerFacade>;
  let fixture: ComponentFixture<NetworkPortsComponent>;
  let component: NetworkPortsComponent;

  beforeEach(() => {
    facade = createNetworkManagerFacade();
    TestBed.configureTestingModule({
      imports: [NetworkPortsComponent],
      providers: [{ provide: NetworkManagerFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(NetworkPortsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('lists listening ports with what they belong to', () => {
    const text = findByTestId(fixture, 'network-manager-ports')?.textContent ?? '';

    expect(text).toContain('443');
    expect(text).toContain('nginx');
    expect(component['rowId'](OVERVIEW.listeningPorts[0])).toMatch(/^tcp\/.+\/22$/);
  });
});
