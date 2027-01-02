import { Injectable, Optional } from '@nestjs/common';

import { ScriptEntity } from '../entities/script.entity';
import { BillingNotificationSinkService } from '../notifications/billing-notification-sink.service';
import {
  buildBareServerScriptFromRequest,
  buildBareServerProvisioningScript,
} from '../utils/scripts/bare-server.utils';
import {
  buildCustomConfigurationScriptFromRequest,
  buildCustomConfigurationProvisioningScript,
} from '../utils/scripts/custom-configuration.utils';
import { ProvisioningServiceType } from '../utils/scripts/integrated-provisioning-service';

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
 * Unknown integrated keys fail closed (no silent fallback to another stack).
 */
@Injectable()
export class ScriptDispatchService {
  constructor(
    private readonly integratedStackRegistry: IntegratedStackRegistryService,
    @Optional() private readonly notificationSink?: BillingNotificationSinkService,
  ) {}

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

    // Any registered stack (first-party contributors and DYNAMIC_INTEGRATED_STACK_MODULES); legacy aliases resolved.
    const stack = this.integratedStackRegistry.resolve(trimmed);

    if (!stack) {
      throw new Error('Unknown integrated script stack');
    }

    if (!stack.buildUserData) {
      throw new Error(`Integrated script stack is not provisionable: ${stack.key}`);
    }

    return stack.buildUserData({
      hostname,
      baseDomain,
      effectiveConfig,
      letsEncryptEmail: process.env.LETS_ENCRYPT_EMAIL,
      notify: this.notificationSink?.forModule(stack.key),
    });
  }
}
