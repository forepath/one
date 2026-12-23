import { AppStoreInstallationEntity } from './app-store-installation.entity';
import { AppStoreOperationEntity } from './app-store-operation.entity';
import { AppStoreRepositoryEntity } from './app-store-repository.entity';
import { AppStoreTemplateVersionEntity } from './app-store-template-version.entity';

export const APP_STORE_ENTITIES = [
  AppStoreRepositoryEntity,
  AppStoreTemplateVersionEntity,
  AppStoreInstallationEntity,
  AppStoreOperationEntity,
];
