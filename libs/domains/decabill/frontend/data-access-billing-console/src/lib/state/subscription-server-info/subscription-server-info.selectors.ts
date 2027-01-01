import { createFeatureSelector, createSelector } from '@ngrx/store';

import type {
  ProvisioningServiceKind,
  ProvisioningStatus,
  ServerInfoResponse,
  ServiceSuspensionCause,
  SubscriptionResponse,
} from '../../types/billing.types';
import { LEGACY_DEFAULT_INTEGRATED_STACK_KEY } from '../../utils/plan-provisioning-options.utils';
import { isLiveAccessibleSubscriptionStatus } from '../../utils/service-display-label.util';
import { selectSubscriptionsEntities } from '../subscriptions/subscriptions.selectors';

import type { ServerActionType, SubscriptionServerInfoState } from './subscription-server-info.reducer';

export interface SubscriptionWithServerInfo {
  subscription: SubscriptionResponse;
  serverInfo?: ServerInfoResponse;
  itemId: string;
  /** Provisioning service of the active item: integrated stack key, `custom` or `none`. */
  service: ProvisioningServiceKind;
  /** Display name of the integrated stack (absent for custom scripts, bare servers and unloaded stacks). */
  serviceLabel?: string;
  /** The integrated stack serves a web console at the service hostname. */
  consoleLink: boolean;
  provisioningStatus: ProvisioningStatus;
  /** True after the customer has revealed the provisioning SSH private key at least once. */
  sshAccessGranted: boolean;
  /** User-facing service type name from the catalog. */
  serviceTypeName?: string;
  /** Customer-defined display name for the tracked item. */
  displayName?: string | null;
  /** Name without an alias: plan name, or the domain of a domain service. */
  defaultName?: string | null;
  /** Suspended services reject every customer action. */
  suspended?: boolean;
  suspensionCause?: ServiceSuspensionCause | null;
}

const selectSubscriptionServerInfoState = createFeatureSelector<SubscriptionServerInfoState>('subscriptionServerInfo');

export const selectServerInfoBySubscriptionId = createSelector(
  selectSubscriptionServerInfoState,
  (state) => state.serverInfoBySubscriptionId,
);

export const selectActiveItemIdBySubscriptionId = createSelector(
  selectSubscriptionServerInfoState,
  (state) => state.activeItemIdBySubscriptionId,
);

export const selectServiceBySubscriptionId = createSelector(
  selectSubscriptionServerInfoState,
  (state) => state.serviceBySubscriptionId,
);

export const selectProvisioningStatusBySubscriptionId = createSelector(
  selectSubscriptionServerInfoState,
  (state) => state.provisioningStatusBySubscriptionId,
);

export const selectSshAccessGrantedBySubscriptionId = createSelector(
  selectSubscriptionServerInfoState,
  (state) => state.sshAccessGrantedBySubscriptionId,
);

export const selectServiceTypeNameBySubscriptionId = createSelector(
  selectSubscriptionServerInfoState,
  (state) => state.serviceTypeNameBySubscriptionId,
);

export const selectDisplayNameBySubscriptionId = createSelector(
  selectSubscriptionServerInfoState,
  (state) => state.displayNameBySubscriptionId,
);

export const selectSuspensionCauseBySubscriptionId = createSelector(
  selectSubscriptionServerInfoState,
  (state) => state.suspensionCauseBySubscriptionId ?? {},
);

export const selectServiceStackBySubscriptionId = createSelector(
  selectSubscriptionServerInfoState,
  (state) => state.serviceStackBySubscriptionId ?? {},
);

/** Display name, suspension and stack of the tracked items (one input of the 8-selector overview projection). */
const selectTrackedItemLabelsBySubscriptionId = createSelector(
  selectDisplayNameBySubscriptionId,
  selectSuspensionCauseBySubscriptionId,
  selectServiceStackBySubscriptionId,
  (displayNames, suspensionCauses, stacks) => ({ displayNames, suspensionCauses, stacks }),
);

export const selectOverviewServerInfoLoading = createSelector(
  selectSubscriptionServerInfoState,
  (state) => state.loading,
);

export const selectOverviewServerInfoError = createSelector(selectSubscriptionServerInfoState, (state) => state.error);

export const selectBillingStatusHistory = createSelector(
  selectSubscriptionServerInfoState,
  (state) => state.billingStatusHistory,
);

export const selectServerActionInProgress = createSelector(
  selectSubscriptionServerInfoState,
  (state) => state.actionInProgress,
);

export const selectServerActionInProgressForSubscriptionId = (subscriptionId: string) =>
  createSelector(
    selectServerActionInProgress,
    (actionInProgress): ServerActionType | undefined => actionInProgress[subscriptionId],
  );

export const selectSubscriptionsWithServerInfo = createSelector(
  selectSubscriptionsEntities,
  selectServerInfoBySubscriptionId,
  selectActiveItemIdBySubscriptionId,
  selectServiceBySubscriptionId,
  selectProvisioningStatusBySubscriptionId,
  selectSshAccessGrantedBySubscriptionId,
  selectServiceTypeNameBySubscriptionId,
  selectTrackedItemLabelsBySubscriptionId,
  (
    subscriptions,
    serverInfoBySubscriptionId,
    activeItemIdBySubscriptionId,
    serviceBySubscriptionId,
    provisioningStatusBySubscriptionId,
    sshAccessGrantedBySubscriptionId,
    serviceTypeNameBySubscriptionId,
    trackedItemLabels,
  ): SubscriptionWithServerInfo[] =>
    subscriptions
      .filter((sub) => isLiveAccessibleSubscriptionStatus(sub.status) && activeItemIdBySubscriptionId[sub.id] != null)
      .map((subscription) => ({
        subscription,
        serverInfo: serverInfoBySubscriptionId[subscription.id],
        itemId: activeItemIdBySubscriptionId[subscription.id],
        service: serviceBySubscriptionId[subscription.id] ?? LEGACY_DEFAULT_INTEGRATED_STACK_KEY,
        serviceLabel: trackedItemLabels.stacks[subscription.id]?.label,
        consoleLink: trackedItemLabels.stacks[subscription.id]?.consoleLink === true,
        provisioningStatus: provisioningStatusBySubscriptionId[subscription.id] ?? 'active',
        sshAccessGranted: sshAccessGrantedBySubscriptionId[subscription.id] === true,
        serviceTypeName: serviceTypeNameBySubscriptionId[subscription.id],
        displayName: trackedItemLabels.displayNames[subscription.id],
        defaultName:
          subscription.items?.find((item) => item.id === activeItemIdBySubscriptionId[subscription.id])?.defaultName ??
          subscription.planName,
        suspended: !!trackedItemLabels.suspensionCauses[subscription.id],
        suspensionCause: trackedItemLabels.suspensionCauses[subscription.id] ?? null,
      })),
);
