import {
  ADDON_CATALOG,
  type AddonCatalogApi,
  type BillingAddonModule,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  ANTIVIRUS_ADDON_KEY,
  ANTIVIRUS_CONFIG_SCANNER_MODE,
  ANTIVIRUS_CONFIG_UNINSTALL_ON_DEACTIVATION,
  ANTIVIRUS_MODULE_KEY,
} from '../constants/antivirus.constants';
import { AntivirusSetupService } from '../services/antivirus-setup.service';
import { AntivirusService } from '../services/antivirus.service';
import { isTruthy, resolveAntivirusScannerModeSetting } from '../utils/antivirus-scans.utils';

type Context<K extends 'provision' | 'teardown'> = Parameters<NonNullable<BillingAddonModule[K]>>[0];

/**
 * First-party Antivirus add-on (ClamAV). Activation installs ClamAV in the background (like the Container Manager's
 * Docker setup); deactivation keeps it on the server (only Decabill's scheduled scans stop) unless the catalog add-on's
 * "uninstall on deactivation" is set. Ending the whole subscription touches nothing: the server is deleted.
 */
@Injectable()
export class AntivirusAddon implements BillingAddonModule {
  private readonly logger = new Logger(AntivirusAddon.name);

  readonly key = ANTIVIRUS_MODULE_KEY;
  readonly displayName = 'Antivirus';
  // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
  readonly integratedCatalogAddon: BillingAddonModule['integratedCatalogAddon'] = {
    key: ANTIVIRUS_ADDON_KEY,
    name: 'Antivirus',
    description: 'ClamAV virus scanner: signature updates, on-demand and scheduled scans, quarantine.',
    // Install scripts use the host toolkit of the built-in provisioning (apt and dnf images; EPEL on EL).
    compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  };
  readonly configFields: BillingAddonModule['configFields'] = [
    {
      key: ANTIVIRUS_CONFIG_SCANNER_MODE,
      label: 'Scanner mode: auto (resident scanner from 3 GiB RAM), daemon or on-demand',
      showInOrderForm: false,
      defaultValue: 'auto',
    },
    {
      key: ANTIVIRUS_CONFIG_UNINSTALL_ON_DEACTIVATION,
      label: 'Remove ClamAV from the server when the add-on is deactivated (true or false)',
      showInOrderForm: false,
      defaultValue: 'false',
    },
  ];

  constructor(
    private readonly setup: AntivirusSetupService,
    private readonly antivirus: AntivirusService,
    @Inject(ADDON_CATALOG) private readonly catalog: AddonCatalogApi,
  ) {}

  async provision(ctx: Context<'provision'>): Promise<void> {
    // Background install: must not hold up provisioning; failures are reported as collection failures.
    const defaults = await this.catalogDefaults(ctx.addonId);

    this.setup.startInstall(ctx, resolveAntivirusScannerModeSetting(defaults), (error) =>
      ctx.subscriptionItemId
        ? this.antivirus.notifyCollectionFailed(ctx.subscriptionId, ctx.subscriptionItemId, error)
        : undefined,
    );
  }

  async teardown(ctx: Context<'teardown'>): Promise<void> {
    if (ctx.teardownReason === 'subscription-teardown' || !ctx.subscriptionItemId) {
      return;
    }

    const itemId = ctx.subscriptionItemId;
    const defaults = await this.catalogDefaults(ctx.addonId);

    try {
      if (isTruthy(defaults?.[ANTIVIRUS_CONFIG_UNINSTALL_ON_DEACTIVATION])) {
        // In the background like the install (removal can take minutes); never next to a running install: it waits
        // for that one to finish (re-activation followed by a quick deactivation).
        this.setup.startUninstallWhenIdle(
          ctx,
          (error) => this.antivirus.notifyCollectionFailed(ctx.subscriptionId, itemId, error),
          (message) => this.logger.warn(message),
        );
      } else {
        await this.setup.disableSchedule(ctx);
      }
    } catch (error: unknown) {
      // Deactivation never fails on the host: the add-on ends either way, ClamAV keeps running.
      this.logger.warn(
        `Antivirus cleanup on deactivation failed for item ${itemId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Current defaults of the catalog add-on (admin-only flags are read from here, never from the order-time snapshot,
   * which a customer could have filled at order time).
   */
  private async catalogDefaults(addonId: string): Promise<Record<string, unknown> | undefined> {
    try {
      return (await this.catalog.findById(addonId))?.configDefaultValues ?? undefined;
    } catch {
      return undefined;
    }
  }
}
