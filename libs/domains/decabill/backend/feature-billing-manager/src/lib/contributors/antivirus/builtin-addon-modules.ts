import type { BillingAddonModule } from '../../services/addon-module-registry.service';
import { clampContributorJobIntervalMs } from '../../utils/contributor-job.types';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';

import {
  ANTIVIRUS_ADDON_KEY,
  ANTIVIRUS_CONFIG_SCANNER_MODE,
  ANTIVIRUS_CONFIG_UNINSTALL_ON_DEACTIVATION,
  ANTIVIRUS_MODULE_KEY,
  ANTIVIRUS_TAB_ID,
} from './constants/antivirus.constants';
import { ANTIVIRUS_SETTINGS } from './constants/antivirus.settings';
import type { AntivirusSummariesRepository } from './repositories/antivirus-summaries.repository';
import type { AntivirusCollectService } from './services/antivirus-collect.service';
import type { AntivirusSetupService } from './services/antivirus-setup.service';
import { resolveAntivirusScannerModeSetting } from './services/antivirus.service';

const DEFAULT_COLLECT_INTERVAL_MS = 300_000;

export interface AntivirusModuleDeps {
  setupService?: AntivirusSetupService;
  collectService?: AntivirusCollectService;
  summariesRepository?: AntivirusSummariesRepository;
  /** Reports a failed install or removal (`addon.collection_failed`). */
  onSetupFailure?: (subscriptionId: string, itemId: string, error: unknown) => Promise<void>;
  /**
   * Current defaults of the catalog add-on (admin-only flags are read from here, never from the order-time snapshot,
   * which a customer could have filled at order time).
   */
  readCatalogDefaults?: (addonId: string) => Promise<Record<string, unknown> | null | undefined>;
  logWarning?: (message: string) => void;
}

/**
 * First-party Antivirus add-on module (ClamAV). Activation installs ClamAV in the background (like the Container
 * Manager's Docker setup); deactivation keeps it on the server (only Decabill's scheduled scans stop) unless the catalog
 * add-on's "uninstall on deactivation" is set. Ending the whole subscription touches nothing: the server is deleted.
 */
export function createBuiltinAddonModules(deps: AntivirusModuleDeps = {}): BillingAddonModule[] {
  const { setupService, collectService, summariesRepository, onSetupFailure, logWarning, readCatalogDefaults } = deps;
  const catalogDefaults = async (addonId: string) => {
    try {
      return (await readCatalogDefaults?.(addonId)) ?? undefined;
    } catch {
      return undefined;
    }
  };

  return [
    {
      key: ANTIVIRUS_MODULE_KEY,
      displayName: 'Antivirus',
      // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
      integratedCatalogAddon: {
        key: ANTIVIRUS_ADDON_KEY,
        name: 'Antivirus',
        description: 'ClamAV virus scanner: signature updates, on-demand and scheduled scans, quarantine.',
        // Install scripts use the host toolkit of the built-in provisioning (apt and dnf images; EPEL on EL).
        compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
      },
      configFields: [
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
      ],
      settings: ANTIVIRUS_SETTINGS,
      // Follow the notices of the add-on; checked only on services with the Alerts add-on.
      alertRules: [
        {
          key: 'daemon-inactive',
          name: { en: 'Virus scanner not running', de: 'Virenscanner läuft nicht' },
          severity: 'danger',
          condition: { type: 'notice', code: 'antivirus.daemon_inactive' },
        },
        {
          key: 'signatures-outdated',
          name: { en: 'Virus signatures outdated', de: 'Virensignaturen veraltet' },
          severity: 'warning',
          condition: { type: 'notice', code: 'antivirus.signatures_outdated' },
        },
      ],
      serviceTabs: [{ id: ANTIVIRUS_TAB_ID, label: 'Antivirus', order: 120 }],
      jobs: collectService
        ? [
            {
              key: 'collect-status',
              intervalMs: parseAntivirusCollectIntervalMs(),
              run: (ctx) => collectService.collectTenant(ctx),
            },
          ]
        : [],
      async provision(ctx): Promise<void> {
        // Background install: must not hold up provisioning; failures are reported as collection failures.
        const defaults = await catalogDefaults(ctx.addonId);

        setupService?.startInstall(ctx, resolveAntivirusScannerModeSetting(defaults), (error) =>
          ctx.subscriptionItemId ? onSetupFailure?.(ctx.subscriptionId, ctx.subscriptionItemId, error) : undefined,
        );
      },
      async teardown(ctx): Promise<void> {
        if (ctx.teardownReason === 'subscription-teardown' || !setupService || !ctx.subscriptionItemId) {
          return;
        }

        const itemId = ctx.subscriptionItemId;
        const defaults = await catalogDefaults(ctx.addonId);

        try {
          if (isTruthy(defaults?.[ANTIVIRUS_CONFIG_UNINSTALL_ON_DEACTIVATION])) {
            // In the background like the install (removal can take minutes); never next to a running install: it waits
            // for that one to finish (re-activation followed by a quick deactivation).
            setupService.startUninstallWhenIdle(
              ctx,
              (error) => onSetupFailure?.(ctx.subscriptionId, itemId, error),
              (message) => logWarning?.(message),
            );
          } else {
            await setupService.disableSchedule(ctx);
          }
        } catch (error: unknown) {
          // Deactivation never fails on the host: the add-on ends either way, ClamAV keeps running.
          logWarning?.(
            `Antivirus cleanup on deactivation failed for item ${itemId}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      },
      ...(summariesRepository
        ? {
            async getServiceSummary(ctx) {
              const cached = await summariesRepository.findByItemId(ctx.subscriptionItemId);

              return {
                installed: cached?.installed ?? false,
                signatureVersion: cached?.signatureVersion ?? null,
                signaturesUpdatedAt: cached?.signaturesUpdatedAt?.toISOString() ?? null,
                lastScanAt: cached?.lastScanAt?.toISOString() ?? null,
                lastInfectedCount: cached?.lastInfectedCount ?? 0,
                quarantineCount: cached?.quarantineCount ?? 0,
                lastCollectedAt: cached?.lastCollectedAt?.toISOString() ?? null,
              };
            },
          }
        : {}),
    },
  ];
}

/** Admin flag value: `true`, `1` or `yes` (case-insensitive). */
export function isTruthy(value: unknown): boolean {
  return value === true || (typeof value === 'string' && ['true', '1', 'yes'].includes(value.trim().toLowerCase()));
}

function parseAntivirusCollectIntervalMs(): number {
  const raw = process.env.BILLING_ANTIVIRUS_COLLECT_INTERVAL?.trim();
  const parsed = raw ? Number.parseInt(raw, 10) : DEFAULT_COLLECT_INTERVAL_MS;

  return clampContributorJobIntervalMs(Number.isFinite(parsed) ? parsed : DEFAULT_COLLECT_INTERVAL_MS);
}
