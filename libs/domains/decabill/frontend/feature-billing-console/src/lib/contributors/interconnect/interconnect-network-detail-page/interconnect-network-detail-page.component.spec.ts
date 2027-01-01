import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of } from 'rxjs';

import { InterconnectService } from '../interconnect.service';
import { InterconnectFacade } from '../state/interconnect.facade';
import { createInterconnectFacadeMock, type InterconnectFacadeMock } from '../state/interconnect.facade.mock';
import {
  DETAIL,
  EXTERNAL_CONFIG,
  EXTERNAL_LINK_ID,
  HUB_ID,
  LAPTOP,
  NETWORK_ID,
  SUBNET_ID,
} from '../state/interconnect.test-fixtures';
import { generatePresharedKey } from '../utils/wireguard-keys';

import {
  INTERCONNECT_DETAIL_TABS,
  InterconnectNetworkDetailPageComponent,
} from './interconnect-network-detail-page.component';
import { InterconnectLinksTabComponent } from './tabs/interconnect-links-tab/interconnect-links-tab.component';
import { InterconnectMembersTabComponent } from './tabs/interconnect-members-tab/interconnect-members-tab.component';
import { InterconnectPeeringsTabComponent } from './tabs/interconnect-peerings-tab/interconnect-peerings-tab.component';
import { InterconnectPolicyTabComponent } from './tabs/interconnect-policy-tab/interconnect-policy-tab.component';

jest.mock('../utils/wireguard-keys', () => ({
  ...jest.requireActual('../utils/wireguard-keys'),
  generatePresharedKey: jest.fn(() => 'T6Vv8Zr0QgIA4hO1A7h+VJ1j0wqvC0rXq8zD8wSRSrE='),
  wireguardConfigQr: jest.fn(() => Promise.resolve('data:image/png;base64,AAAA')),
}));

describe('InterconnectNetworkDetailPageComponent', () => {
  let facade: InterconnectFacadeMock<jest.Mock>;
  const notify = { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn(), result: jest.fn() };
  const api = {
    listJoinableServices: jest.fn(),
    getSubnetCandidates: jest.fn(),
    getLinkEndpointCandidates: jest.fn(),
    getExternalConfig: jest.fn(),
    listNetworks: jest.fn(),
  };
  const params = new BehaviorSubject(convertToParamMap({ networkId: NETWORK_ID }));
  let consoleErrors: string[];
  let errorSpy: jest.SpyInstance;

  function setup(adminMode = false) {
    facade = createInterconnectFacadeMock(() => jest.fn());
    facade.detail$.next(DETAIL);
    facade.sections$.next({
      policy: {
        defaultPolicy: 'deny',
        rules: [
          {
            action: 'allow',
            protocol: 'tcp',
            port: '22',
            sourceKind: 'member',
            sourceRef: HUB_ID,
            destinationKind: 'subnet',
            destinationRef: SUBNET_ID,
            comment: 'ssh',
          },
        ],
      },
      routing: {
        mode: 'dynamic',
        asn: 4200000001,
        ospfArea: '0.0.0.0',
        bfd: true,
        dynamicRoutingEnabled: true,
        bgpPeers: [],
      },
      peerings: [
        {
          id: 'peering-1',
          status: 'active',
          side: 'a',
          networkId: NETWORK_ID,
          gatewayMemberId: HUB_ID,
          prefixes: ['10.200.1.0/24'],
          pendingPrefixes: null,
          remote: { networkName: 'Partner', prefixes: ['10.50.0.0/16'], pendingPrefixes: ['10.50.0.0/15'] },
          expiresAt: null,
          linkId: null,
          createdAt: '2026-12-22T08:00:00.000Z',
        },
      ],
      history: [
        {
          id: 'change-1',
          networkId: NETWORK_ID,
          memberId: HUB_ID,
          kind: 'member.add',
          status: 'applied',
          details: {},
          error: null,
          asAdmin: false,
          createdAt: '2026-12-22T08:00:00.000Z',
        },
      ],
    });
    const joinable = (itemId: string, label: string, extra: Record<string, unknown> = {}) => ({
      subscriptionId: itemId.replace('item', 'sub'),
      itemId,
      subscriptionNumber: 'SUB-9',
      hostname: null,
      name: label,
      planName: null,
      suspended: false,
      memberships: [],
      label,
      ...extra,
    });

    api.listJoinableServices.mockReturnValue(
      of([
        joinable('item-1', 'already in'),
        joinable('item-7', 'member elsewhere listed here', { memberships: [NETWORK_ID] }),
        joinable('item-8', 'suspended', { suspended: true }),
        joinable('item-9', 'web-9 (SUB-9)'),
      ]),
    );
    api.getSubnetCandidates.mockReturnValue(of([]));
    api.getLinkEndpointCandidates.mockReturnValue(
      of({
        a: [
          { address: '188.245.50.150', family: 'ipv4', kind: 'public', interface: null, cidr: null },
          { address: '10.0.0.2', family: 'ipv4', kind: 'private', interface: 'enp7s0', cidr: '10.0.0.0/16' },
        ],
        b: [{ address: '10.0.0.3', family: 'ipv4', kind: 'private', interface: 'enp7s0', cidr: '10.0.0.0/16' }],
      }),
    );
    api.getExternalConfig.mockReturnValue(of(EXTERNAL_CONFIG));
    consoleErrors = [];
    errorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation((...args: unknown[]) => consoleErrors.push(args.map(String).join(' ')));
    TestBed.configureTestingModule({
      imports: [InterconnectNetworkDetailPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: adminMode ? { interconnectAdmin: true } : {} }, paramMap: params },
        },
        { provide: InterconnectFacade, useValue: facade },
        { provide: InterconnectService, useValue: api },
        { provide: NotifyService, useValue: notify },
      ],
    });

    const fixture = TestBed.createComponent(InterconnectNetworkDetailPageComponent);

    fixture.detectChanges();

    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => jest.clearAllMocks());

  afterEach(() => {
    errorSpy.mockRestore();
    expect(consoleErrors.filter((message) => /NG0\d{3}/.test(message))).toEqual([]);
  });

  const testId = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`);

  function child<T>(
    fixture: { debugElement: { query: (p: unknown) => { componentInstance: T } | null } },
    type: unknown,
  ) {
    const { By } = jest.requireActual('@angular/platform-browser');

    return fixture.debugElement.query(By.directive(type))?.componentInstance as T;
  }

  it('opens the network from the route and renders every tab without template errors', () => {
    const { fixture, el } = setup();

    expect(facade.openNetwork).toHaveBeenCalledWith(NETWORK_ID, false);
    expect(el.textContent).toContain('Office mesh');
    expect(testId(el, 'interconnect-network-edit')).not.toBeNull();
    expect(testId(el, 'interconnect-network-range')?.textContent).toContain('10.200.1.0/24');
    expect(testId(el, 'interconnect-add-server')).not.toBeNull();
    expect(testId(el, 'interconnect-add-external')).not.toBeNull();

    for (const tab of INTERCONNECT_DETAIL_TABS) {
      fixture.componentInstance.onTabChange(tab);
      fixture.detectChanges();
    }

    expect(facade.loadSection.mock.calls.map(([section]) => section)).toEqual([
      'policy',
      'routing',
      'peerings',
      'history',
    ]);
    expect(el.textContent).toContain('Member added');
  });

  it('shows structured warnings localized', () => {
    const { fixture, el } = setup();

    facade.detail$.next({
      ...DETAIL,
      warnings: [{ code: 'INTERCONNECT_EXTERNAL_WITHOUT_HUB', message: 'External members need a hub' }],
    });
    fixture.detectChanges();

    expect(testId(el, 'interconnect-network-warning')?.textContent).toContain(
      'External devices need a server with the role hub or gateway to connect to.',
    );
  });

  it('shows the read-only state without write actions', () => {
    const { fixture, el } = setup();

    facade.detail$.next({ ...DETAIL, readOnly: true });
    facade.detailEditable$.next(false);
    facade.detailWritable$.next(false);
    fixture.detectChanges();

    expect(testId(el, 'interconnect-network-read-only')).not.toBeNull();
    expect(testId(el, 'interconnect-network-edit')).toBeNull();
    expect(testId(el, 'interconnect-add-server')).toBeNull();
  });

  it('without a service with Interconnect the network can be edited and deleted, but gets no members', () => {
    const { fixture, el } = setup();

    facade.detail$.next({ ...DETAIL, serviceRequired: true });
    facade.detailWritable$.next(false);
    fixture.detectChanges();

    expect(testId(el, 'interconnect-network-service-required')).not.toBeNull();
    expect(testId(el, 'interconnect-network-read-only')).toBeNull();
    expect(testId(el, 'interconnect-network-edit')).not.toBeNull();
    expect(testId(el, 'interconnect-network-delete')).not.toBeNull();
    expect(testId(el, 'interconnect-add-server')).toBeNull();
    expect(testId(el, 'interconnect-add-external')).toBeNull();
  });

  it('toasts generic results, navigates back after deleting', () => {
    const { fixture } = setup();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    facade.lastResult$.next({
      mutation: { type: 'updateMember', networkId: NETWORK_ID, memberId: HUB_ID, role: 'hub' },
      result: null,
    });

    expect(notify.success).toHaveBeenCalledWith('The change was saved. The servers are updated in the background.');

    fixture.componentInstance.confirmDelete();

    expect(facade.mutate).toHaveBeenCalledWith({ type: 'deleteNetwork', networkId: NETWORK_ID });

    facade.lastResult$.next({ mutation: { type: 'deleteNetwork', networkId: NETWORK_ID }, result: null });

    expect(navigate).toHaveBeenCalledWith(['/addons', 'networks']);
  });

  it('members: adds own services that are not members yet', () => {
    const { fixture } = setup();
    const members = child<InterconnectMembersTabComponent>(fixture, InterconnectMembersTabComponent);

    members.openAddServer();

    expect(api.listJoinableServices).toHaveBeenCalledWith(false, undefined);
    // Members of this network and suspended services (customers) are left out.
    expect(members.services().map((service) => service.itemId)).toEqual(['item-9']);

    members.serverRole = 'hub';
    members.submitServer();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'addServerMember',
      networkId: NETWORK_ID,
      subscriptionId: 'sub-9',
      itemId: 'item-9',
      role: 'hub',
    });
  });

  it('members: admins add services of the network owner (suspended too), external config opens the template', () => {
    const { fixture, el } = setup(true);

    expect(testId(el, 'interconnect-add-server')).not.toBeNull();
    expect(testId(el, 'interconnect-add-external')).not.toBeNull();

    const members = child<InterconnectMembersTabComponent>(fixture, InterconnectMembersTabComponent);

    members.openAddServer();

    expect(api.listJoinableServices).toHaveBeenCalledWith(true, DETAIL.userId);
    expect(members.services().map((service) => service.itemId)).toEqual(['item-8', 'item-9']);

    members.onRowAction(LAPTOP, 'config');
    fixture.detectChanges();

    expect(api.getExternalConfig).toHaveBeenCalledWith(NETWORK_ID, LAPTOP.id, true);
  });

  it('links: rotating the key of a link to an external device generates it in the browser and shows it once', () => {
    const { fixture } = setup();

    fixture.componentInstance.onTabChange('links');
    fixture.detectChanges();

    const links = child<InterconnectLinksTabComponent>(fixture, InterconnectLinksTabComponent);
    const row = links.rows().find((candidate) => candidate.id === EXTERNAL_LINK_ID)!;

    links.onRowAction(row, 'rotate');
    links.confirmRotate();

    expect(generatePresharedKey).toHaveBeenCalled();
    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'rotatePsk',
      networkId: NETWORK_ID,
      linkId: EXTERNAL_LINK_ID,
      presharedKey: 'T6Vv8Zr0QgIA4hO1A7h+VJ1j0wqvC0rXq8zD8wSRSrE=',
    });

    facade.lastResult$.next({
      mutation: { type: 'rotatePsk', networkId: NETWORK_ID, linkId: EXTERNAL_LINK_ID, presharedKey: 'x' },
      result: null,
    });

    expect(links.newPsk()).toBe('T6Vv8Zr0QgIA4hO1A7h+VJ1j0wqvC0rXq8zD8wSRSrE=');

    links.closePsk();

    expect(links.newPsk()).toBeNull();
  });

  it('links: selects the underlay endpoint per server end (candidates loaded on open, none for devices)', () => {
    const { fixture, el } = setup(true);

    facade.detail$.next({
      ...DETAIL,
      links: [{ ...DETAIL.links[0], endpointPinB: '10.0.0.9' }, DETAIL.links[1]],
    });
    fixture.componentInstance.onTabChange('links');
    fixture.detectChanges();

    const links = child<InterconnectLinksTabComponent>(fixture, InterconnectLinksTabComponent);
    const [row, externalRow] = links.rows();

    expect(testId(el, 'interconnect-link-endpoint-pinned')).not.toBeNull();

    links.onRowAction(row, 'edit');
    fixture.detectChanges();

    expect(api.getLinkEndpointCandidates).toHaveBeenCalledWith(NETWORK_ID, row.id, true);
    expect(testId(document.body as HTMLElement, 'interconnect-link-endpoint-a')).not.toBeNull();
    expect(links.endpointOptions(row, 'a').map((option) => option.label)).toEqual([
      '188.245.50.150 (public)',
      '10.0.0.2 (enp7s0, private 10.0.0.0/16)',
    ]);
    // The pinned address of b is no longer detected: still listed, marked.
    expect(links.endpointOptions(row, 'b').map((option) => option.label)).toEqual([
      '10.0.0.3 (enp7s0, private 10.0.0.0/16)',
      '10.0.0.9 (no longer detected)',
    ]);

    links.editEndpointA = '10.0.0.2';
    links.editEndpointB = '';
    links.submitEdit();

    expect(facade.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'updateLink', linkId: row.id, endpointA: '10.0.0.2', endpointB: null }),
    );

    // Links to external devices: only the server end can be selected.
    links.onRowAction(externalRow, 'edit');
    fixture.detectChanges();

    expect(links.endPinnable(externalRow, 'a')).toBe(true);
    expect(links.endPinnable(externalRow, 'b')).toBe(false);
    expect(testId(document.body as HTMLElement, 'interconnect-link-endpoint-b')).toBeNull();

    links.submitEdit();

    expect(facade.mutate).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ endpointA: expect.anything(), endpointB: expect.anything() }),
    );
  });

  it('links: peering links of the accepting side are read-only with a hidden other end', () => {
    const { fixture, el } = setup();

    facade.detail$.next({
      ...DETAIL,
      links: [
        ...DETAIL.links,
        {
          ...DETAIL.links[0],
          id: 'peering-link',
          peeringId: 'peering-1',
          memberAId: null,
          endpointA: null,
          portA: null,
          readOnly: true,
        },
      ],
    });
    fixture.componentInstance.onTabChange('links');
    fixture.detectChanges();

    const links = child<InterconnectLinksTabComponent>(fixture, InterconnectLinksTabComponent);
    const row = links.rows().find((candidate) => candidate.id === 'peering-link')!;

    expect(row.endA).toBe('Other network');
    expect(links.rowMenu(row)).toEqual([]);
    expect(links.rowMenu(links.rows()[0]).length).toBeGreaterThan(0);
    expect(testId(el, 'interconnect-link-read-only')).not.toBeNull();
  });

  it('policy: shows what add-ons opened, read-only', () => {
    const { fixture, el } = setup();

    facade.sections$.next({
      policy: {
        defaultPolicy: 'deny',
        rules: [],
        uses: [
          {
            module: 'container-manager',
            label: 'Swarm production',
            memberIds: [HUB_ID],
            ports: ['2377/tcp', '4789/udp'],
          },
        ],
      },
    } as never);
    fixture.componentInstance.onTabChange('policy');
    fixture.detectChanges();

    const text = testId(el, 'interconnect-policy-uses')?.textContent;

    expect(text).toContain('Swarm production');
    expect(text).toContain('2377/tcp, 4789/udp');
  });

  it('policy: edits and saves the ordered rules', () => {
    const { fixture } = setup();

    fixture.componentInstance.onTabChange('policy');
    fixture.detectChanges();

    const policy = child<InterconnectPolicyTabComponent>(fixture, InterconnectPolicyTabComponent);

    expect(policy.rows).toHaveLength(1);
    expect(policy.valid()).toBe(true);

    policy.rowsChange([...policy.rows, { ...policy.rows[0], protocol: 'icmp', port: '22' }]);

    expect(policy.valid()).toBe(false);

    policy.rows[1].port = '';
    policy.save();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'replacePolicy',
      networkId: NETWORK_ID,
      defaultPolicy: 'deny',
      rules: [
        {
          action: 'allow',
          protocol: 'tcp',
          port: '22',
          sourceKind: 'member',
          sourceRef: HUB_ID,
          destinationKind: 'subnet',
          destinationRef: SUBNET_ID,
          comment: 'ssh',
        },
        {
          action: 'allow',
          protocol: 'icmp',
          sourceKind: 'member',
          sourceRef: HUB_ID,
          destinationKind: 'subnet',
          destinationRef: SUBNET_ID,
          comment: 'ssh',
        },
      ],
    });
  });

  it('peerings: confirms or rejects the prefix proposal of the other side', () => {
    const { fixture, el } = setup();

    fixture.componentInstance.onTabChange('peerings');
    fixture.detectChanges();

    const peerings = child<InterconnectPeeringsTabComponent>(fixture, InterconnectPeeringsTabComponent);
    const row = peerings.peerings()[0];

    expect(testId(el, 'interconnect-peerings-proposal')).not.toBeNull();
    expect(peerings.proposalText(row)).toContain('10.50.0.0/15');
    expect(peerings.rowMenu(row).map((item) => item.id)).toEqual([
      'confirmPrefixes',
      'rejectPrefixes',
      'prefixes',
      'revoke',
    ]);

    peerings.onRowAction(row, 'confirmPrefixes');
    expect(peerings.proposalConfirmText()).toContain('10.50.0.0/15');
    peerings.confirmProposal();
    expect(facade.mutate).toHaveBeenLastCalledWith({
      type: 'confirmPeeringPrefixes',
      networkId: NETWORK_ID,
      peeringId: 'peering-1',
    });

    peerings.onRowAction(row, 'rejectPrefixes');
    expect(facade.mutate).toHaveBeenLastCalledWith({
      type: 'rejectPeeringPrefixes',
      networkId: NETWORK_ID,
      peeringId: 'peering-1',
    });
  });

  it('peerings: shows the invitation token once; accepting is customer only', () => {
    const { fixture, el } = setup();

    fixture.componentInstance.onTabChange('peerings');
    fixture.detectChanges();

    const peerings = child<InterconnectPeeringsTabComponent>(fixture, InterconnectPeeringsTabComponent);

    expect(testId(el, 'interconnect-accept-invitation')).not.toBeNull();

    peerings.openCreate();
    peerings.prefixesText = '10.200.1.0/24, 0.0.0.0/0';

    expect(peerings.prefixesValid()).toBe(false);

    // Public and oversized prefixes are refused with their own message.
    peerings.prefixesText = '8.8.8.0/24';

    expect(peerings.prefixesValid()).toBe(false);
    expect(peerings.prefixesError()).toContain('Only private networks');

    peerings.prefixesText = '10.200.1.0/24\n10.0.0.0/16';
    peerings.submitCreate();

    expect(facade.mutate).toHaveBeenCalledWith({
      type: 'createPeering',
      networkId: NETWORK_ID,
      gatewayMemberId: HUB_ID,
      prefixes: ['10.200.1.0/24', '10.0.0.0/16'],
    });

    facade.lastResult$.next({
      mutation: { type: 'createPeering', networkId: NETWORK_ID, gatewayMemberId: HUB_ID, prefixes: [] },
      result: {
        id: 'peering-2',
        status: 'pending',
        side: 'a',
        networkId: NETWORK_ID,
        gatewayMemberId: HUB_ID,
        prefixes: [],
        pendingPrefixes: null,
        remote: null,
        expiresAt: '2026-12-25T08:00:00.000Z',
        linkId: null,
        createdAt: '2026-12-22T08:00:00.000Z',
        token: 'a'.repeat(43),
      },
    });
    fixture.detectChanges();

    expect(peerings.invitation()?.token).toBe('a'.repeat(43));
    // The page does not toast it as a generic change.
    expect(notify.success).not.toHaveBeenCalled();

    peerings.closeToken();

    expect(peerings.invitation()).toBeNull();

    peerings.openAccept();
    peerings.tokenValue = 'short';

    expect(peerings.tokenValid()).toBe(false);

    peerings.tokenValue = 'b'.repeat(43);
    peerings.submitAccept();

    expect(facade.mutate).toHaveBeenLastCalledWith({
      type: 'acceptPeering',
      networkId: NETWORK_ID,
      token: 'b'.repeat(43),
      gatewayMemberId: HUB_ID,
      prefixes: ['10.200.1.0/24'],
    });
  });
});
