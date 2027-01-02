import {
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  normalizeOsImagePatterns,
  resolveServiceTypeAllowedProviders,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';

import { OrderProvisioningOptionDto } from '../../dto/order-provisioning-option.dto';
import { ScriptOrderFieldDto } from '../../dto/script-response.dto';
import { ScriptsRepository } from '../../repositories/scripts.repository';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../../repositories/service-types.repository';
import { AddonChildrenService } from '../../services/addon-children.service';
import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';
import { ProviderCatalogDispatchService } from '../../services/provider-catalog-dispatch.service';
import { ScriptService } from '../../services/script.service';
import { assertAdminScript } from '../../utils/scripts/admin-script.utils';
import {
  noProvisioningOptionDescription,
  noProvisioningOptionLabel,
} from '../../utils/scripts/integrated-provisioning-service';
import {
  collectCustomScriptIdsFromPlanDefaults,
  encodeProvisioningOptionKey,
  parsePlanProvisioningOptions,
  resolvePlanProvisioningOptions,
  type PlanProvisioningOption,
} from '../../utils/scripts/plan-provisioning-options.utils';

const SERVICE_PLAN_REFERENCE_BATCH_SIZE = 100;

/** The scripts and stacks that a plan offers for the setup of a server. */
@Injectable()
export class PlanProvisioningService {
  constructor(
    private readonly scriptsRepository: ScriptsRepository,
    private readonly scriptService: ScriptService,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly serviceTypesRepository: ServiceTypesRepository,
    private readonly providerCatalogDispatchService: ProviderCatalogDispatchService,
    @Optional() private readonly addonChildrenService?: AddonChildrenService,
    @Optional() private readonly integratedStackRegistry?: IntegratedStackRegistryService,
  ) {}

  async getOrderFieldsForPlan(planId: string, scriptId: string): Promise<ScriptOrderFieldDto[]> {
    const plan = await this.servicePlansRepository.findByIdOrThrow(planId);
    const allowedConfigIds = collectCustomScriptIdsFromPlanDefaults(plan.providerConfigDefaults);

    if (!allowedConfigIds.includes(scriptId)) {
      throw new NotFoundException(`script with ID ${scriptId} not found`);
    }

    const config = await this.scriptsRepository.findByIdOrThrow(scriptId);

    if (!config.isActive || config.isIntegrated) {
      throw new NotFoundException(`script with ID ${scriptId} not found`);
    }

    return this.scriptService.getOrderFields(config);
  }

  async assertNotReferencedByActivePlans(scriptId: string): Promise<void> {
    const referencing: string[] = [];
    let offset = 0;

    while (true) {
      const plans = await this.servicePlansRepository.findAll(SERVICE_PLAN_REFERENCE_BATCH_SIZE, offset);
      const batchMatches = plans.filter((plan) => {
        if (!plan.isActive) {
          return false;
        }

        const defaults = plan.providerConfigDefaults;

        if (!defaults) {
          return false;
        }

        if (defaults['scriptId'] === scriptId) {
          return true;
        }

        const legacyIds = defaults['scriptIds'];

        if (Array.isArray(legacyIds) && legacyIds.includes(scriptId)) {
          return true;
        }

        return collectCustomScriptIdsFromPlanDefaults(defaults).includes(scriptId);
      });

      referencing.push(...batchMatches.map((plan) => plan.id));

      if (plans.length < SERVICE_PLAN_REFERENCE_BATCH_SIZE) {
        break;
      }

      offset += SERVICE_PLAN_REFERENCE_BATCH_SIZE;
    }

    if (referencing.length > 0) {
      throw new BadRequestException(
        `script is referenced by ${referencing.length} active service plan(s) and cannot be deleted`,
      );
    }
  }

  async buildOrderProvisioningOptions(
    providerConfigDefaults: Record<string, unknown> | undefined,
  ): Promise<OrderProvisioningOptionDto[]> {
    const options = resolvePlanProvisioningOptions(providerConfigDefaults);
    const result: OrderProvisioningOptionDto[] = [];

    for (const option of options) {
      if (option.type === 'none') {
        result.push({
          optionKey: encodeProvisioningOptionKey(option),
          type: 'none',
          label: noProvisioningOptionLabel(),
          description: noProvisioningOptionDescription(),
          childAddons: [],
          compatibleOsImages: [...BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES],
        });
        continue;
      }

      if (option.type === 'integrated') {
        const stack = this.integratedStackRegistry?.resolve(option.service);

        // A stack that is no longer registered (external module unloaded) or cannot provision is not offered.
        if (!stack?.buildUserData) {
          continue;
        }

        // Name and description follow the tenant's integrated script (admin-editable), else the stack's own.
        const integratedScript = (await this.scriptsRepository.findByModuleKey(stack.key)).find(
          (row) => row.isIntegrated,
        );

        result.push({
          optionKey: encodeProvisioningOptionKey({ type: 'integrated', service: stack.key }),
          type: 'integrated',
          service: stack.key,
          label: integratedScript?.name?.trim() || stack.displayName,
          description: integratedScript?.description?.trim() || stack.description || null,
          childAddons: await this.publicChildAddons(option),
          compatibleOsImages: normalizeOsImagePatterns(stack.compatibleOsImages),
          productConfigFields: [...(stack.productConfigFields ?? [])],
          authenticationMethods: [...(stack.authenticationMethods ?? [])],
        });
        continue;
      }

      const config = await this.scriptsRepository.findByIdOrThrow(option.scriptId);

      if (!config.isActive) {
        throw new BadRequestException(`script ${option.scriptId} is not active`);
      }

      assertAdminScript(config);

      result.push({
        optionKey: encodeProvisioningOptionKey(option),
        type: 'custom',
        scriptId: option.scriptId,
        label: config.name,
        description: config.description ?? null,
        childAddons: await this.publicChildAddons(option),
        compatibleOsImages: normalizeOsImagePatterns(config.compatibleOsImages),
      });
    }

    if (options.length > 0 && result.length === 0) {
      throw new BadRequestException('No active provisioning options are available for this plan');
    }

    return result;
  }

  private async publicChildAddons(
    option: PlanProvisioningOption,
  ): Promise<Array<{ addonId: string; mandatory: boolean }>> {
    const links = (await this.addonChildrenService?.childLinksForProvisioningOption(option)) ?? [];

    return links.map((link) => ({ addonId: link.addonId, mandatory: link.mandatory }));
  }

  /**
   * Ensures plan defaults reference at least one valid provisioning option for provisionable service types.
   * Uses tenant-scoped repository lookup; cross-tenant ids are rejected as not found.
   */
  async assertActiveConfigForPlanDefaults(
    serviceTypeId: string,
    providerConfigDefaults: Record<string, unknown> | undefined,
  ): Promise<void> {
    const options = parsePlanProvisioningOptions(providerConfigDefaults);
    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(serviceTypeId);
    const primaryProvider = resolveServiceTypeAllowedProviders(serviceType)[0] ?? serviceType.provider ?? undefined;
    const requiresProvisioning = this.providerCatalogDispatchService.requiresProvisioning(primaryProvider);

    if (requiresProvisioning && options.length === 0) {
      throw new BadRequestException('At least one provisioning option is required for this service type');
    }

    if (options.length === 0) {
      return;
    }

    await this.assertActiveProvisioningOptions(options);
  }

  private async assertActiveProvisioningOptions(options: PlanProvisioningOption[]): Promise<void> {
    if (options.length === 0) {
      throw new BadRequestException('At least one provisioning option is required');
    }

    for (const option of options) {
      if (option.type === 'custom') {
        await this.assertActiveCustomConfig(option.scriptId);
      }

      if (option.type === 'integrated') {
        this.assertProvisionableStack(option.service);
      }
    }
  }

  /** Plans may only offer registered stacks that can provision (first-party or DYNAMIC_INTEGRATED_STACK_MODULES). */
  private assertProvisionableStack(service: string): void {
    if (!this.integratedStackRegistry) {
      return;
    }

    const stack = this.integratedStackRegistry.resolve(service);

    if (!stack) {
      throw new BadRequestException(`integrated stack ${service} is not available`);
    }

    if (!stack.buildUserData) {
      throw new BadRequestException(`integrated stack ${stack.key} cannot provision servers`);
    }
  }

  private async assertActiveCustomConfig(scriptId: string): Promise<void> {
    const config = await this.scriptsRepository.findByIdOrThrow(scriptId);

    if (!config.isActive) {
      throw new BadRequestException(`script ${scriptId} is not active`);
    }

    assertAdminScript(config);
  }
}
