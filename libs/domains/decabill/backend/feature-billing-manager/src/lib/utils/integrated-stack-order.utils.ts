import type { IntegratedStackModule } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

import type { IntegratedStackRegistryService } from '../services/integrated-stack-registry.service';

import { ProvisioningServiceType, canonicalizeProvisioningService } from './scripts/integrated-provisioning-service';

/** Values allowed for the `service` config field: the registered stacks plus custom and none. */
export function provisioningServiceAllowlist(registry: IntegratedStackRegistryService): string[] {
  return [...registry.keys(), ProvisioningServiceType.Custom, ProvisioningServiceType.None];
}

/**
 * Provider config schema with the live `service` allowlist (registered stacks plus custom and none) as `enum`, so
 * clients see every loaded stack (first-party and external). Schemas without a `service` property are returned as-is.
 */
export function withProvisioningServiceEnum<T extends { configSchema?: Record<string, unknown> | null }>(
  provider: T,
  registry: IntegratedStackRegistryService,
): T {
  const schema = provider.configSchema;
  const properties = schema?.['properties'] as Record<string, Record<string, unknown>> | undefined;

  if (!schema || !properties?.['service']) {
    return provider;
  }

  return {
    ...provider,
    configSchema: {
      ...schema,
      properties: {
        ...properties,
        service: { ...properties['service'], enum: provisioningServiceAllowlist(registry) },
      },
    },
  };
}

/**
 * Canonicalizes a requested `service` (legacy aliases of the stacks) in place, so schema validation and every later
 * step see the stack key. A missing service stays missing (the schema decides whether it is required).
 */
export function canonicalizeOrderServiceInConfig(effectiveConfig: Record<string, unknown>): void {
  const raw = effectiveConfig['service'];

  if (typeof raw === 'string' && raw.trim()) {
    effectiveConfig['service'] = canonicalizeProvisioningService(raw) || raw.trim();
  }
}

/**
 * Applies the order hooks of the selected integrated stack (`prepareOrderConfig`, then `assertOrderConfig` when
 * `assert`). Returns the stack, or undefined for custom / bare-server / missing services. Rejects services that name no
 * provisionable registered stack (e.g. an external stack that is no longer loaded).
 */
export function applyIntegratedStackOrderHooks(
  registry: IntegratedStackRegistryService,
  effectiveConfig: Record<string, unknown>,
  options: { assert: boolean },
): IntegratedStackModule | undefined {
  const raw = effectiveConfig['service'];

  if (typeof raw !== 'string' || !raw.trim()) {
    return undefined;
  }

  const service = canonicalizeProvisioningService(raw);

  if (service === ProvisioningServiceType.Custom || service === ProvisioningServiceType.None) {
    return undefined;
  }

  const stack = registry.resolve(service);

  if (!stack?.buildUserData) {
    throw new BadRequestException('The selected provisioning option is not available');
  }

  effectiveConfig['service'] = stack.key;
  stack.prepareOrderConfig?.(effectiveConfig);

  if (options.assert) {
    stack.assertOrderConfig?.(effectiveConfig);
  }

  return stack;
}
