import { canonicalizeProvisioningService, ProvisioningServiceType } from './integrated-provisioning-service';

export { ProvisioningServiceType } from './integrated-provisioning-service';

/**
 * Maps stored or requested service ids (including legacy aliases) for read paths.
 * Unknown values default to agenstra-controller. Provisioning must use ScriptDispatchService
 * instead, which fails closed for unknown integrated keys.
 */
export function normalizeProvisioningService(service: string | undefined): ProvisioningServiceType {
  return canonicalizeProvisioningService(service);
}
