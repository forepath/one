export enum ProvisioningStatus {
  PENDING = 'pending',
  ACTIVE = 'active',
  FAILED = 'failed',
}

export enum SubscriptionStatus {
  ACTIVE = 'active',
  PENDING_BACKORDER = 'pending_backorder',
  PENDING_CANCEL = 'pending_cancel',
  PENDING_WITHDRAWAL = 'pending_withdrawal',
  PENDING_INSTANT_CANCEL = 'pending_instant_cancel',
  PENDING_CONFIG_CHANGE = 'pending_config_change',
  CANCELED = 'canceled',
  /** Plan with confirmation handling: nothing is provisioned, billed or withdrawn until an administrator confirms. */
  PENDING_CONFIRMATION = 'pending_confirmation',
}

export type SubscriptionAddonStatus = 'pending' | 'active' | 'failed' | 'tearing_down' | 'inactive';
export type AddonImplementationType = 'module' | 'script';
