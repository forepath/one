import { SUBSCRIPTION_ADDONS, type SubscriptionAddonsApi } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';

import {
  UPDATE_MANAGER_ADDON_PROTECTED_PACKAGES,
  UPDATE_MANAGER_PROTECTED_PACKAGES,
  UPDATE_MANAGER_PROTECTED_PREFIXES,
} from '../constants/update-manager-packages.constants';
import {
  UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES,
  UPDATE_MANAGER_MODULE_KEY,
  type UpdateManagerAutomaticMode,
  type UpdateManagerPackageManager,
} from '../constants/update-manager.constants';
import type {
  UpdateManagerProtectedPackages,
  UpdateManagerRunRequest,
  UpdateManagerRunSpec,
} from '../types/update-manager-run.types';
import { readDefaultAutomaticMode, toAutomaticMode } from '../utils/update-manager-config.utils';
import { assertPackageNames, buildUpdateManagerRunScript } from '../utils/update-manager-run.utils';
import { isProtected } from '../utils/update-manager-runs.utils';

/** Turns a request into a checked task, with the packages that must stay on the server. */
@Injectable()
export class UpdateManagerRunSpecsService {
  constructor(@Inject(SUBSCRIPTION_ADDONS) private readonly subscriptionAddons: SubscriptionAddonsApi) {}

  async buildSpec(subscriptionId: string, request: UpdateManagerRunRequest): Promise<UpdateManagerRunSpec> {
    const manager = request.manager ?? null;
    let packages: string[] = [];

    try {
      packages = manager ? assertPackageNames(manager, request.packages ?? []) : [];
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Invalid package name');
    }

    const mode = toAutomaticMode(request.mode);
    const spec: UpdateManagerRunSpec = {
      action: request.action,
      manager,
      packages,
      ...(request.scope ? { scope: request.scope } : {}),
      ...(request.action === 'automatic-updates' && mode ? { mode } : {}),
    };

    if (request.action === 'install-tooling') {
      spec.defaultAutomaticMode = mode ?? (await this.defaultAutomaticModeOf(subscriptionId));
    }

    if (manager && (request.action === 'remove' || request.action === 'install' || request.action === 'upgrade')) {
      const protectedPackages = await this.protectedPackagesFor(subscriptionId, manager);

      if (request.action === 'remove') {
        const blocked = packages.filter((name) => isProtected(name, protectedPackages));

        if (blocked.length > 0) {
          throw new BadRequestException(`Protected packages cannot be removed: ${blocked.join(', ').slice(0, 300)}`);
        }
      }

      // install / upgrade: the host's dry run refuses transactions that would remove a protected package.
      spec.protectedPackages = protectedPackages;
    }

    try {
      // Builds once to surface invalid combinations as client errors before a row is written.
      buildUpdateManagerRunScript(spec);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Invalid update task');
    }

    return spec;
  }

  /** Base protection of the manager plus the packages of other active add-ons (Docker, ClamAV) and base snaps. */
  private async protectedPackagesFor(
    subscriptionId: string,
    manager: UpdateManagerPackageManager,
  ): Promise<UpdateManagerProtectedPackages> {
    const names = new Set<string>(UPDATE_MANAGER_PROTECTED_PACKAGES[manager]);
    const prefixes = new Set<string>(UPDATE_MANAGER_PROTECTED_PREFIXES[manager]);

    if (manager === 'apt' || manager === 'dnf') {
      const rows = await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId);

      for (const row of rows) {
        const moduleKey =
          row.status === 'active' && row.addon?.implementationType === 'module' ? row.addon.moduleKey : null;
        const extra = moduleKey ? UPDATE_MANAGER_ADDON_PROTECTED_PACKAGES[moduleKey] : undefined;

        extra?.names.forEach((name) => names.add(name));
        extra?.prefixes.forEach((prefix) => prefixes.add(prefix));
      }
    }

    return { names: [...names], prefixes: [...prefixes] };
  }

  private async defaultAutomaticModeOf(subscriptionId: string): Promise<UpdateManagerAutomaticMode> {
    const rows = await this.subscriptionAddons.findActiveBySubscriptionId(subscriptionId);
    const row = rows.find((candidate) => candidate.addon?.moduleKey === UPDATE_MANAGER_MODULE_KEY);

    // The choice made with the order, else the live catalog add-on (admin setting).
    return (
      toAutomaticMode(row?.configSnapshot?.[UPDATE_MANAGER_CONFIG_DEFAULT_AUTOMATIC_UPDATES]) ??
      readDefaultAutomaticMode(row?.addon?.configDefaultValues ?? undefined)
    );
  }
}
