import { Injectable } from '@nestjs/common';

import { ScriptEntity } from '../entities/script.entity';
import {
  buildBareServerScriptFromRequest,
  buildBareServerProvisioningScript,
} from '../utils/scripts/bare-server.utils';
import {
  buildCustomConfigurationScriptFromRequest,
  buildCustomConfigurationProvisioningScript,
} from '../utils/scripts/custom-configuration.utils';
import {
  ProvisioningServiceType,
  canonicalizeIntegratedProvisioningService,
} from '../utils/scripts/integrated-provisioning-service';

import { IntegratedStackRegistryService } from './integrated-stack-registry.service';

export interface BuildProvisioningUserDataParams {
  service: string | undefined;
  effectiveConfig: Record<string, unknown>;
  hostname: string;
  baseDomain: string;
  customTemplate?: ScriptEntity;
  resolvedCustomEnv?: Record<string, string>;
}

/**
 * Builds cloud-init user-data for custom jsonb templates, registered integrated stacks, or bare servers
 * (`none`: SSH access baseline only, no product stack).
 * Unknown integrated keys fail closed (no silent fallback to agenstra-controller).
 */
@Injectable()
export class ScriptDispatchService {
  constructor(private readonly integratedStackRegistry: IntegratedStackRegistryService) {}

  buildUserData(params: BuildProvisioningUserDataParams): string {
    const { service, effectiveConfig, hostname, baseDomain, customTemplate, resolvedCustomEnv } = params;
    const trimmed = service?.trim();

    if (trimmed === ProvisioningServiceType.None) {
      return buildBareServerProvisioningScript(buildBareServerScriptFromRequest(effectiveConfig));
    }

    if (trimmed === ProvisioningServiceType.Custom) {
      if (!customTemplate || !resolvedCustomEnv) {
        throw new Error('Custom script provisioning requires template and resolved environment variables');
      }

      return buildCustomConfigurationProvisioningScript(
        customTemplate,
        buildCustomConfigurationScriptFromRequest(
          customTemplate,
          resolvedCustomEnv,
          effectiveConfig,
          hostname,
          baseDomain,
        ),
      );
    }

    const stackKey = canonicalizeIntegratedProvisioningService(trimmed ?? '');

    if (!stackKey) {
      throw new Error('Unknown integrated script stack');
    }

    const stack = this.integratedStackRegistry.get(stackKey);

    if (!stack?.buildUserData) {
      throw new Error(`Integrated script stack is not provisionable: ${stackKey}`);
    }

    return stack.buildUserData({ hostname, baseDomain, effectiveConfig });
  }
}
