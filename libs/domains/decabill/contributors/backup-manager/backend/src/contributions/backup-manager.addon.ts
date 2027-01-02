import {
  type BillingAddonModule,
  BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import {
  BACKUP_MODULE_KEY,
  BACKUP_ADDON_KEY,
  BACKUP_CONFIG_UNINSTALL,
  BACKUP_DISPLAY_NAME,
} from '../constants/backup-manager.constants';
import { BackupLifecycleService } from '../services/backup-lifecycle.service';

type Context<K extends 'provision' | 'teardown'> = Parameters<NonNullable<BillingAddonModule[K]>>[0];

/**
 * Encrypted backups of entire servers, folders, Compose projects, volumes and applications to storage of the customer.
 * Works with every provider, snapshots of the provider are not touched. Containers and the Application Store only add
 * their contents to the selection.
 */
@Injectable()
export class BackupManagerAddon implements BillingAddonModule {
  readonly key = BACKUP_MODULE_KEY;
  readonly displayName = BACKUP_DISPLAY_NAME;
  // Integrated add-on: always in the catalog (active, not deletable); admins configure and attach it.
  readonly integratedCatalogAddon: BillingAddonModule['integratedCatalogAddon'] = {
    key: BACKUP_ADDON_KEY,
    name: BACKUP_DISPLAY_NAME,
    description: 'Encrypted nightly backups to your own storage (S3, SFTP, FTPS, FTP, WebDAV) with restore.',
    compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
  };
  readonly configFields: BillingAddonModule['configFields'] = [
    {
      key: BACKUP_CONFIG_UNINSTALL,
      label: 'Remove the backup tools from the server when the add-on is deactivated (true or false)',
      showInOrderForm: false,
      defaultValue: 'false',
    },
  ];
  readonly guards: BillingAddonModule['guards'] = {
    canDeactivate: async (ctx) => await this.lifecycle.canDeactivate(ctx),
  };

  constructor(private readonly lifecycle: BackupLifecycleService) {}

  async provision(ctx: Context<'provision'>): Promise<void> {
    await this.lifecycle.provision(ctx);
  }

  async teardown(ctx: Context<'teardown'>): Promise<void> {
    await this.lifecycle.teardown(ctx);
  }
}
