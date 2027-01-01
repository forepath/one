import { TestBed } from '@angular/core/testing';
import type { Environment } from '@forepath/decabill/frontend/util-configuration';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { Actions } from '@ngrx/effects';
import { provideMockActions } from '@ngrx/effects/testing';
import { of, throwError } from 'rxjs';

import { AdminBillingService } from '../../services/admin-billing.service';
import { SubscriptionItemsService } from '../../services/subscription-items.service';
import type { ServerInfoResponse, SubscriptionItemResponse, SubscriptionResponse } from '../../types/billing.types';
import { createSubscriptionSuccess } from '../subscriptions/subscriptions.actions';

import {
  loadOverviewServerInfo,
  refreshSubscriptionServerInfoSuccess,
  restartServer,
  restartServerFailure,
  restartServerSuccess,
  startServer,
  startServerFailure,
  startServerSuccess,
  stopServer,
  stopServerFailure,
  stopServerSuccess,
} from './subscription-server-info.actions';
import { loadOverviewServerInfoFailure, loadOverviewServerInfoSuccess } from './subscription-server-info.actions';
import {
  loadOverviewServerInfoEffect,
  reloadProvisioningAfterOrderEffect,
  restartServerEffect,
  serverActionFailureToast$,
  startServerEffect,
  stopServerEffect,
} from './subscription-server-info.effects';

function mockBillingEnvironment(websocketUrl?: string): Environment {
  return {
    billing: {
      urls: {
        restApi: '',
        frontend: '',
        ...(websocketUrl !== undefined ? { websocket: websocketUrl } : {}),
      },
    },
  } as Environment;
}

describe('Subscription Server Info Effects', () => {
  let actions$: Actions;
  let subscriptionItemsService: jest.Mocked<SubscriptionItemsService>;
  let adminBillingService: jest.Mocked<AdminBillingService>;
  const mockSubscription: SubscriptionResponse = {
    id: 'sub-1',
    number: 'SUB-001',
    planId: 'plan-1',
    userId: 'user-1',
    status: 'active',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
  };
  const mockItem: SubscriptionItemResponse = {
    id: 'item-1',
    subscriptionId: 'sub-1',
    serviceTypeId: 'st-1',
    serviceTypeName: 'Hetzner',
    provisioningStatus: 'active',
  };
  const mockServerInfo: ServerInfoResponse = {
    name: 'server-1',
    publicIp: '1.2.3.4',
    status: 'running',
  };
  const createMockStore = (entities: SubscriptionResponse[]) => ({
    select: () => of(entities),
  });

  beforeEach(() => {
    subscriptionItemsService = {
      listSubscriptionItems: jest.fn(),
      getServerInfo: jest.fn(),
      startServer: jest.fn(),
      stopServer: jest.fn(),
      restartServer: jest.fn(),
    } as never;
    adminBillingService = {
      getAdminSubscriptionItemServerInfo: jest.fn(),
      startAdminSubscriptionItemServer: jest.fn(),
      stopAdminSubscriptionItemServer: jest.fn(),
      restartAdminSubscriptionItemServer: jest.fn(),
    } as never;

    TestBed.configureTestingModule({
      providers: [
        provideMockActions(() => actions$),
        { provide: SubscriptionItemsService, useValue: subscriptionItemsService },
        { provide: ENVIRONMENT, useValue: mockBillingEnvironment() },
      ],
    });

    actions$ = TestBed.inject(Actions);
  });

  it('should return loadOverviewServerInfoSuccess with empty map when no subscriptions', (done) => {
    const store = createMockStore([]);

    actions$ = of(loadOverviewServerInfo());

    loadOverviewServerInfoEffect(actions$, store as never, subscriptionItemsService).subscribe((result) => {
      expect(result).toEqual(
        loadOverviewServerInfoSuccess({
          serverInfoBySubscriptionId: {},
          activeItemIdBySubscriptionId: {},
          serviceBySubscriptionId: {},
          provisioningStatusBySubscriptionId: {},
          sshAccessGrantedBySubscriptionId: {},
          serviceTypeNameBySubscriptionId: {},
          displayNameBySubscriptionId: {},
          suspensionCauseBySubscriptionId: {},
          serviceStackBySubscriptionId: {},
        }),
      );
      done();
    });
  });

  it('should track the integrated stack label and console link of the active item', (done) => {
    const store = createMockStore([mockSubscription]);

    subscriptionItemsService.listSubscriptionItems.mockReturnValue(
      of([{ ...mockItem, serviceLabel: ' AI Platform ', serviceCapabilities: { consoleLink: true } }]),
    );
    subscriptionItemsService.getServerInfo.mockReturnValue(of(mockServerInfo));
    actions$ = of(loadOverviewServerInfo());

    loadOverviewServerInfoEffect(actions$, store as never, subscriptionItemsService).subscribe((result) => {
      expect((result as { serviceStackBySubscriptionId?: unknown }).serviceStackBySubscriptionId).toEqual({
        'sub-1': { label: 'AI Platform', consoleLink: true },
      });
      done();
    });
  });

  it('should return loadOverviewServerInfoSuccess with server info when subscription has active item', (done) => {
    const store = createMockStore([mockSubscription]);

    subscriptionItemsService.listSubscriptionItems.mockReturnValue(of([mockItem]));
    subscriptionItemsService.getServerInfo.mockReturnValue(of(mockServerInfo));
    actions$ = of(loadOverviewServerInfo());

    loadOverviewServerInfoEffect(actions$, store as never, subscriptionItemsService).subscribe((result) => {
      expect(result).toEqual(
        loadOverviewServerInfoSuccess({
          serverInfoBySubscriptionId: { 'sub-1': mockServerInfo },
          activeItemIdBySubscriptionId: { 'sub-1': 'item-1' },
          serviceBySubscriptionId: { 'sub-1': 'agenstra-controller' },
          provisioningStatusBySubscriptionId: { 'sub-1': 'active' },
          sshAccessGrantedBySubscriptionId: { 'sub-1': false },
          serviceTypeNameBySubscriptionId: { 'sub-1': 'Hetzner' },
          displayNameBySubscriptionId: {},
          suspensionCauseBySubscriptionId: { 'sub-1': null },
          serviceStackBySubscriptionId: {},
        }),
      );
      expect(subscriptionItemsService.listSubscriptionItems).toHaveBeenCalledWith('sub-1');
      expect(subscriptionItemsService.getServerInfo).toHaveBeenCalledWith('sub-1', 'item-1');
      done();
    });
  });

  it('should list domains without asking for server info', (done) => {
    const store = createMockStore([mockSubscription, { ...mockSubscription, id: 'sub-2' }]);

    subscriptionItemsService.listSubscriptionItems.mockImplementation((id) =>
      of([
        id === 'sub-1'
          ? mockItem
          : { ...mockItem, id: 'item-2', subscriptionId: id, serviceKind: 'domain' as const, suspended: true },
      ]),
    );
    subscriptionItemsService.getServerInfo.mockReturnValue(of(mockServerInfo));
    actions$ = of(loadOverviewServerInfo());

    loadOverviewServerInfoEffect(actions$, store as never, subscriptionItemsService).subscribe((result) => {
      expect(subscriptionItemsService.getServerInfo).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({
        serverInfoBySubscriptionId: { 'sub-1': mockServerInfo },
        activeItemIdBySubscriptionId: { 'sub-1': 'item-1', 'sub-2': 'item-2' },
        serviceBySubscriptionId: { 'sub-2': 'domain' },
        provisioningStatusBySubscriptionId: { 'sub-1': 'active', 'sub-2': 'active' },
        suspensionCauseBySubscriptionId: { 'sub-1': null, 'sub-2': 'administrative' },
      });
      done();
    });
  });

  it('should include pending_withdrawal subscriptions while the instance is still live', (done) => {
    const pendingWithdrawal = { ...mockSubscription, status: 'pending_withdrawal' as const };
    const store = createMockStore([pendingWithdrawal]);

    subscriptionItemsService.listSubscriptionItems.mockReturnValue(of([mockItem]));
    subscriptionItemsService.getServerInfo.mockReturnValue(of(mockServerInfo));
    actions$ = of(loadOverviewServerInfo());

    loadOverviewServerInfoEffect(actions$, store as never, subscriptionItemsService).subscribe((result) => {
      expect(result).toEqual(
        loadOverviewServerInfoSuccess({
          serverInfoBySubscriptionId: { 'sub-1': mockServerInfo },
          activeItemIdBySubscriptionId: { 'sub-1': 'item-1' },
          serviceBySubscriptionId: { 'sub-1': 'agenstra-controller' },
          provisioningStatusBySubscriptionId: { 'sub-1': 'active' },
          sshAccessGrantedBySubscriptionId: { 'sub-1': false },
          serviceTypeNameBySubscriptionId: { 'sub-1': 'Hetzner' },
          displayNameBySubscriptionId: {},
          suspensionCauseBySubscriptionId: { 'sub-1': null },
          serviceStackBySubscriptionId: {},
        }),
      );
      expect(subscriptionItemsService.listSubscriptionItems).toHaveBeenCalledWith('sub-1');
      done();
    });
  });

  it('should skip canceled subscriptions when loading overview server info', (done) => {
    const canceled = { ...mockSubscription, status: 'canceled' as const };
    const store = createMockStore([canceled]);

    actions$ = of(loadOverviewServerInfo());

    loadOverviewServerInfoEffect(actions$, store as never, subscriptionItemsService).subscribe((result) => {
      expect(result).toEqual(
        loadOverviewServerInfoSuccess({
          serverInfoBySubscriptionId: {},
          activeItemIdBySubscriptionId: {},
          serviceBySubscriptionId: {},
          provisioningStatusBySubscriptionId: {},
          sshAccessGrantedBySubscriptionId: {},
          serviceTypeNameBySubscriptionId: {},
          displayNameBySubscriptionId: {},
          suspensionCauseBySubscriptionId: {},
          serviceStackBySubscriptionId: {},
        }),
      );
      expect(subscriptionItemsService.listSubscriptionItems).not.toHaveBeenCalled();
      done();
    });
  });

  it('should return loadOverviewServerInfoSuccess with tracked pending item without server info', (done) => {
    const store = createMockStore([mockSubscription]);

    subscriptionItemsService.listSubscriptionItems.mockReturnValue(
      of([{ ...mockItem, provisioningStatus: 'pending' as const }]),
    );
    actions$ = of(loadOverviewServerInfo());

    loadOverviewServerInfoEffect(actions$, store as never, subscriptionItemsService).subscribe((result) => {
      expect(result).toEqual(
        loadOverviewServerInfoSuccess({
          serverInfoBySubscriptionId: {},
          activeItemIdBySubscriptionId: { 'sub-1': 'item-1' },
          serviceBySubscriptionId: { 'sub-1': 'agenstra-controller' },
          provisioningStatusBySubscriptionId: { 'sub-1': 'pending' },
          sshAccessGrantedBySubscriptionId: { 'sub-1': false },
          serviceTypeNameBySubscriptionId: { 'sub-1': 'Hetzner' },
          displayNameBySubscriptionId: {},
          suspensionCauseBySubscriptionId: { 'sub-1': null },
          serviceStackBySubscriptionId: {},
        }),
      );
      expect(subscriptionItemsService.getServerInfo).not.toHaveBeenCalled();
      done();
    });
  });

  it('should return loadOverviewServerInfoSuccess with tracked failed item without server info', (done) => {
    const store = createMockStore([mockSubscription]);

    subscriptionItemsService.listSubscriptionItems.mockReturnValue(
      of([{ ...mockItem, provisioningStatus: 'failed' as const }]),
    );
    actions$ = of(loadOverviewServerInfo());

    loadOverviewServerInfoEffect(actions$, store as never, subscriptionItemsService).subscribe((result) => {
      expect(result).toEqual(
        loadOverviewServerInfoSuccess({
          serverInfoBySubscriptionId: {},
          activeItemIdBySubscriptionId: { 'sub-1': 'item-1' },
          serviceBySubscriptionId: { 'sub-1': 'agenstra-controller' },
          provisioningStatusBySubscriptionId: { 'sub-1': 'failed' },
          sshAccessGrantedBySubscriptionId: { 'sub-1': false },
          serviceTypeNameBySubscriptionId: { 'sub-1': 'Hetzner' },
          displayNameBySubscriptionId: {},
          suspensionCauseBySubscriptionId: { 'sub-1': null },
          serviceStackBySubscriptionId: {},
        }),
      );
      expect(subscriptionItemsService.getServerInfo).not.toHaveBeenCalled();
      done();
    });
  });

  it('should return loadOverviewServerInfoFailure on API error', (done) => {
    const store = createMockStore([mockSubscription]);

    subscriptionItemsService.listSubscriptionItems.mockReturnValue(throwError(() => new Error('List items failed')));
    actions$ = of(loadOverviewServerInfo());

    loadOverviewServerInfoEffect(actions$, store as never, subscriptionItemsService).subscribe((result) => {
      expect(result).toEqual(loadOverviewServerInfoFailure({ error: 'List items failed' }));
      done();
    });
  });

  it('should only request items and server info for active subscriptions, not canceled', (done) => {
    const canceledSubscription: SubscriptionResponse = {
      ...mockSubscription,
      id: 'sub-canceled',
      number: 'SUB-002',
      status: 'canceled',
    };
    const store = createMockStore([mockSubscription, canceledSubscription]);

    subscriptionItemsService.listSubscriptionItems.mockReturnValue(of([mockItem]));
    subscriptionItemsService.getServerInfo.mockReturnValue(of(mockServerInfo));
    actions$ = of(loadOverviewServerInfo());

    loadOverviewServerInfoEffect(actions$, store as never, subscriptionItemsService).subscribe((result) => {
      expect(result).toEqual(
        loadOverviewServerInfoSuccess({
          serverInfoBySubscriptionId: { 'sub-1': mockServerInfo },
          activeItemIdBySubscriptionId: { 'sub-1': 'item-1' },
          serviceBySubscriptionId: { 'sub-1': 'agenstra-controller' },
          provisioningStatusBySubscriptionId: { 'sub-1': 'active' },
          sshAccessGrantedBySubscriptionId: { 'sub-1': false },
          serviceTypeNameBySubscriptionId: { 'sub-1': 'Hetzner' },
          displayNameBySubscriptionId: {},
          suspensionCauseBySubscriptionId: { 'sub-1': null },
          serviceStackBySubscriptionId: {},
        }),
      );
      expect(subscriptionItemsService.listSubscriptionItems).toHaveBeenCalledTimes(1);
      expect(subscriptionItemsService.listSubscriptionItems).toHaveBeenCalledWith('sub-1');
      expect(subscriptionItemsService.listSubscriptionItems).not.toHaveBeenCalledWith('sub-canceled');
      done();
    });
  });

  describe('reloadProvisioningAfterOrderEffect', () => {
    it('should dispatch loadOverviewServerInfo after createSubscriptionSuccess', (done) => {
      actions$ = of(createSubscriptionSuccess({ subscription: mockSubscription }));

      reloadProvisioningAfterOrderEffect(actions$).subscribe((result) => {
        expect(result).toEqual(loadOverviewServerInfo());
        done();
      });
    });
  });

  describe('startServerEffect', () => {
    it('should dispatch startServerSuccess and refreshSubscriptionServerInfoSuccess on success', (done) => {
      subscriptionItemsService.startServer.mockReturnValue(of({ success: true }));
      subscriptionItemsService.getServerInfo.mockReturnValue(of(mockServerInfo));
      actions$ = of(startServer({ subscriptionId: 'sub-1', itemId: 'item-1' }));

      const results: unknown[] = [];

      startServerEffect(actions$, subscriptionItemsService, adminBillingService, mockBillingEnvironment()).subscribe({
        next: (r) => results.push(r),
        complete: () => {
          expect(results).toContainEqual(startServerSuccess({ subscriptionId: 'sub-1', itemId: 'item-1' }));
          expect(results).toContainEqual(
            refreshSubscriptionServerInfoSuccess({
              subscriptionId: 'sub-1',
              serverInfo: mockServerInfo,
              clearActionInProgress: true,
            }),
          );
          expect(subscriptionItemsService.startServer).toHaveBeenCalledWith('sub-1', 'item-1');
          expect(subscriptionItemsService.getServerInfo).toHaveBeenCalledWith('sub-1', 'item-1');
          done();
        },
      });
    });

    it('should dispatch startServerFailure on API error', (done) => {
      subscriptionItemsService.startServer.mockReturnValue(throwError(() => new Error('Start failed')));
      actions$ = of(startServer({ subscriptionId: 'sub-1', itemId: 'item-1' }));

      startServerEffect(actions$, subscriptionItemsService, adminBillingService, mockBillingEnvironment()).subscribe(
        (result) => {
          expect(result).toEqual(startServerFailure({ subscriptionId: 'sub-1', error: 'Start failed' }));
          done();
        },
      );
    });

    it('should dispatch refresh with clearActionInProgress false when billing websocket URL is set', (done) => {
      subscriptionItemsService.startServer.mockReturnValue(of({ success: true }));
      subscriptionItemsService.getServerInfo.mockReturnValue(of(mockServerInfo));
      actions$ = of(startServer({ subscriptionId: 'sub-1', itemId: 'item-1' }));

      const results: unknown[] = [];

      startServerEffect(
        actions$,
        subscriptionItemsService,
        adminBillingService,
        mockBillingEnvironment('wss://billing.example/ws'),
      ).subscribe({
        next: (r) => results.push(r),
        complete: () => {
          expect(results).toContainEqual(
            refreshSubscriptionServerInfoSuccess({
              subscriptionId: 'sub-1',
              serverInfo: mockServerInfo,
              clearActionInProgress: false,
            }),
          );
          done();
        },
      });
    });
  });

  describe('stopServerEffect', () => {
    it('should dispatch stopServerSuccess and refreshSubscriptionServerInfoSuccess on success', (done) => {
      subscriptionItemsService.stopServer.mockReturnValue(of({ success: true }));
      subscriptionItemsService.getServerInfo.mockReturnValue(of(mockServerInfo));
      actions$ = of(stopServer({ subscriptionId: 'sub-1', itemId: 'item-1' }));

      const results: unknown[] = [];

      stopServerEffect(actions$, subscriptionItemsService, adminBillingService, mockBillingEnvironment()).subscribe({
        next: (r) => results.push(r),
        complete: () => {
          expect(results).toContainEqual(stopServerSuccess({ subscriptionId: 'sub-1', itemId: 'item-1' }));
          expect(results).toContainEqual(
            refreshSubscriptionServerInfoSuccess({
              subscriptionId: 'sub-1',
              serverInfo: mockServerInfo,
              clearActionInProgress: true,
            }),
          );
          done();
        },
      });
    });

    it('should dispatch stopServerFailure on API error', (done) => {
      subscriptionItemsService.stopServer.mockReturnValue(throwError(() => new Error('Stop failed')));
      actions$ = of(stopServer({ subscriptionId: 'sub-1', itemId: 'item-1' }));

      stopServerEffect(actions$, subscriptionItemsService, adminBillingService, mockBillingEnvironment()).subscribe(
        (result) => {
          expect(result).toEqual(stopServerFailure({ subscriptionId: 'sub-1', error: 'Stop failed' }));
          done();
        },
      );
    });
  });

  describe('restartServerEffect', () => {
    it('should dispatch restartServerSuccess and refreshSubscriptionServerInfoSuccess on success', (done) => {
      subscriptionItemsService.restartServer.mockReturnValue(of({ success: true }));
      subscriptionItemsService.getServerInfo.mockReturnValue(of(mockServerInfo));
      actions$ = of(restartServer({ subscriptionId: 'sub-1', itemId: 'item-1' }));

      const results: unknown[] = [];

      restartServerEffect(actions$, subscriptionItemsService, adminBillingService, mockBillingEnvironment()).subscribe({
        next: (r) => results.push(r),
        complete: () => {
          expect(results).toContainEqual(restartServerSuccess({ subscriptionId: 'sub-1', itemId: 'item-1' }));
          expect(results).toContainEqual(
            refreshSubscriptionServerInfoSuccess({
              subscriptionId: 'sub-1',
              serverInfo: mockServerInfo,
              clearActionInProgress: true,
            }),
          );
          done();
        },
      });
    });

    it('should dispatch restartServerFailure on API error', (done) => {
      subscriptionItemsService.restartServer.mockReturnValue(throwError(() => new Error('Restart failed')));
      actions$ = of(restartServer({ subscriptionId: 'sub-1', itemId: 'item-1' }));

      restartServerEffect(actions$, subscriptionItemsService, adminBillingService, mockBillingEnvironment()).subscribe(
        (result) => {
          expect(result).toEqual(restartServerFailure({ subscriptionId: 'sub-1', error: 'Restart failed' }));
          done();
        },
      );
    });
  });
});

describe('serverActionFailureToast$', () => {
  it('toasts failed start / stop / restart actions', () => {
    const notify = { error: jest.fn() };

    TestBed.configureTestingModule({
      providers: [
        provideMockActions(
          of(
            startServerFailure({ subscriptionId: 's1', error: 'Start failed' }),
            stopServerSuccess({ subscriptionId: 's1', itemId: 'i1' }),
            restartServerFailure({ subscriptionId: 's1', error: 'Restart failed' }),
          ),
        ),
        { provide: NotifyService, useValue: notify },
      ],
    });

    TestBed.runInInjectionContext(() => serverActionFailureToast$().subscribe());

    expect(notify.error.mock.calls).toEqual([['Start failed'], ['Restart failed']]);
  });
});
