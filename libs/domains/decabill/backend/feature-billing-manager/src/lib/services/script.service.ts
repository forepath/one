import {
  sanitizeScriptServiceTabs,
  type ScriptEnvVariableDefinition,
  type ScriptServiceTabDefinition,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Injectable } from '@nestjs/common';
import { generateSecureRandomString, normalizeRandomDefaultLength } from '@shared/backend/util-crypto';

import { ScriptOrderFieldDto } from '../dto/script-response.dto';
import { ScriptEntity, ScriptProvisioningMode } from '../entities/script.entity';
import { ScriptsRepository } from '../repositories/scripts.repository';
import { assertAdminScript } from '../utils/scripts/admin-script.utils';
import { ScriptTemplateContext, interpolateScriptTemplate } from '../utils/scripts/template-interpolation.utils';
import { validateScriptWorkDir } from '../utils/scripts/work-dir.utils';

const ENV_KEY_PATTERN = /^[A-Z][A-Z0-9_]*$/;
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
  constructor(private readonly scriptsRepository: ScriptsRepository) {}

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
}
