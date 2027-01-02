import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import { createNetworkManagerFacade, findByTestId } from '../../testing/network-facades.testing';
import { OVERVIEW } from '../../testing/network-manager.testing';

import { NetworkPolicyComponent } from './network-policy.component';

describe('NetworkPolicyComponent', () => {
  let facade: ReturnType<typeof createNetworkManagerFacade>;
  let fixture: ComponentFixture<NetworkPolicyComponent>;
  let component: NetworkPolicyComponent;

  beforeEach(() => {
    facade = createNetworkManagerFacade();
    TestBed.configureTestingModule({
      imports: [NetworkPolicyComponent],
      providers: [{ provide: NetworkManagerFacade, useValue: facade }],
    });
    fixture = TestBed.createComponent(NetworkPolicyComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('lists the rules that choose a routing table', () => {
    const rule = { priority: 100, selector: 'from 10.0.0.0/8', table: '42', family: 'ipv4' } as const;

    facade.overview$.next({ ...OVERVIEW, policyRules: [rule] });
    fixture.detectChanges();

    expect(findByTestId(fixture, 'network-manager-policy')?.textContent).toContain('from 10.0.0.0/8');
    expect(component['rowId'](rule)).toBe('ipv4/100/from 10.0.0.0/8/42');
  });
});
