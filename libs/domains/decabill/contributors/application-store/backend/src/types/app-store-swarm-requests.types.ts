import type { AppStoreEntryNameReason } from '../dto/app-store-swarm.dto';
import type { AppVolumeChoiceDto } from '../dto/app-volume-choice.dto';
import type { AppStoreTemplateVersionEntity } from '../entities/app-store-template-version.entity';

import type { AppStoreServiceContext, AppStoreSwarmContext } from './app-store-access.types';
import type { SwarmScope } from './app-store-planning.types';

export type AppVolumeAnswers = AppVolumeChoiceDto[] | undefined;

/** A name that cannot move to another entry server. */
export interface StuckName {
  installationName: string;
  fqdn: string;
  reasonCode: AppStoreEntryNameReason;
  reason: string;
}

export type InstallableVersion = Pick<
  AppStoreTemplateVersionEntity,
  'version' | 'installable' | 'lint' | 'manifest' | 'composeYaml'
>;

/** What is known before a new application in a swarm is planned. */
export interface NewSwarmInstallation {
  context: AppStoreSwarmContext;
  scope: SwarmScope;
  /** The service with the gateway, if the swarm has one. */
  service: AppStoreServiceContext | null;
  template: InstallableVersion;
  repositoryName: string;
  name: string;
}
