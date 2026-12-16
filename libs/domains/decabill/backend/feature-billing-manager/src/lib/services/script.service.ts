import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';

import { OrderProvisioningOptionDto } from '../dto/order-provisioning-option.dto';
import { ScriptOrderFieldDto } from '../dto/script-response.dto';
import { ScriptEntity, ScriptEnvVariableDefinition, ScriptProvisioningMode } from '../entities/script.entity';
import { ScriptsRepository } from '../repositories/scripts.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { generateSecureRandomString, normalizeRandomDefaultLength } from '../utils/generate-secure-random.utils';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES, normalizeOsImagePatterns } from '../utils/os-image.utils';
import { resolveServiceTypeAllowedProviders } from '../utils/provider-selection.utils';
import {
  noProvisioningOptionDescription,
  noProvisioningOptionLabel,
} from '../utils/scripts/integrated-provisioning-service';
import {
  collectCustomScriptIdsFromPlanDefaults,
  encodeProvisioningOptionKey,
  parsePlanProvisioningOptions,
  resolvePlanProvisioningOptions,
  type PlanProvisioningOption,
} from '../utils/scripts/plan-provisioning-options.utils';
import { ScriptTemplateContext, interpolateScriptTemplate } from '../utils/scripts/template-interpolation.utils';
import { validateScriptWorkDir } from '../utils/scripts/work-dir.utils';
import { sanitizeScriptServiceTabs, type ScriptServiceTabDefinition } from '../utils/service-detail-tabs.utils';

import { AddonChildrenService } from './addon-children.service';
import { IntegratedStackRegistryService } from './integrated-stack-registry.service';
import { ProviderCatalogDispatchService } from './provider-catalog-dispatch.service';

const ENV_KEY_PATTERN = /^[A-Z][A-Z0-9_]*$/;

/**
 * `custom` provisioning options must name an admin script: an integrated script (provisioning mode `module`) is offered
 * as `integrated:<stackKey>` and never rendered as a template.
 */
export function assertAdminScript(
  config: Pick<ScriptEntity, 'id' | 'isIntegrated' | 'provisioningMode' | 'moduleKey'>,
): void {
  if (config.isIntegrated || config.provisioningMode === 'module') {
    throw new BadRequestException(
      `script ${config.id} is integrated; offer it as the integrated option ${config.moduleKey ?? ''}`.trim(),
    );
  }
}

const SERVICE_PLAN_REFERENCE_BATCH_SIZE = 100;
const SAMPLE_TEMPLATE_CONTEXT: ScriptTemplateContext = {
  hostname: 'sample-host',
  fqdn: 'sample-host.example.com',
  workDir: '/opt/custom-app',
  sshPublicKey: 'ssh-rsa SAMPLE',
  dockerImage: 'nginx:alpine',
  containerPort: 8080,
  hostPort: 80,
  environment: {},
};

export interface SanitizedEnvVariablesResult {
  environmentVariables: ScriptEnvVariableDefinition[];
  envDefaultValues: Record<string, string>;
}

export interface ScriptProvisioningPayload {
  provisioningMode: ScriptProvisioningMode;
  dockerImage?: string | null;
  containerPort?: number;
  hostPort?: number;
  workDir?: string;
  dockerComposeTemplate?: string | null;
  userDataTemplate?: string | null;
  environmentVariables: ScriptEnvVariableDefinition[];
}

@Injectable()
export class ScriptService {
  constructor(
    private readonly scriptsRepository: ScriptsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly serviceTypesRepository: ServiceTypesRepository,
    private readonly providerCatalogDispatchService: ProviderCatalogDispatchService,
    @Optional() private readonly addonChildrenService?: AddonChildrenService,
    @Optional() private readonly integratedStackRegistry?: IntegratedStackRegistryService,
  ) {}

  sanitizeEnvironmentVariables(
    defs: ScriptEnvVariableDefinition[] | undefined,
    defaultValues: Record<string, string> | undefined,
  ): SanitizedEnvVariablesResult {
    const sanitizedDefaults: Record<string, string> = {};
    const seenKeys = new Set<string>();
    const environmentVariables: ScriptEnvVariableDefinition[] = [];

    for (const raw of defs ?? []) {
      const key = raw.key?.trim() ?? '';
      const label = raw.label?.trim() ?? '';

      if (!key || !label) {
        continue;
      }

      if (!ENV_KEY_PATTERN.test(key)) {
        throw new BadRequestException(
          `Invalid environment variable key "${key}": must match ${ENV_KEY_PATTERN.source}`,
        );
      }

      if (seenKeys.has(key)) {
        throw new BadRequestException(`Duplicate environment variable key: ${key}`);
      }

      seenKeys.add(key);

      const defaultValue = raw.useRandomDefault === true ? undefined : defaultValues?.[key]?.trim();
      const useRandomDefault = raw.useRandomDefault === true;

      environmentVariables.push({
        key,
        label,
        description: raw.description?.trim() || undefined,
        showInOrderForm: raw.showInOrderForm === true,
        hasDefault: Boolean(defaultValue) || useRandomDefault,
        ...(useRandomDefault
          ? {
              useRandomDefault: true,
              randomDefaultLength: normalizeRandomDefaultLength(raw.randomDefaultLength),
              randomDefaultSpecialChars: raw.randomDefaultSpecialChars === true,
            }
          : {}),
      });

      if (defaultValue) {
        sanitizedDefaults[key] = defaultValue;
      }
    }

    for (const [key, value] of Object.entries(defaultValues ?? {})) {
      if (!seenKeys.has(key) && value?.trim()) {
        throw new BadRequestException(`Default value provided for unknown environment variable key: ${key}`);
      }
    }

    return { environmentVariables, envDefaultValues: sanitizedDefaults };
  }

  sanitizeServiceTabs(tabs: ScriptServiceTabDefinition[] | undefined): ScriptServiceTabDefinition[] {
    return sanitizeScriptServiceTabs(tabs);
  }

  validateProvisioningPayload(payload: ScriptProvisioningPayload): void {
    const mode = payload.provisioningMode ?? 'simple';

    if (mode === 'module') {
      // Integrated scripts get their user data from the stack code; admin payloads never use this mode.
      throw new BadRequestException('Provisioning mode module is reserved for integrated scripts');
    }

    const envKeys = payload.environmentVariables.map((variable) => variable.key);
    let workDir: string;

    try {
      workDir = validateScriptWorkDir(payload.workDir);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }

    const sampleContext: ScriptTemplateContext = {
      ...SAMPLE_TEMPLATE_CONTEXT,
      workDir,
      dockerImage: payload.dockerImage?.trim() || SAMPLE_TEMPLATE_CONTEXT.dockerImage,
      containerPort: payload.containerPort ?? SAMPLE_TEMPLATE_CONTEXT.containerPort,
      hostPort: payload.hostPort ?? SAMPLE_TEMPLATE_CONTEXT.hostPort,
      environment: Object.fromEntries(envKeys.map((key) => [key, 'sample-value'])),
    };

    if (mode === 'simple') {
      if (!payload.dockerImage?.trim()) {
        throw new BadRequestException('Docker image is required when provisioning mode is simple');
      }

      return;
    }

    if (mode === 'compose-template') {
      const composeTemplate = payload.dockerComposeTemplate?.trim();

      if (!composeTemplate) {
        throw new BadRequestException('Docker compose template is required when provisioning mode is compose-template');
      }

      try {
        interpolateScriptTemplate(composeTemplate, sampleContext, envKeys, 'yaml');
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid docker compose template';

        throw new BadRequestException(message);
      }

      return;
    }

    const userDataTemplate = payload.userDataTemplate?.trim();

    if (!userDataTemplate) {
      throw new BadRequestException('User data template is required when provisioning mode is user-data-template');
    }

    try {
      interpolateScriptTemplate(userDataTemplate, sampleContext, envKeys, 'shell');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid user data template';

      throw new BadRequestException(message);
    }
  }

  resolveEnvironmentVariables(config: ScriptEntity, requestedEnv?: Record<string, unknown>): Record<string, string> {
    const declaredKeys = new Set((config.environmentVariables ?? []).map((def) => def.key));
    const defaults = config.envDefaultValues ?? {};
    const resolved: Record<string, string> = {};

    for (const def of config.environmentVariables ?? []) {
      const defaultValue = defaults[def.key]?.trim();

      if (defaultValue) {
        resolved[def.key] = defaultValue;
      }
    }

    for (const [key, value] of Object.entries(requestedEnv ?? {})) {
      if (!declaredKeys.has(key)) {
        throw new BadRequestException(`Unknown environment variable key: ${key}`);
      }

      if (value === undefined || value === null) {
        continue;
      }

      const strValue = String(value).trim();

      if (strValue.length > 0) {
        resolved[key] = strValue;
      }
    }

    for (const def of config.environmentVariables ?? []) {
      const currentValue = resolved[def.key];

      if ((!currentValue || currentValue.trim().length === 0) && def.useRandomDefault) {
        resolved[def.key] = generateSecureRandomString(
          normalizeRandomDefaultLength(def.randomDefaultLength),
          def.randomDefaultSpecialChars === true,
        );
      }
    }

    const missing: string[] = [];

    for (const def of config.environmentVariables ?? []) {
      const value = resolved[def.key];

      if (!value || value.trim().length === 0) {
        missing.push(def.key);
      }
    }

    if (missing.length > 0) {
      throw new BadRequestException(`Missing required environment variables: ${missing.join(', ')}`);
    }

    return resolved;
  }

  async findByIdForProvisioning(id: string): Promise<ScriptEntity> {
    const config = await this.scriptsRepository.findByIdOrThrow(id);

    if (!config.isActive) {
      throw new BadRequestException(`script ${id} is not active`);
    }

    assertAdminScript(config);

    return config;
  }

  getOrderFields(config: ScriptEntity): ScriptOrderFieldDto[] {
    return (config.environmentVariables ?? [])
      .filter((def) => def.showInOrderForm)
      .map((def) => ({
        key: def.key,
        label: def.label,
        description: def.description ?? null,
        required: !def.hasDefault,
        hasDefault: def.hasDefault === true,
      }));
  }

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

    return this.getOrderFields(config);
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
