import { TENANTS, type TenantsApi } from '@decabill/platform-api';
import { type IntegratedStackModule } from '@forepath/decabill/backend/util-contributor-host';
import { runWithTenantId } from '@forepath/shared/backend';
import { isUniqueConstraintViolation } from '@forepath/shared/backend/util-database';
import { shouldRunMigrations } from '@forepath/shared/backend/util-queue';
import { Inject, Injectable, Logger, Optional, type OnApplicationBootstrap } from '@nestjs/common';

import type { ScriptEntity } from '../entities/script.entity';
import { ScriptsEventsService } from '../notifications/scripts/scripts-events.service';
import { ScriptsRepository } from '../repositories/scripts.repository';

import { IntegratedStackRegistryService } from './integrated-stack-registry.service';

/** Longest catalog key (billing_scripts.key is varchar(100)). */
const MAX_SCRIPT_KEY_LENGTH = 100;
const INTEGRATED_KEY_SUFFIX = '-integrated';

/**
 * Stack registry view whose display names are the tenant's integrated script names (admins may rename integrated
 * scripts). Labels in item details and the order form follow the catalog; everything else comes from the stack.
 */
export interface IntegratedStackLabelResolver {
  resolve(service: string | null | undefined): IntegratedStackModule | undefined;
}

/**
 * Keeps the integrated scripts of the integrated stacks (first-party contributors and DYNAMIC_INTEGRATED_STACK_MODULES)
 * in every tenant: one `billing_scripts` row per stack with provisioning mode `module`. Creates a missing one, adopts
 * the existing row of the stack (by stack key) and keeps it integrated and active. Runs once on startup in the process
 * that runs migrations (after them). Rows of stacks that are no longer loaded stay (shown as not available).
 */
@Injectable()
export class IntegratedScriptCatalogService implements OnApplicationBootstrap {
  private readonly logger = new Logger(IntegratedScriptCatalogService.name);

  constructor(
    private readonly scriptsRepository: ScriptsRepository,
    private readonly integratedStackRegistry: IntegratedStackRegistryService,
    @Optional() @Inject(TENANTS) private readonly tenants?: TenantsApi,
    @Optional() private readonly notifications?: ScriptsEventsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!shouldRunMigrations()) {
      return;
    }

    await this.ensureAllTenants();
  }

  async ensureAllTenants(): Promise<void> {
    const configured = this.tenants?.getConfiguredTenants() ?? [];

    for (const tenantId of configured.length > 0 ? configured : ['default']) {
      await runWithTenantId(tenantId, () => this.ensureForTenant()).catch((error: unknown) =>
        this.logger.error(`Integrated scripts of tenant ${tenantId} not registered: ${(error as Error).message}`),
      );
    }
  }

  /** Ensures the integrated script of every registered stack in the current tenant. */
  async ensureForTenant(): Promise<ScriptEntity[]> {
    const ensured: ScriptEntity[] = [];

    for (const stack of this.integratedStackRegistry.list()) {
      ensured.push(await this.ensureStack(stack));
    }

    return ensured;
  }

  /** Stack resolver whose display names are the tenant's integrated script names (current tenant). */
  async labelResolver(): Promise<IntegratedStackLabelResolver> {
    const names = new Map<string, string>();

    for (const row of await this.scriptsRepository.findIntegrated()) {
      if (row.moduleKey && row.name?.trim()) {
        names.set(row.moduleKey, row.name.trim());
      }
    }

    return {
      resolve: (service) => {
        const stack = this.integratedStackRegistry.resolve(service);
        const name = stack ? names.get(stack.key) : undefined;

        return stack && name ? { ...stack, displayName: name } : stack;
      },
    };
  }

  private async ensureStack(stack: IntegratedStackModule): Promise<ScriptEntity> {
    const candidates = await this.scriptsRepository.findByModuleKey(stack.key);
    const adopted = candidates.find((row) => row.isIntegrated) ?? candidates[0];

    if (adopted) {
      if (adopted.isIntegrated && adopted.isActive && adopted.provisioningMode === 'module') {
        return adopted;
      }

      // Re-activate: integrated scripts are always active; name, description and child addons stay.
      const row = await this.scriptsRepository.update(adopted.id, {
        isIntegrated: true,
        isActive: true,
        provisioningMode: 'module',
      });

      this.notifications?.publishScript('script.updated', row);

      return row;
    }

    return await this.createIntegratedScript(stack);
  }

  private async createIntegratedScript(stack: IntegratedStackModule): Promise<ScriptEntity> {
    // The stack key may be taken by an admin script: fall back to a suffixed key (keys are unique per tenant).
    const key = (await this.scriptsRepository.findByKey(stack.key))
      ? `${stack.key.slice(0, MAX_SCRIPT_KEY_LENGTH - INTEGRATED_KEY_SUFFIX.length)}${INTEGRATED_KEY_SUFFIX}`
      : stack.key;

    try {
      const row = await this.scriptsRepository.create({
        key,
        name: stack.displayName,
        description: stack.description?.trim() || undefined,
        provisioningMode: 'module',
        moduleKey: stack.key,
        dockerImage: null,
        dockerComposeTemplate: null,
        userDataTemplate: null,
        environmentVariables: [],
        serviceTabs: [],
        childAddonIds: [],
        mandatoryChildAddonIds: [],
        // Compatibility is declared by the stack code (read-only); the row keeps none of its own.
        compatibleOsImages: [],
        isActive: true,
        isIntegrated: true,
      });

      this.notifications?.publishScript('script.created', row);
      this.logger.log(`Registered integrated script "${stack.key}" (${row.key})`);

      return row;
    } catch (error) {
      // Another process registered it concurrently.
      if (isUniqueConstraintViolation(error)) {
        const existing = (await this.scriptsRepository.findByModuleKey(stack.key)).find((row) => row.isIntegrated);

        if (existing) {
          return existing;
        }
      }

      throw error;
    }
  }
}
