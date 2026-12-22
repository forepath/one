import { TestBed } from '@angular/core/testing';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { BehaviorSubject, of } from 'rxjs';

import type { NetworkManagerOverview, NetworkManagerViewRef } from '../network-manager.types';
import { NetworkManagerFacade } from '../state/network-manager.facade';
import { OVERVIEW } from '../state/network-manager.test-fixtures';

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

    expect(el.querySelectorAll('[data-testid^="network-manager-group-"]')).toHaveLength(5);
    expect(el.querySelectorAll('[data-testid="network-manager-row-interface"]')).toHaveLength(3);
    // Counters are chips at the end of the row.
    expect(testId(el, 'network-manager-count-firewall')?.textContent?.trim()).toBe('3');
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
});
