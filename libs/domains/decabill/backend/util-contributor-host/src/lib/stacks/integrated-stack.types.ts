import type { MigrationInterface } from 'typeorm';
import type { DeclaredChildAddon } from '../addons/addon-children.utils';
import type { ServiceTabDefinition } from '../addons/service-detail-tabs.utils';
import type { ContributorJobDefinition } from '../jobs/contributor-job.types';
import type { BillingNotificationSink } from '../notices/billing-notification-sink.types';

/** Inputs for an integrated stack to build cloud-init user-data at provision time. */
export interface IntegratedStackProvisionContext {
  hostname: string;
  baseDomain: string;
  effectiveConfig: Record<string, unknown>;
  /** Contact for certificates, which the operator sets for all stacks together. */
  letsEncryptEmail?: string;
  /** Module sink bound to the stack key (`addon.notice`; no service exists yet: notices go to admins). Optional. */
  notify?: BillingNotificationSink;
}

/** Values of the `authenticationMethod` product field. */
export type IntegratedStackAuthenticationMethod = 'users' | 'api-key' | 'oidc' | 'saml';

/** Optional features of a provisioned stack the console offers on the service page. */
export interface IntegratedStackCapabilities {
  /** The stack serves a web console at https://<hostname> (service page "Open console" link). */
  consoleLink?: boolean;
}

/**
 * First-party or dynamically loaded integrated product stack. Self-contained: everything stack-specific (labels, order
 * fields, order checks, user data, update command, compatibility) is declared here; core code never lists stacks.
 * First-party stacks provide `buildUserData`; tab-only DYNAMIC modules may omit it.
 */
export interface IntegratedStackModule {
  /** Stack key (`^[a-z][a-z0-9-]{0,63}$`), persisted as `service` in plan defaults and item snapshots. */
  readonly key: string;
  readonly displayName: string;
  /** Short description shown with the provisioning option (order form, plan editor, scripts list). */
  readonly description?: string;
  /** Former keys of this stack still found in old data or sent by old clients. */
  readonly legacyKeys?: readonly string[];
  /** Legacy plans and items without a `service` mean this stack (only one stack should declare it). */
  readonly legacyDefault?: boolean;
  /**
   * Product config fields (provider config schema keys of scope `product`, e.g. authenticationMethod, oidc, smtp) the
   * stack reads. The plan editor and order form only show these for the stack. Omitted or empty = none.
   */
  readonly productConfigFields?: readonly string[];
  /**
   * Values of the `authenticationMethod` product field the stack supports (users, api-key, oidc, saml), in the order the
   * order form offers them. Only meaningful when `productConfigFields` contains `authenticationMethod`.
   */
  readonly authenticationMethods?: readonly IntegratedStackAuthenticationMethod[];
  readonly capabilities?: IntegratedStackCapabilities;
  /**
   * Normalizes the merged order config before validation (e.g. maps unsupported values to supported ones). Mutates
   * `effectiveConfig`; runs for orders and backorders.
   */
  readonly prepareOrderConfig?: (effectiveConfig: Record<string, unknown>) => void;
  /**
   * Order-time check of the merged config with the same rules as provisioning, so an order whose stack could not
   * start is rejected before it is placed. Throw an HttpException (e.g. BadRequestException) to reject.
   */
  readonly assertOrderConfig?: (effectiveConfig: Record<string, unknown>) => void;
  /**
   * Cloud-init user-data for this stack. Required to provision the product; omitted on tab-only modules.
   */
  readonly buildUserData?: (ctx: IntegratedStackProvisionContext) => string;
  /**
   * SSH update command for already-provisioned hosts (image pull / compose recreate).
   */
  readonly buildUpdateCommand?: () => string;
  /**
   * Additional service-detail tabs when the item's configSnapshot.service matches this key.
   */
  readonly serviceTabs?: ServiceTabDefinition[];
  /**
   * Child addons (by catalog addon key) selected together with this stack. When an externally loaded stack
   * (DYNAMIC_INTEGRATED_STACK_MODULES) declares them, they replace the tenant stack settings and are read-only.
   */
  readonly childAddons?: DeclaredChildAddon[];
  /**
   * OS images the stack's user data works on: canonical ids (ubuntu-26.04), globs (ubuntu-*) or version comparisons
   * (ubuntu>=24.04). Omitted or empty = every image. Orders only offer images that match.
   */
  readonly compatibleOsImages?: readonly string[];
  readonly jobs?: ContributorJobDefinition[];
  readonly migrations?: Array<new () => MigrationInterface>;
}
