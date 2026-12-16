import { canonicalizeProvisioningService, type ProvisioningService } from './integrated-provisioning-service';

export { ProvisioningServiceType } from './integrated-provisioning-service';

/**
 * Maps stored or requested service ids (including legacy aliases) for read paths: `custom`, `none` or a stack key.
 * A missing value means the legacy default stack. Whether the stack is registered is up to the caller
 * (IntegratedStackRegistryService.resolve); provisioning goes through ScriptDispatchService, which fails closed.
 */
export function normalizeProvisioningService(service: string | undefined): ProvisioningService {
  return canonicalizeProvisioningService(service);
}
