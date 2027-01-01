import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of } from 'rxjs';

import type { NetworkManagerOverview, NetworkManagerViewRef } from '../network-manager.types';
import { NetworkPresetsService } from '../network-presets.service';
import { IPS_STATE, SERVICE_PRESET } from '../network-presets.test-fixtures';
import { NetworkManagerFacade } from '../state/network-manager.facade';
import { LINKS_OVERVIEW, OVERVIEW, OWNED_OVERVIEW } from '../state/network-manager.test-fixtures';

import { NetworkManagerTabComponent } from './network-manager-tab.component';

describe('NetworkManagerTabComponent', () => {
  const overview$ = new BehaviorSubject<NetworkManagerOverview | null>(OVERVIEW);
  const selected$ = new BehaviorSubject<NetworkManagerViewRef | null>({ type: 'firewall' });
  const writable$ = new BehaviorSubject(true);
  const actionError$ = new BehaviorSubject<string | null>(null);
  const lastChange$ = new BehaviorSubject<{ status: string } | null>(null);
  const notify = { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn(), result: jest.fn() };
  const facade = {
    overview$,
    selected$,
    loading$: of(false),
    error$: of(null),
    pendingChange$: of(null),
    toolingRequested$: of(false),
    actionError$,
    lastChange$,
    writable$,
    rollbackPending$: of(false),
    enter: jest.fn(),
    refresh: jest.fn(),
    select: jest.fn((ref: NetworkManagerViewRef) => selected$.next(ref)),
    installTooling: jest.fn(),
    apply: jest.fn(),
    dismissNotice: jest.fn(),
    clear: jest.fn(),
  };
  const presetsService = {
    servicePresets: jest.fn(() => of({ assigned: [SERVICE_PRESET], available: [] })),
    ips: jest.fn(() => of(IPS_STATE)),
  };
  let consoleErrors: string[];
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    overview$.next(OVERVIEW);
    selected$.next({ type: 'firewall' });
    writable$.next(true);
    actionError$.next(null);
    lastChange$.next(null);
    consoleErrors = [];
    errorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation((...args: unknown[]) => consoleErrors.push(args.map(String).join(' ')));
    TestBed.configureTestingModule({
      imports: [NetworkManagerTabComponent],
      providers: [
        { provide: NetworkManagerFacade, useValue: facade },
        { provide: NotifyService, useValue: notify },
        { provide: NetworkPresetsService, useValue: presetsService },
      ],
    });
  });

  afterEach(() => {
    errorSpy.mockRestore();
    // Unknown elements / properties of the template (NG0303 / NG0304) must not exist.
    expect(consoleErrors.filter((message) => /NG0\d{3}/.test(message))).toEqual([]);
  });

  function render() {
    const fixture = TestBed.createComponent(NetworkManagerTabComponent);

    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.componentRef.setInput('adminMode', true);
    fixture.detectChanges();

    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const testId = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`);

  it('toasts failed and finished changes; a pending rollback stays inline', () => {
    const { fixture, el } = render();

    actionError$.next('Rule rejected');
    expect(notify.error).toHaveBeenCalledWith('Rule rejected');

    lastChange$.next({ status: 'applied' });
    expect(notify.success).toHaveBeenCalledWith('The change was applied.');

    lastChange$.next({ status: 'rolled_back' });
    expect(notify.error).toHaveBeenLastCalledWith(expect.stringContaining('restored the previous state'));
    expect(facade.dismissNotice).toHaveBeenCalledTimes(3);

    lastChange$.next({ status: 'rollback_pending' });
    fixture.detectChanges();
    expect(testId(el, 'network-manager-rollback-pending')).not.toBeNull();
  });

  it('locks rules of a preset and opens the switches of the preset instead', () => {
    const preset = { assignmentId: 'assignment-1', presetId: 'preset-1', name: 'Web server', ruleId: 'rule-web' };
    const rules = OVERVIEW.firewall.rules.map((rule) => (rule.id === 'rule-2' ? { ...rule, preset } : rule));

    overview$.next({ ...OVERVIEW, firewall: { ...OVERVIEW.firewall, rules } });

    const { fixture, el } = render();
    const rule = rules.find((candidate) => candidate.id === 'rule-2')!;

    fixture.detectChanges();
    expect(testId(el, 'network-manager-rule-preset')?.textContent).toContain('Web server');
    expect(fixture.componentInstance.ruleMenu(rule).map((item) => item.id)).toEqual(['preset']);
    fixture.componentInstance.onRuleAction(rule, 'preset');
    fixture.detectChanges();
    expect(document.querySelector('[data-testid="network-service-preset-switches"]')).not.toBeNull();
    expect(facade.apply).not.toHaveBeenCalled();
  });

  it('shows the IDS / IPS views in place of the panels', () => {
    selected$.next({ type: 'ips-blocked' });

    const { fixture, el } = render();

    fixture.detectChanges();
    expect(presetsService.ips).toHaveBeenCalledWith({ subscriptionId: 'sub-1', itemId: 'item-1', adminMode: true });
    expect(testId(el, 'network-ips-blocked')).not.toBeNull();
    expect(testId(el, 'network-manager-panels')).toBeNull();
  });

  it('enters the store and shows the firewall with the grouped list', () => {
    const { el } = render();

    expect(facade.enter).toHaveBeenCalledWith('sub-1', 'item-1', true);
    expect(testId(el, 'network-manager-firewall')).not.toBeNull();
    expect(testId(el, 'network-manager-rules')).not.toBeNull();
    expect(testId(el, 'network-manager-disable-firewall')).not.toBeNull();
    // The tooling cannot be removed while the add-on is active (only when it leaves the service).
    expect(testId(el, 'network-manager-uninstall')).toBeNull();

    // Content-area header actions are icon-only (no visible text).
    for (const button of Array.from(el.querySelectorAll('[data-testid="network-manager-panels"] fpc-button'))) {
      expect(button.textContent?.trim()).toBe('');
    }

    expect(el.querySelectorAll('[data-testid^="network-manager-group-"]')).toHaveLength(6);
    expect(el.querySelectorAll('[data-testid="network-manager-row-interface"]')).toHaveLength(3);
    // Counters sit at the end of the row.
    expect(
      testId(el, 'network-manager-row-firewall')
        ?.querySelector('[data-testid="fpc-list-item-count"]')
        ?.textContent?.trim(),
    ).toBe('3');
  });

  it('renders every view', () => {
    const { fixture, el } = render();
    const views: Array<[NetworkManagerViewRef, string]> = [
      [{ type: 'ports' }, 'network-manager-ports'],
      [{ type: 'interface', id: 'eth0' }, 'network-manager-interface'],
      [{ type: 'routes' }, 'network-manager-routes'],
      [{ type: 'policy' }, 'network-manager-policy'],
      [{ type: 'forwarding' }, 'network-manager-forwarding'],
      [{ type: 'history' }, 'network-manager-history'],
    ];

    for (const [ref, id] of views) {
      selected$.next(ref);
      fixture.detectChanges();
      expect(testId(el, id)).not.toBeNull();
    }
  });

  it('never offers to bring the primary interface down', () => {
    const { fixture, el } = render();

    selected$.next({ type: 'interface', id: 'eth0' });
    fixture.detectChanges();
    expect(testId(el, 'network-manager-link-down')).toBeNull();

    selected$.next({ type: 'interface', id: 'enp7s0' });
    fixture.detectChanges();
    expect(testId(el, 'network-manager-link-up')).not.toBeNull();
  });

  it('shows the install state without tooling', () => {
    overview$.next({ ...OVERVIEW, toolingInstalled: false });

    const { el } = render();

    expect(testId(el, 'network-manager-tooling-missing')).not.toBeNull();
    expect(testId(el, 'network-manager-install')).not.toBeNull();
    expect(testId(el, 'network-manager-firewall')).toBeNull();
  });

  it('hides writes in read-only mode', () => {
    overview$.next({ ...OVERVIEW, readOnly: true });
    writable$.next(false);

    const { el } = render();

    expect(testId(el, 'network-manager-read-only')).not.toBeNull();
    expect(testId(el, 'network-manager-disable-firewall')).toBeNull();
    expect(testId(el, 'network-manager-add-rule')).toBeNull();
  });

  it('manages rules while the firewall is off', () => {
    overview$.next({
      ...OVERVIEW,
      firewall: {
        ...OVERVIEW.firewall,
        active: null,
        rules: OVERVIEW.firewall.rules.map((rule) => ({ ...rule, inEffect: false })),
      },
    });

    const { fixture, el } = render();

    expect(testId(el, 'network-manager-rules-staged')).not.toBeNull();
    expect(testId(el, 'network-manager-add-rule')).not.toBeNull();
    expect(testId(el, 'network-manager-enable-firewall')).not.toBeNull();
    expect(fixture.componentInstance.ruleMenu({ ...OVERVIEW.firewall.rules[1], inEffect: false })).toEqual([
      expect.objectContaining({ id: 'delete' }),
    ]);
  });

  it('hides rule actions without any firewall tooling', () => {
    overview$.next({ ...OVERVIEW, firewall: { ...OVERVIEW.firewall, active: null, rulesBackend: null, rules: [] } });

    const { el } = render();

    expect(testId(el, 'network-manager-add-rule')).toBeNull();
    expect(testId(el, 'network-manager-rules-staged')).toBeNull();
  });

  it('shows the Docker caveat and the enable flow without a firewall', () => {
    overview$.next({ ...OVERVIEW, dockerDetected: true, firewall: { ...OVERVIEW.firewall, active: null } });

    const { fixture, el } = render();

    expect(testId(el, 'network-manager-docker-caveat')).not.toBeNull();
    expect(testId(el, 'network-manager-firewall-inactive')).not.toBeNull();
    expect(testId(el, 'network-manager-rules-staged')).not.toBeNull();
    expect(testId(el, 'network-manager-enable-firewall')?.textContent?.trim()).toBe('');

    fixture.componentInstance.openEnableFirewall();
    fixture.detectChanges();
    fixture.componentInstance.submitEnableFirewall();
    expect(facade.apply).toHaveBeenCalledWith({
      type: 'enableFirewall',
      ports: [
        { port: 443, protocol: 'tcp' },
        { port: 51820, protocol: 'udp' },
      ],
    });
  });

  it('builds rule requests and asks before removing', () => {
    const { fixture } = render();
    const component = fixture.componentInstance;

    component.openAddRule();
    component.rulePort = '8000-8100';
    component.ruleSource = '203.0.113.0/24';
    component.ruleComment = 'Range';
    component.submitRule();
    expect(facade.apply).toHaveBeenCalledWith({
      type: 'createRule',
      rule: { action: 'allow', protocol: 'tcp', port: '8000-8100', source: '203.0.113.0/24', comment: 'Range' },
    });

    component.onRuleAction(OVERVIEW.firewall.rules[1], 'delete');
    expect(component.confirmOpen()).toBe(true);
    component.confirm();
    expect(facade.apply).toHaveBeenLastCalledWith({ type: 'deleteRule', ruleId: 'rule-2' });
    expect(component.ruleMenu(OVERVIEW.firewall.rules[0])).toEqual([]);
    expect(component.ruleMenu(OVERVIEW.firewall.rules[2])).toEqual([]);
  });

  it('locks rows and interfaces owned by another add-on (badge, no row menu, no link actions)', () => {
    overview$.next(OWNED_OVERVIEW);

    const { fixture, el } = render();
    const component = fixture.componentInstance;
    const owned = OWNED_OVERVIEW.firewall.rules[3];

    expect(component.ruleMenu(owned)).toEqual([]);
    expect(component.ruleColumns[0].state?.(owned)).toEqual({
      label: 'Managed by Interconnect',
      tone: 'info',
      icon: 'lock',
    });
    expect(component.ruleColumns.find((column) => column.id === 'interface')?.value?.(owned)).toBe('dic-* > dic-*');
    expect(component.ruleColumns.find((column) => column.id === 'chain')?.hidden).toBe(true);
    expect(testId(el, 'network-manager-rule-owner')?.textContent).toContain('Interconnect');
    expect(
      component.natMenu({
        id: 'm',
        interface: 'eth0',
        source: '10.0.0.0/8',
        family: 'ipv4',
        owner: { module: 'interconnect', label: 'Interconnect' },
      }),
    ).toEqual([]);

    selected$.next({ type: 'interface', id: 'dic-0a1b2c3d' });
    fixture.detectChanges();
    expect(testId(el, 'network-manager-interface-owner')).not.toBeNull();
    expect(testId(el, 'network-manager-link-up')).toBeNull();
    expect(testId(el, 'network-manager-link-down')).toBeNull();
    expect(testId(el, 'network-manager-add-address')).toBeNull();
    // The interface list shows the owner as the row chip.
    expect(el.textContent).toContain('Interconnect');

    selected$.next({ type: 'forwarding' });
    fixture.detectChanges();
    expect(testId(el, 'network-manager-forwarding-owner')?.textContent).toContain('Managed by Interconnect');
  });

  it('locks routes of another add-on and does not offer its interfaces for new routes', () => {
    const route = {
      destination: '10.201.0.0/24',
      gateway: null,
      device: 'dic-0a1b2c3d',
      metric: 100,
      protocol: 'boot',
      family: 'ipv4' as const,
      managed: false,
      entryId: null,
      owner: { module: 'interconnect', label: 'Interconnect' },
    };

    overview$.next({ ...OWNED_OVERVIEW, routes: [route] });
    selected$.next({ type: 'routes' });

    const { fixture, el } = render();
    const component = fixture.componentInstance;

    expect(testId(el, 'network-manager-route-owner')?.textContent).toContain('Interconnect');
    expect(component.routeMenu(route)).toEqual([]);
    // A route added by hand on such an interface stays removable.
    expect(component.routeMenu({ ...route, managed: true, entryId: 'r1', owner: null })).toHaveLength(1);

    component.openAddRoute();
    fixture.detectChanges();

    const options = [...document.querySelectorAll('#nmRouteInterface option')].map((option) =>
      option.textContent?.trim(),
    );

    expect(options).toContain('enp7s0');
    expect(options).not.toContain('dic-0a1b2c3d');
  });

  it('adds interface, destination and gre / esp to the rule form (owned interfaces not offered)', () => {
    overview$.next(OWNED_OVERVIEW);

    const { fixture, el } = render();
    const component = fixture.componentInstance;

    component.openAddRule();
    fixture.detectChanges();
    expect(
      testId(document.body as HTMLElement, 'network-manager-rule-interface') ??
        testId(el, 'network-manager-rule-interface'),
    ).not.toBeNull();
    expect(component.unownedInterfaceNames()).toEqual(['enp7s0', 'eth0']);
    expect(component.protocolOptions.map((option) => option.value)).toEqual([
      'tcp',
      'udp',
      'icmp',
      'gre',
      'esp',
      'any',
    ]);

    component.ruleProtocol = 'tcp';
    component.rulePort = '5432';
    component.ruleSource = '10.0.0.0/16';
    component.ruleDestination = '10.0.0.2';
    component.ruleInterface = 'enp7s0';
    component.submitRule();
    expect(facade.apply).toHaveBeenLastCalledWith({
      type: 'createRule',
      rule: {
        action: 'allow',
        protocol: 'tcp',
        port: '5432',
        source: '10.0.0.0/16',
        destination: '10.0.0.2',
        inInterface: 'enp7s0',
      },
    });

    component.openAddRule();
    component.ruleProtocol = 'gre';
    component.rulePort = '47';
    expect(component.ruleValid()).toBe(false);
    component.rulePort = '';
    component.ruleInterface = 'dic-0a1b2c3d';
    expect(component.ruleValid()).toBe(false);
    component.ruleInterface = '';
    component.submitRule();
    expect(facade.apply).toHaveBeenLastCalledWith({
      type: 'createRule',
      rule: { action: 'allow', protocol: 'gre', family: 'both' },
    });
  });

  it('does not offer the interface field on firewalld', () => {
    overview$.next({ ...OVERVIEW, firewall: { ...OVERVIEW.firewall, active: 'firewalld', rulesBackend: 'firewalld' } });

    const { fixture } = render();
    const component = fixture.componentInstance;

    component.openAddRule();
    component.ruleInterface = 'enp7s0';
    component.submitRule();
    expect(facade.apply).toHaveBeenLastCalledWith({
      type: 'createRule',
      rule: { action: 'allow', protocol: 'tcp', family: 'both' },
    });
  });

  it('lists bonds and VLANs with System / Decabill chips; only Decabill rows get edit and delete', () => {
    overview$.next(LINKS_OVERVIEW);
    selected$.next({ type: 'links' });

    const { fixture, el } = render();
    const component = fixture.componentInstance;

    expect(testId(el, 'network-manager-bonds')?.textContent).toContain('bond0');
    expect(testId(el, 'network-manager-vlans')?.textContent).toContain('tenant5');
    expect(testId(el, 'network-manager-create-bond')).not.toBeNull();
    expect(testId(el, 'network-manager-create-vlan')).not.toBeNull();

    const [systemBond, decabillBond] = LINKS_OVERVIEW.bonds ?? [];
    const [systemVlan, decabillVlan, waitingVlan] = LINKS_OVERVIEW.vlans ?? [];

    expect(component.bondMenu(systemBond)).toEqual([]);
    expect(component.bondMenu(decabillBond).map((item) => item.id)).toEqual(['edit', 'delete']);
    expect(component.vlanMenu(systemVlan)).toEqual([]);
    expect(component.vlanMenu(decabillVlan).map((item) => item.id)).toEqual(['edit', 'delete']);
    expect(component.bondColumns[0].state?.(systemBond)).toMatchObject({ label: 'System', tone: 'neutral' });
    expect(component.bondColumns[0].state?.(decabillBond)).toMatchObject({ label: 'Decabill', tone: 'success' });
    expect(component.vlanColumns[0].state?.(waitingVlan)).toMatchObject({ label: 'Waiting for the parent interface' });

    // System rows are locked even when an action arrives.
    component.onBondAction(systemBond, 'delete');
    expect(component.confirmOpen()).toBe(false);

    component.onBondAction(decabillBond, 'delete');
    expect(component.confirmOpen()).toBe(true);
    component.confirm();
    expect(facade.apply).toHaveBeenCalledWith({ type: 'deleteBond', entryId: 'bond-entry-1' });

    component.onVlanAction(decabillVlan, 'edit');
    expect(component.vlanOpen()).toBe(true);
    expect(component.vlanEditing()).toBe(decabillVlan);

    writable$.next(false);
    fixture.detectChanges();
    expect(testId(el, 'network-manager-create-bond')).toBeNull();
    expect(component.bondMenu(decabillBond)).toEqual([]);
  });

  it('shows kind and origin of an interface', () => {
    overview$.next(LINKS_OVERVIEW);
    selected$.next({ type: 'interface', id: 'bond1.10' });

    const { fixture } = render();
    const facts = fixture.componentInstance.interfaceFacts(LINKS_OVERVIEW.interfaces[8]);

    expect(facts.find((fact) => fact.key === 'kind')?.value).toBe('VLAN 10 (bond1)');
    expect(facts.find((fact) => fact.key === 'origin')?.value).toBe('Decabill');
    expect(
      fixture.componentInstance.interfaceFacts(LINKS_OVERVIEW.interfaces[1]).find((fact) => fact.key === 'master')
        ?.value,
    ).toBe('bond0');
  });
});
