import { createHash } from 'node:crypto';

import {
  AGENSTRA_OPENCODE_PLATFORM_WIRE_VERSION,
  type EffectivePlatformSecurityPolicy,
  type JsonObject,
  prepareConfigForSync,
  stablePlatformPolicyJson,
} from '@forepath/agenstra/shared/util-opencode-config';

/** Of the policy for outgoing connections alone. Which layer a value comes from makes no difference. */
export function hashEgressRevision(platformPolicy: EffectivePlatformSecurityPolicy | null | undefined): string | null {
  if (!platformPolicy) {
    return null;
  }

  return createHash('sha256')
    .update(stablePlatformPolicyJson({ ...platformPolicy.egress, scalarSources: undefined }))
    .digest('hex');
}

/**
 * Of everything an environment gets. It contains the version of the format, so that environments are updated after a
 * new release although nobody changed the configuration. The policy is not part of the configuration for OpenCode and
 * is added separately.
 */
export function hashConfigRevision(
  config: Record<string, unknown>,
  secrets: Record<string, string>,
  platformPolicy?: EffectivePlatformSecurityPolicy | null,
): string {
  const sortedSecrets: Record<string, string> = {};

  for (const key of Object.keys(secrets).sort()) {
    sortedSecrets[key] = secrets[key];
  }

  const prepared = prepareConfigForSync(config as JsonObject);

  return createHash('sha256')
    .update(
      JSON.stringify({
        platformWireVersion: AGENSTRA_OPENCODE_PLATFORM_WIRE_VERSION,
        config: prepared,
        secrets: sortedSecrets,
        ...(platformPolicy ? { platformPolicy: stablePlatformPolicyJson(platformPolicy) } : {}),
      }),
    )
    .digest('hex');
}
