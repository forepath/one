import { createReducer, on } from '@ngrx/store';

import type {
  ProvisioningServiceKind,
  ProvisioningStatus,
  ServerInfoResponse,
  ServiceSuspensionCause,
  TrackedServiceStack,
} from '../../types/billing.types';
import { billingOptimisticOnlineStatus } from '../../utils/server-info-provider.utils';

import {
  billingDashboardStatusPush,
  loadOverviewServerInfo,
  loadOverviewServerInfoFailure,
  loadOverviewServerInfoSuccess,
  markSshAccessGranted,
  refreshSubscriptionServerInfoSuccess,
  restartServer,
  restartServerFailure,
  setSubscriptionItemDisplayName,
  startServer,
  startServerFailure,
  startServerSuccess,
  stopServer,
  stopServerFailure,
  stopServerSuccess,
} from './subscription-server-info.actions';

export type ServerActionType = 'start' | 'stop' | 'restart';

const MAX_STATUS_HISTORY = 500;

export interface BillingStatusHistoryEntry {
  generatedAt: string;
  subscriptionId: string;
  itemId: string;
  status: string;
}

export interface SubscriptionServerInfoState {
  serverInfoBySubscriptionId: Record<string, ServerInfoResponse>;
  activeItemIdBySubscriptionId: Record<string, string>;
  /** Service kind per subscription id from active item. */
  serviceBySubscriptionId: Record<string, ProvisioningServiceKind>;
  /** Provisioning status per subscription id from the tracked item. */
  provisioningStatusBySubscriptionId: Record<string, ProvisioningStatus>;
  /** Whether the customer has revealed the SSH key for the tracked item. */
  sshAccessGrantedBySubscriptionId: Record<string, boolean>;
  /** User-facing service type name for the tracked item. */
  serviceTypeNameBySubscriptionId: Record<string, string>;
  /** Customer-defined display name for the tracked item. */
  displayNameBySubscriptionId: Record<string, string | null>;
  /** Suspension cause of the tracked item (null: not suspended; customer actions are blocked while suspended). */
  suspensionCauseBySubscriptionId: Record<string, ServiceSuspensionCause | null>;
  /** Integrated stack label and service page features of the tracked item. */
  serviceStackBySubscriptionId: Record<string, TrackedServiceStack>;
  loading: boolean;
  error: string | null;
  actionInProgress: Record<string, ServerActionType>;
  /** Ring buffer of recent WebSocket status snapshots (capped). */
  billingStatusHistory: BillingStatusHistoryEntry[];
}

export const initialSubscriptionServerInfoState: SubscriptionServerInfoState = {
  serverInfoBySubscriptionId: {},
  activeItemIdBySubscriptionId: {},
  serviceBySubscriptionId: {},
  provisioningStatusBySubscriptionId: {},
  sshAccessGrantedBySubscriptionId: {},
  serviceTypeNameBySubscriptionId: {},
  displayNameBySubscriptionId: {},
  suspensionCauseBySubscriptionId: {},
  serviceStackBySubscriptionId: {},
  loading: false,
  error: null,
  actionInProgress: {},
  billingStatusHistory: [],
};

function setActionInProgress(
  state: SubscriptionServerInfoState,
  subscriptionId: string,
  action: ServerActionType | null,
): Record<string, ServerActionType> {
  const next = { ...state.actionInProgress };

  if (action === null) {
    delete next[subscriptionId];
  } else {
    next[subscriptionId] = action;
  }

  return next;
}

export const subscriptionServerInfoReducer = createReducer(
  initialSubscriptionServerInfoState,
  on(loadOverviewServerInfo, (state) => ({
    ...state,
    loading: true,
    error: null,
  })),
  on(
    loadOverviewServerInfoSuccess,
    (
      state,
      {
        serverInfoBySubscriptionId,
        activeItemIdBySubscriptionId,
        serviceBySubscriptionId,
        provisioningStatusBySubscriptionId,
        sshAccessGrantedBySubscriptionId,
        serviceTypeNameBySubscriptionId,
        displayNameBySubscriptionId,
        suspensionCauseBySubscriptionId,
        serviceStackBySubscriptionId,
      },
    ) => ({
      ...state,
      serverInfoBySubscriptionId: serverInfoBySubscriptionId ?? {},
      activeItemIdBySubscriptionId: activeItemIdBySubscriptionId ?? {},
      serviceBySubscriptionId: serviceBySubscriptionId ?? {},
      provisioningStatusBySubscriptionId: provisioningStatusBySubscriptionId ?? {},
      sshAccessGrantedBySubscriptionId: sshAccessGrantedBySubscriptionId ?? {},
      serviceTypeNameBySubscriptionId: serviceTypeNameBySubscriptionId ?? {},
      displayNameBySubscriptionId: displayNameBySubscriptionId ?? {},
      suspensionCauseBySubscriptionId: suspensionCauseBySubscriptionId ?? {},
      serviceStackBySubscriptionId: serviceStackBySubscriptionId ?? {},
      loading: false,
      error: null,
    }),
  ),
  on(loadOverviewServerInfoFailure, (state, { error }) => ({
    ...state,
    loading: false,
    error,
  })),
  on(markSshAccessGranted, (state, { subscriptionId }) => ({
    ...state,
    sshAccessGrantedBySubscriptionId: {
      ...state.sshAccessGrantedBySubscriptionId,
      [subscriptionId]: true,
    },
  })),
  on(billingDashboardStatusPush, (state, { generatedAt, items }) => {
    const serverInfoBySubscriptionId = { ...state.serverInfoBySubscriptionId };
    const activeItemIdBySubscriptionId = { ...state.activeItemIdBySubscriptionId };
    const serviceBySubscriptionId = { ...state.serviceBySubscriptionId };
    const provisioningStatusBySubscriptionId = { ...state.provisioningStatusBySubscriptionId };
    const sshAccessGrantedBySubscriptionId = { ...state.sshAccessGrantedBySubscriptionId };
    const serviceTypeNameBySubscriptionId = { ...state.serviceTypeNameBySubscriptionId };
    const displayNameBySubscriptionId = { ...state.displayNameBySubscriptionId };
    const serviceStackBySubscriptionId = { ...state.serviceStackBySubscriptionId };
    const actionInProgress = { ...state.actionInProgress };
    const history = [...state.billingStatusHistory];

    for (const item of items) {
      serverInfoBySubscriptionId[item.subscriptionId] = {
        name: item.name,
        publicIp: item.publicIp,
        privateIp: item.privateIp,
        status: item.status,
        metadata: item.metadata,
        hostname: item.hostname ?? null,
        hostnameFqdn: item.hostnameFqdn ?? null,
      };
      activeItemIdBySubscriptionId[item.subscriptionId] = item.itemId;
      serviceBySubscriptionId[item.subscriptionId] = item.service;
      provisioningStatusBySubscriptionId[item.subscriptionId] = 'active';

      if (item.serviceLabel?.trim()) {
        serviceStackBySubscriptionId[item.subscriptionId] = {
          label: item.serviceLabel.trim(),
          consoleLink:
            item.serviceCapabilities?.consoleLink ??
            serviceStackBySubscriptionId[item.subscriptionId]?.consoleLink === true,
        };
      }

      if (item.sshAccessGranted === true) {
        sshAccessGrantedBySubscriptionId[item.subscriptionId] = true;
      }

      if (item.serviceTypeName?.trim()) {
        serviceTypeNameBySubscriptionId[item.subscriptionId] = item.serviceTypeName.trim();
      }

      if (item.displayName !== undefined) {
        displayNameBySubscriptionId[item.subscriptionId] = item.displayName;
      }

      delete actionInProgress[item.subscriptionId];
      history.push({
        generatedAt,
        subscriptionId: item.subscriptionId,
        itemId: item.itemId,
        status: item.status,
      });
    }

    const billingStatusHistory = history.slice(-MAX_STATUS_HISTORY);

    return {
      ...state,
      serverInfoBySubscriptionId,
      activeItemIdBySubscriptionId,
      serviceBySubscriptionId,
      provisioningStatusBySubscriptionId,
      sshAccessGrantedBySubscriptionId,
      serviceTypeNameBySubscriptionId,
      displayNameBySubscriptionId,
      serviceStackBySubscriptionId,
      actionInProgress,
      billingStatusHistory,
      loading: false,
      error: null,
    };
  }),
  on(refreshSubscriptionServerInfoSuccess, (state, { subscriptionId, serverInfo, clearActionInProgress }) => {
    const next: SubscriptionServerInfoState = {
      ...state,
      serverInfoBySubscriptionId: { ...state.serverInfoBySubscriptionId, [subscriptionId]: serverInfo },
    };

    if (clearActionInProgress !== false) {
      next.actionInProgress = setActionInProgress(state, subscriptionId, null);
    }

    return next;
  }),
  on(startServer, (state, { subscriptionId }) => ({
    ...state,
    actionInProgress: setActionInProgress(state, subscriptionId, 'start'),
  })),
  on(startServerSuccess, (state, { subscriptionId }) => {
    const existing = state.serverInfoBySubscriptionId[subscriptionId];
    const serverInfoBySubscriptionId = existing
      ? {
          ...state.serverInfoBySubscriptionId,
          [subscriptionId]: {
            ...existing,
            status: billingOptimisticOnlineStatus(existing.metadata),
          },
        }
      : state.serverInfoBySubscriptionId;

    return { ...state, serverInfoBySubscriptionId };
  }),
  on(startServerFailure, (state, { subscriptionId }) => ({
    ...state,
    actionInProgress: setActionInProgress(state, subscriptionId, null),
  })),
  on(stopServer, (state, { subscriptionId }) => ({
    ...state,
    actionInProgress: setActionInProgress(state, subscriptionId, 'stop'),
  })),
  on(stopServerSuccess, (state, { subscriptionId }) => {
    const existing = state.serverInfoBySubscriptionId[subscriptionId];
    const serverInfoBySubscriptionId = existing
      ? { ...state.serverInfoBySubscriptionId, [subscriptionId]: { ...existing, status: 'off' } }
      : state.serverInfoBySubscriptionId;

    return { ...state, serverInfoBySubscriptionId };
  }),
  on(stopServerFailure, (state, { subscriptionId }) => ({
    ...state,
    actionInProgress: setActionInProgress(state, subscriptionId, null),
  })),
  on(restartServer, (state, { subscriptionId }) => ({
    ...state,
    actionInProgress: setActionInProgress(state, subscriptionId, 'restart'),
  })),
  on(restartServerFailure, (state, { subscriptionId }) => ({
    ...state,
    actionInProgress: setActionInProgress(state, subscriptionId, null),
  })),
  // One tracked service per subscription: another service of the same subscription changes nothing here.
  on(setSubscriptionItemDisplayName, (state, { subscriptionId, itemId, displayName }) =>
    state.activeItemIdBySubscriptionId[subscriptionId] === itemId
      ? {
          ...state,
          displayNameBySubscriptionId: { ...state.displayNameBySubscriptionId, [subscriptionId]: displayName },
        }
      : state,
  ),
);
