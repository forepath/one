import { type TenantSearchDocument, toSearchDocument } from '@decabill/search-api';
import { resolveServiceTypeAllowedProviders } from '@forepath/decabill/backend/util-contributor-host';

import type { AddonEntity } from '../../entities/addon.entity';
import type { ScriptEntity } from '../../entities/script.entity';
import type { ServicePlanEntity } from '../../entities/service-plan.entity';
import type { ServiceTypeEntity } from '../../entities/service-type.entity';

export function mapServicePlanToSearchDocument(plan: ServicePlanEntity): TenantSearchDocument {
  return toSearchDocument('service-plans', plan, {
    name: plan.name,
    description: plan.description,
    serviceTypeId: plan.serviceTypeId,
  });
}

export function mapServiceTypeToSearchDocument(serviceType: ServiceTypeEntity): TenantSearchDocument {
  const primaryProvider = resolveServiceTypeAllowedProviders(serviceType)[0] ?? serviceType.provider ?? null;

  return toSearchDocument('service-types', serviceType, {
    key: serviceType.key,
    name: serviceType.name,
    description: serviceType.description,
    provider: primaryProvider,
    // Intentionally omit providerDefaults / configSchema secrets
  });
}

export function mapAddonToSearchDocument(addon: AddonEntity): TenantSearchDocument {
  return toSearchDocument('addons', addon, {
    key: addon.key,
    name: addon.name,
    description: addon.description,
    // Intentionally omit script templates / encrypted config
  });
}

export function mapScriptToSearchDocument(config: ScriptEntity): TenantSearchDocument {
  return toSearchDocument('scripts', config, {
    key: config.key,
    name: config.name,
    description: config.description,
    provisioningMode: config.provisioningMode,
    // Intentionally omit templates / encrypted defaults
  });
}
