import { AppStoreInstallationEntity } from './app-store-installation.entity';
import { AppStoreOperationEntity } from './app-store-operation.entity';
import { AppStoreRepositoryEntity } from './app-store-repository.entity';
import { AppStoreTemplateVersionEntity } from './app-store-template-version.entity';
import { AppStoreWebCleanupEntity } from './app-store-web-cleanup.entity';
import { AppStoreWebEntryEntity } from './app-store-web-entry.entity';
import { AppStoreWebNameEntity } from './app-store-web-name.entity';

export const APP_STORE_ENTITIES = [
  AppStoreRepositoryEntity,
  AppStoreTemplateVersionEntity,
  AppStoreInstallationEntity,
  AppStoreOperationEntity,
  AppStoreWebEntryEntity,
  AppStoreWebNameEntity,
  AppStoreWebCleanupEntity,
];
