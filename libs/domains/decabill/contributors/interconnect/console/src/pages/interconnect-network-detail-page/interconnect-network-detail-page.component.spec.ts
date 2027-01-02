import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { of } from 'rxjs';

import { INTERCONNECT_DETAIL_TABS } from '../../constants/interconnect.constants';
import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import { InterconnectLookupsFacade } from '../../state/interconnect-lookups/interconnect-lookups.facade';
import {
  createInterconnectFacade,
  createInterconnectLookupsFacade,
  createNotify,
  type InterconnectFacadeFake,
} from '../../testing/interconnect-facade.testing';
import { DETAIL, HUB_ID, NETWORK_ID, SECTIONS } from '../../testing/interconnect.testing';

import { InterconnectNetworkDetailPageComponent } from './interconnect-network-detail-page.component';

describe('InterconnectNetworkDetailPageComponent', () => {
  let facade: InterconnectFacadeFake;
  const notify = createNotify();
  let consoleErrors: string[];
  let errorSpy: jest.SpyInstance;

  function setup(adminMode = false) {
    facade = createInterconnectFacade();
    facade.detail$.next(DETAIL);
    facade.sections$.next(SECTIONS);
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
          useValue: {
            snapshot: { data: adminMode ? { interconnectAdmin: true } : {} },
            paramMap: of(convertToParamMap({ networkId: NETWORK_ID })),
          },
        },
        { provide: InterconnectFacade, useValue: facade },
        { provide: InterconnectLookupsFacade, useValue: createInterconnectLookupsFacade() },
        { provide: NOTIFY, useValue: notify },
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

  it('uses the addresses of the administration for staff', () => {
    const { fixture } = setup(true);

    expect(facade.openNetwork).toHaveBeenCalledWith(NETWORK_ID, true);
    expect(fixture.componentInstance.listLink).toEqual(['/administration', 'extensions', 'networks']);

    fixture.destroy();

    expect(facade.closeNetwork).toHaveBeenCalled();
  });

  it('leaves results that a tab shows itself to the tab', () => {
    setup();
    facade.lastResult$.next({
      mutation: { type: 'createPeering', networkId: NETWORK_ID, gatewayMemberId: HUB_ID, prefixes: [] },
      result: null,
    });

    expect(notify.success).not.toHaveBeenCalled();
  });
});
