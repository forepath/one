import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import { InterconnectLookupsFacade } from '../../state/interconnect-lookups/interconnect-lookups.facade';
import {
  createInterconnectFacade,
  createInterconnectLookupsFacade,
  createNotify,
  type InterconnectFacadeFake,
  type InterconnectLookupsFacadeFake,
} from '../../testing/interconnect-facade.testing';
import { LIST, NETWORK_ID, SERVICE_OVERVIEW } from '../../testing/interconnect.testing';

import { InterconnectTabComponent } from './interconnect-tab.component';

describe('InterconnectTabComponent', () => {
  let facade: InterconnectFacadeFake;
  const notify = createNotify();
  let lookups: InterconnectLookupsFacadeFake;
  let consoleErrors: string[];
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    facade = createInterconnectFacade();
    facade.serviceOverview$.next(SERVICE_OVERVIEW);
    lookups = createInterconnectLookupsFacade({
      networks: { ...LIST, items: [...LIST.items, { ...LIST.items[0], id: 'other-network' }] },
    });
    consoleErrors = [];
    errorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation((...args: unknown[]) => consoleErrors.push(args.map(String).join(' ')));
    TestBed.configureTestingModule({
      imports: [InterconnectTabComponent],
      providers: [
        provideRouter([]),
        { provide: InterconnectFacade, useValue: facade },
        { provide: InterconnectLookupsFacade, useValue: lookups },
        { provide: NOTIFY, useValue: notify },
      ],
    });
  });

  afterEach(() => {
    errorSpy.mockRestore();
    expect(consoleErrors.filter((message) => /NG0\d{3}/.test(message))).toEqual([]);
  });

  function render(adminMode = false) {
    const fixture = TestBed.createComponent(InterconnectTabComponent);

    fixture.componentRef.setInput('subscriptionId', 'sub-1');
    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.componentRef.setInput('adminMode', adminMode);
    fixture.detectChanges();

    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  const testId = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`);

  it('enters the service once and shows memberships, links and the unencrypted chip', () => {
    const { fixture, el } = render();

    fixture.componentRef.setInput('itemId', 'item-1');
    fixture.detectChanges();

    expect(facade.enterService).toHaveBeenCalledTimes(1);
    expect(facade.enterService).toHaveBeenCalledWith('sub-1', 'item-1', false);
    expect(el.textContent).toContain('Office mesh');
    expect(testId(el, 'interconnect-unencrypted')).not.toBeNull();
    expect(testId(el, 'interconnect-readiness')?.textContent).toContain('Ready');
    expect(testId(el, 'interconnect-wireguard-unavailable')).toBeNull();
  });

  it('shows waiting / failed Network Manager, busy tooling and missing WireGuard', () => {
    facade.serviceOverview$.next({
      ...SERVICE_OVERVIEW,
      networkManagerReadiness: 'pending',
      toolingBusy: true,
      wireguardAvailable: false,
      error: 'apply failed',
    });

    const { el } = render();

    expect(testId(el, 'interconnect-nm-pending')).not.toBeNull();
    expect(testId(el, 'interconnect-tooling-busy')).not.toBeNull();
    expect(testId(el, 'interconnect-wireguard-unavailable')).not.toBeNull();
    expect(testId(el, 'interconnect-host-error')?.textContent).toContain('apply failed');
  });

  it('runs refresh and retry as service writes; read-only hides the writes', () => {
    const { fixture, el } = render();

    fixture.componentInstance.refresh();
    fixture.componentInstance.retry();

    expect(facade.mutate).toHaveBeenCalledWith({ type: 'serviceRefresh' }, 'service');
    expect(facade.mutate).toHaveBeenCalledWith({ type: 'serviceRetry' }, 'service');
    expect(testId(el, 'interconnect-join')).not.toBeNull();

    facade.serviceOverview$.next({ ...SERVICE_OVERVIEW, readOnly: true });
    fixture.detectChanges();

    expect(testId(el, 'interconnect-read-only')).not.toBeNull();
    expect(testId(el, 'interconnect-retry')).toBeNull();
    expect(testId(el, 'interconnect-join')).toBeNull();
  });

  it('joins a network this server is not in yet', () => {
    const { fixture } = render();
    const component = fixture.componentInstance;

    component.openJoin();
    fixture.detectChanges();

    expect(component.joinNetworks().map((network) => network.id)).toEqual(['other-network']);

    component.joinRoleValue = 'hub';
    component.submitJoin();

    expect(facade.mutate).toHaveBeenCalledWith(
      { type: 'addServerMember', networkId: 'other-network', subscriptionId: 'sub-1', itemId: 'item-1', role: 'hub' },
      'service',
    );
  });

  it('closes the dialog and says why when the networks cannot be read', () => {
    const component = render().fixture.componentInstance;

    lookups.error.text = 'Not now';
    component.openJoin();

    expect(component.joinOpen()).toBe(false);
    expect(component.joinLoading()).toBe(false);
    expect(notify.error).toHaveBeenCalledWith('Not now');
  });

  it('leaves the service and drops the answer of the dialog with the tab', () => {
    render().fixture.destroy();

    expect(facade.leaveService).toHaveBeenCalled();
    expect(lookups.clear).toHaveBeenCalledWith('networks');
  });

  it('opens the network when its row is clicked', () => {
    const { fixture, el } = render();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    testId(el, 'interconnect-memberships')?.querySelector<HTMLElement>('tr.fpc-data-table__row')?.click();

    expect(navigate).toHaveBeenCalledWith(fixture.componentInstance.networkLink(NETWORK_ID));
  });

  it('leaves a network after confirmation and toasts the outcome', () => {
    const { fixture } = render();
    const membership = SERVICE_OVERVIEW.memberships[0];

    fixture.componentInstance.onMembershipAction(membership, 'leave');
    fixture.componentInstance.confirmLeave();

    expect(facade.mutate).toHaveBeenCalledWith(
      { type: 'removeMember', networkId: NETWORK_ID, memberId: membership.member.id },
      'service',
    );

    facade.lastResult$.next({
      mutation: { type: 'removeMember', networkId: NETWORK_ID, memberId: membership.member.id },
      result: null,
    });

    expect(notify.success).toHaveBeenCalledWith('The server leaves the network.');

    facade.actionError$.next('Refused');

    expect(notify.error).toHaveBeenCalledWith('Refused');
  });

  it('hides joining in admin mode', () => {
    const { el } = render(true);

    expect(testId(el, 'interconnect-join')).toBeNull();
    expect(testId(el, 'interconnect-retry')).not.toBeNull();
  });
});
