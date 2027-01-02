/** Where servers for new workspaces come from. `Cloud` is `CloudProvider` of `util-cloud-providers`. */
export interface ProvisioningApi<Cloud = unknown> {
  /** Offers a cloud for new workspaces, unless an installed package already serves the same key. */
  addCloud(key: string, displayName: string, cloud: Cloud): void;
}
