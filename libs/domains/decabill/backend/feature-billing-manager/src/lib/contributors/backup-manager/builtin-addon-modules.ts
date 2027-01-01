import type { BillingAddonModule } from '../../services/addon-module-registry.service';
import { clampContributorJobIntervalMs } from '../../utils/contributor-job.types';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';

import { BACKUP_QUICK_SEARCH } from './backup-manager.quick-search';
import {
  BACKUP_ADDON_KEY,
  BACKUP_APP_STORE_MODULE_KEY,
  BACKUP_CONFIG_UNINSTALL,
  BACKUP_CONTAINER_MODULE_KEY,
  BACKUP_DISPLAY_NAME,
  BACKUP_JOB,
  BACKUP_MODULE_KEY,
  BACKUP_NAVIGATION_ENTRY_ID,
  BACKUP_NAVIGATION_ICON,
  BACKUP_TAB_ID,
  BACKUP_TARGETS_ENTRY_ID,
  BACKUP_TARGETS_ICON,
} from './constants/backup-manager.constants';
import { BACKUP_SETTINGS, backupIntervalMs } from './constants/backup-manager.settings';
import type { BackupLifecycleService } from './services/backup-lifecycle.service';

/**
 * First-party Backups add-on module: encrypted backups of entire servers, folders, Compose projects, volumes and
 * applications to storage of the customer. Works with every provider; provider snapshots are not touched. Containers
 * and Application Store are optional and only add their contents to the selection.
 */
export function createBuiltinAddonModules(deps: { lifecycle?: BackupLifecycleService } = {}): BillingAddonModule[] {
  const { lifecycle } = deps;

  return [
    {
      key: BACKUP_MODULE_KEY,
      displayName: BACKUP_DISPLAY_NAME,
      integratedCatalogAddon: {
        key: BACKUP_ADDON_KEY,
        name: BACKUP_DISPLAY_NAME,
        description: 'Encrypted nightly backups to your own storage (S3, SFTP, FTPS, FTP, WebDAV) with restore.',
        compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
      },
      optionalModules: [{ moduleKey: BACKUP_CONTAINER_MODULE_KEY }, { moduleKey: BACKUP_APP_STORE_MODULE_KEY }],
      configFields: [
        {
          key: BACKUP_CONFIG_UNINSTALL,
          label: 'Remove the backup tools from the server when the add-on is deactivated (true or false)',
          showInOrderForm: false,
          defaultValue: 'false',
        },
      ],
      settings: BACKUP_SETTINGS,
      quickSearch: BACKUP_QUICK_SEARCH,
      serviceTabs: [{ id: BACKUP_TAB_ID, label: BACKUP_DISPLAY_NAME, order: 115 }],
      navigationEntries: (['customer', 'admin'] as const).flatMap((area) => [
        { id: BACKUP_NAVIGATION_ENTRY_ID, area, label: BACKUP_DISPLAY_NAME, icon: BACKUP_NAVIGATION_ICON, order: 95 },
        { id: BACKUP_TARGETS_ENTRY_ID, area, label: 'Backup targets', icon: BACKUP_TARGETS_ICON, order: 96 },
      ]),
      jobs: lifecycle
        ? [
            {
              key: BACKUP_JOB,
              intervalMs: clampContributorJobIntervalMs(backupIntervalMs()),
              run: () => lifecycle.tick(),
            },
          ]
        : [],
      async provision(ctx): Promise<void> {
        await lifecycle?.provision(ctx);
      },
      async teardown(ctx): Promise<void> {
        await lifecycle?.teardown(ctx);
      },
      ...(lifecycle
        ? {
            guards: { canDeactivate: (ctx) => lifecycle.canDeactivate(ctx) },
            getServiceSummary: (ctx) => lifecycle.summary(ctx.subscriptionItemId),
            getMetrics: (ctx, query) => lifecycle.metrics(ctx.subscriptionItemId, query),
          }
        : {}),
    },
  ];
}
