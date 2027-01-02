import type { ServiceKind } from '@forepath/decabill/backend/util-contributor-host';

import type { NodeAgentSummaryDto } from '../node-agents/dto/node-agent.dto';

import type { ServerInfoResponseDto } from './server-info-response.dto';

/**
 * Subscription item in API responses. Provider reference is internal only and never exposed.
 */
export interface SubscriptionItemResponseDto {
  id: string;
  subscriptionId: string;
  serviceTypeId: string | null;
  /** User-facing service type name from the catalog (billing_service_types.name). */
  serviceTypeName: string;
  /** What the service is: domains have no server, so no server info and no power actions. */
  serviceKind?: ServiceKind;
  provisioningStatus: 'pending' | 'active' | 'failed';
  /** Single-level subdomain when provisioned (e.g. awesome-armadillo-abc12) */
  hostname?: string;
  /** Alias set by the customer or an admin; null when unset. */
  displayName: string | null;
  /** Name without an alias (plan name, or the domain of a domain service); shown below the alias. */
  defaultName?: string;
  /**
   * Provisioning service from the config snapshot: the key of the integrated stack (e.g. agenstra-controller,
   * agenstra-manager, decabill-billing or an externally loaded stack), `custom` (admin script) or `none` (bare server).
   */
  service?: string;
  /** Display name of the integrated stack (absent for custom scripts, bare servers and stacks no longer loaded). */
  serviceLabel?: string;
  /** Features of the integrated stack the console offers on the service page. */
  serviceCapabilities?: { consoleLink: boolean };
  /** True after the customer has revealed the provisioning SSH private key at least once. */
  sshAccessGranted: boolean;
  /**
   * Whether a live cloud provider reference exists for this item.
   * The reference value itself is never exposed.
   */
  hasProviderReference: boolean;
  /** Suspended services reject every customer action (admins keep full access). */
  suspended: boolean;
  suspendedAt: string | null;
  /** `payment` (dunning) or `administrative` (suspended by an admin); null when not suspended. */
  suspensionCause: 'payment' | 'administrative' | null;
  /** Customer cloud account the service runs in (null: platform infrastructure). */
  customerCloudAccountId?: string | null;
  /** Account name (detail responses). */
  customerCloudAccountName?: string | null;
  /** The teardown left the server in the customer's cloud account (credentials rejected). */
  leftInCustomerCloudAt?: string | null;
}

/** Admin detail adds the suspension's source and internal reason. */
export interface AdminSuspensionDetailsDto {
  suspensionSource: 'admin' | 'dunning' | null;
  suspensionReason: string | null;
  /** Whether the provider can power the service off / on for a suspension. */
  suspensionSupported: boolean;
  /** False for services in a customer cloud account: admins cannot suspend them manually. */
  manualSuspensionAllowed?: boolean;
}

/** How the cloud-init user data reached the server (admin detail only). */
export interface AdminScriptDeliveryDto {
  /**
   * `remote`: bootstrap stub fetching the payload from the billing API; `inline`: full script in the provider's user
   * data; `agent`: the node agent runs the script (the provider received the agent installer).
   */
  mode: 'remote' | 'inline' | 'agent';
  /** Agent mode only: how the installer reached the server (`remote` stub or `inline`). */
  installerMode: 'remote' | 'inline' | null;
  /** Remote only: `awaiting_fetch`, `fetched` (not acknowledged yet), `acknowledged` (verified and wiped) or `expired`. */
  state: 'awaiting_fetch' | 'fetched' | 'acknowledged' | 'expired' | null;
  fetchCount: number;
  fetchedAt: string | null;
  acknowledgedAt: string | null;
  expiresAt: string | null;
}

/** Who contributed a service-detail tab. */
export type ServiceDetailTabSource = 'details' | 'addon' | 'integrated' | 'script';

/** Built-in Details tab plus contributor-registered tabs for the service details page. */
export interface ServiceDetailTabDto {
  id: string;
  label: string;
  order: number;
  /**
   * Contributor key: addon moduleKey, integrated service id, or script key;
   * null for the built-in Details tab.
   */
  moduleKey: string | null;
  /** Contributor kind that registered the tab. */
  source: ServiceDetailTabSource;
}

export interface ActiveSubscriptionAddonSummaryDto {
  id: string;
  addonId: string;
  key: string;
  name: string;
  moduleKey: string | null;
  status: string;
}

/** Detail view for an active provisioned subscription item, including cached or live server info. */
export interface SubscriptionItemDetailResponseDto extends SubscriptionItemResponseDto {
  serverInfo?: ServerInfoResponseDto;
  /**
   * Always includes the Details tab; additional tabs come from active module addons,
   * the item's integrated stack, and/or the active script.
   */
  tabs: ServiceDetailTabDto[];
  /** Active (and pending) subscription addons relevant to the UI. */
  activeAddons: ActiveSubscriptionAddonSummaryDto[];
  /** Summaries of active module add-ons (`getServiceSummary`), keyed by module key; omitted when there are none. */
  addonSummaries?: Record<string, Record<string, unknown>>;
  /** Admin detail only. */
  suspension?: AdminSuspensionDetailsDto;
  /** Admin detail only. */
  scriptDelivery?: AdminScriptDeliveryDto;
  /** Node agent of the service (customers and admins); absent without agent. */
  nodeAgent?: NodeAgentSummaryDto;
}

/** One-time SSH private key response. Never log this payload. */
export interface SubscriptionSshAccessKeyResponseDto {
  privateKey: string;
}
